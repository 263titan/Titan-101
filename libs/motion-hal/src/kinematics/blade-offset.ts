// ─────────────────────────────────────────────────────────────────────────────
// Motion HAL — Drag-knife blade offset compensation.
//
// A drag knife behaves like a caster wheel: the blade tip trails behind the
// pivot by `offsetMm`. Cutting a sharp corner requires three motions:
//   1. Overrun:  pivot continues past the vertex along dir1 so the tip cuts
//                through the corner and overcuts by `overcutMm` (clean corner
//                on heavy media, no lifting/rounding).
//   2. Swivel:   blade rotates in place around its CURRENT pivot position,
//                tip tracing an arc of radius `offsetMm` from trailing-dir1
//                to trailing-dir2 (short way round).
//   3. Relocate: tip is now at pivotPos - dir2*offsetMm, but the next cut
//                must START at vertex + dir2*offsetMm; firmware nudges the
//                head there (pen-up micro move). Emitted as a 'relocation'
//                segment so previews can draw it dashed and emitters can
//                choose PU vs PD.
//
// Pure geometry: deterministic, no I/O, unit-testable.
// ─────────────────────────────────────────────────────────────────────────────

export interface Point2 {
  x: number;
  y: number;
}

export interface BladeOffsetConfig {
  /**
   * Drag-knife tip offset from the pivot, typical 0.25–0.50.
   * UNIT CONTRACT: this value shares the unit of the input `points` — pass
   * millimetres with millimetre geometry, or convert (×PX_PER_MM) when
   * feeding canvas pixels. The spooler expects millimetre-space segments.
   */
  offsetMm: number;
  /** Extra exit travel past each sharp vertex before swivelling, mm. */
  overcutMm: number;
  /** Direction changes sharper than this trigger a swivel sequence, degrees. */
  angleThresholdDeg: number;
}

export type CompensatedSegment =
  | { type: 'line'; start: Point2; end: Point2 }
  | {
      type: 'swivel-arc';
      start: Point2;
      end: Point2;
      /** Rotation centre = pivot position at the moment of swivel. */
      center: Point2;
      radius: number;
      /** Tip angle entering the arc (radians, atan2 space). */
      angleStart: number;
      /** Tip angle leaving the arc (radians, atan2 space). */
      angleEnd: number;
      /** +1 counter-clockwise / −1 clockwise short-way sweep. */
      sweepSign: 1 | -1;
    }
  | { type: 'relocation'; start: Point2; end: Point2 };

export interface BladeOffsetOptions {
  /**
   * Closed loops (rects, circles, contour outlines) compensate their final
   * corner and return exactly onto the first segment's compensated start.
   */
  closed?: boolean;
}

const DEFAULT_CONFIG: BladeOffsetConfig = {
  offsetMm: 0.25,
  overcutMm: 0.10,
  angleThresholdDeg: 30,
};

function normalize(v: Point2): Point2 | null {
  const len = Math.hypot(v.x, v.y);
  if (len === 0) return null;
  return { x: v.x / len, y: v.y / len };
}

function add(p: Point2, d: Point2, dist: number): Point2 {
  return { x: p.x + d.x * dist, y: p.y + d.y * dist };
}

/** Shortest signed sweep between two angles. */
function sweepDelta(from: number, to: number): { delta: number; sign: 1 | -1 } {
  let delta = to - from;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return { delta, sign: delta >= 0 ? 1 : -1 };
}

/**
 * Compute the compensated machine toolpath for one polyline.
 *
 * Convention: input points are the DESIRED CUT GEOMETRY (where the blade tip
 * must travel). Every emitted line describes the PIVOT path, shifted forward
 * along the cut direction by `offsetMm`, so the trailing tip lands on the
 * intended geometry. Sharp corners additionally get overrun (overcut),
 * an in-place swivel arc, and a relocation nudge onto the next segment.
 */
export function computeBladeOffsetPath(
  points: Point2[],
  config?: Partial<BladeOffsetConfig>,
  options?: BladeOffsetOptions,
): CompensatedSegment[] {
  const cfg = { ...DEFAULT_CONFIG, ...config };
  const closed = options?.closed ?? false;
  const result: CompensatedSegment[] = [];
  if (points.length < 2) return result;

  const thresholdRad = (cfg.angleThresholdDeg * Math.PI) / 180;

  const dirs: Point2[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const d = normalize({ x: points[i + 1]!.x - points[i]!.x, y: points[i + 1]!.y - points[i]!.y });
    if (d) dirs.push(d);
  }
  const segCount = dirs.length;
  if (segCount === 0) return result;

  /** Direction following vertex index v (v ranges 0..segCount-1; closed wraps). */
  const dirAt = (v: number): Point2 | null => {
    if (v < segCount) return dirs[v]!;
    return closed ? dirs[0]! : null;
  };

  for (let i = 0; i < segCount; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const dir = dirs[i]!;
    const nextDir = dirAt(i + 1);

    // Pivot rides offsetMm ahead of the tip ⇒ tip tracks the true geometry.
    const lineStart = add(a, dir, cfg.offsetMm);

    if (!nextDir) {
      // Open-path tail: stop with the tip exactly on the final point.
      result.push({ type: 'line', start: lineStart, end: add(b, dir, cfg.offsetMm) });
      break;
    }

    const dot = dir.x * nextDir.x + dir.y * nextDir.y;
    const turnAngle = Math.acos(Math.max(-1, Math.min(1, dot)));

    if (turnAngle <= thresholdRad) {
      // Gentle bend: no swivel; a micro relocation re-aims the pivot onto
      // the next direction (sub-threshold tip deviation stays within spec).
      result.push({ type: 'line', start: lineStart, end: add(b, dir, cfg.offsetMm) });
      result.push({
        type: 'relocation',
        start: add(b, dir, cfg.offsetMm),
        end: add(b, nextDir, cfg.offsetMm),
      });
      continue;
    }

    // Sharp corner: overrun past the vertex so the tip overcuts, then swivel
    // in place around the stopped pivot, then relocate onto the next line.
    const pivotStop = add(b, dir, cfg.offsetMm + cfg.overcutMm);
    result.push({ type: 'line', start: lineStart, end: pivotStop });

    const tipAngleIn = Math.atan2(-dir.y, -dir.x);
    const tipAngleOut = Math.atan2(-nextDir.y, -nextDir.x);
    const { sign } = sweepDelta(tipAngleIn, tipAngleOut);
    const arcStart = add(pivotStop, { x: -dir.x, y: -dir.y }, cfg.offsetMm);
    const arcEnd = add(pivotStop, { x: -nextDir.x, y: -nextDir.y }, cfg.offsetMm);

    result.push({
      type: 'swivel-arc',
      start: arcStart,
      end: arcEnd,
      center: pivotStop,
      radius: cfg.offsetMm,
      angleStart: tipAngleIn,
      angleEnd: tipAngleOut,
      sweepSign: sign,
    });
    // After the swivel the tip sits at arcEnd; the next cut must begin with
    // the tip at b + nextDir*offset ⇒ firmware nudges the head across.
    result.push({ type: 'relocation', start: arcEnd, end: add(b, nextDir, cfg.offsetMm) });
  }

  // Closed loops already wrap: the final processed vertex was points[last]→
  // points[0]? No — the loop above only walks explicit pairs. Append the
  // wrap-around segment's motions so the loop truly closes.
  if (closed && segCount >= 1) {
    const lastPoint = points[points.length - 1]!;
    const firstPoint = points[0]!;
    const dirLast = normalize({ x: firstPoint.x - lastPoint.x, y: firstPoint.y - lastPoint.y });
    if (dirLast) {
      const dirFirst = dirs[0]!;
      const dot = dirLast.x * dirFirst.x + dirLast.y * dirFirst.y;
      const turnAngle = Math.acos(Math.max(-1, Math.min(1, dot)));
      const lineStart = add(lastPoint, dirLast, cfg.offsetMm);
      result.push({ type: 'line', start: lineStart, end: add(firstPoint, dirLast, cfg.offsetMm) });

      if (turnAngle > thresholdRad) {
        const pivotStop = add(firstPoint, dirLast, cfg.offsetMm + cfg.overcutMm);
        // Trim the plain close-line back to the overrun stop.
        (result[result.length - 1] as Extract<CompensatedSegment, { type: 'line' }>).end = pivotStop;
        const tipAngleIn = Math.atan2(-dirLast.y, -dirLast.x);
        const tipAngleOut = Math.atan2(-dirFirst.y, -dirFirst.x);
        const { sign } = sweepDelta(tipAngleIn, tipAngleOut);
        const arcEnd = add(pivotStop, { x: -dirFirst.x, y: -dirFirst.y }, cfg.offsetMm);
        result.push({
          type: 'swivel-arc',
          start: add(pivotStop, { x: -dirLast.x, y: -dirLast.y }, cfg.offsetMm),
          end: arcEnd,
          center: pivotStop,
          radius: cfg.offsetMm,
          angleStart: tipAngleIn,
          angleEnd: tipAngleOut,
          sweepSign: sign,
        });
        result.push({ type: 'relocation', start: arcEnd, end: add(firstPoint, dirFirst, cfg.offsetMm) });
      }
    }
  }

  return result;
}

/**
 * Flatten compensated motion into polylines (one per segment).
 * Arcs are approximated with `arcSegments` chords per π radians of sweep —
 * matching how HPGL/GPGL/G-code emitters must plot them anyway.
 */
export function flattenCompensatedSegments(
  segments: CompensatedSegment[],
  arcSegmentsPerPi = 8,
): Point2[][] {
  const polylines: Point2[][] = [];
  for (const seg of segments) {
    if (seg.type === 'swivel-arc') {
      let delta = seg.angleEnd - seg.angleStart;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      const steps = Math.max(2, Math.ceil((Math.abs(delta) / Math.PI) * arcSegmentsPerPi));
      const pts: Point2[] = [];
      for (let s = 0; s <= steps; s++) {
        const angle = seg.angleStart + (delta * s) / steps;
        pts.push({
          x: seg.center.x + Math.cos(angle) * seg.radius,
          y: seg.center.y + Math.sin(angle) * seg.radius,
        });
      }
      polylines.push(pts);
    } else {
      polylines.push([{ ...seg.start }, { ...seg.end }]);
    }
  }
  return polylines;
}

/** Total machine travel length across all compensated segments, mm. */
export function compensatedPathLength(segments: CompensatedSegment[]): number {
  let total = 0;
  for (const polyline of flattenCompensatedSegments(segments)) {
    for (let i = 1; i < polyline.length; i++) {
      total += Math.hypot(polyline[i]!.x - polyline[i - 1]!.x, polyline[i]!.y - polyline[i - 1]!.y);
    }
  }
  return total;
}
