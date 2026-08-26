/**
 * Contour offset engine — parallel outline generation in world millimetres.
 *
 * Positive distance expands outward (sticker bleed), negative contracts
 * inward (inset cut line). Corner geometry follows the requested join style:
 *
 *   miter — sharp corner, single vertex along the angle bisector, clamped
 *           by miterLimit (falls back to bevel past the limit)
 *   bevel — corner cut flat between the two offset edge normals
 *   round — arc sampled between the two edge normals
 *
 * Closed rings are re-cleaned through an exact boolean union after
 * offsetting; contracting concave outlines routinely self-intersects and
 * the union pass resolves those loops into valid simple polygons.
 */

import polygonClipping from 'polygon-clipping';

export interface OffsetPoint {
  x: number;
  y: number;
}

export type OffsetJoinType = 'round' | 'miter' | 'bevel';

export interface OffsetOptions {
  /** Millimetres; positive expands, negative insets (default 2). */
  distanceMm: number;
  /** Treat the polyline as a closed ring (default false). */
  closed?: boolean;
  joinType?: OffsetJoinType;
  /** Ratio cap for miter length vs distance (default 4 ≈ ~29° acceptance). */
  miterLimit?: number;
  /** Arc chord tolerance for round joins, mm (default 0.1). */
  arcToleranceMm?: number;
}

export interface OffsetResult {
  /** Offset rings/lines (closed inputs may yield several cleaned rings). */
  paths: OffsetPoint[][];
  closed: boolean[];
  stats: {
    inputVertices: number;
    outputVertices: number;
    /** True when the self-intersection cleanup pass changed the topology. */
    cleaned: boolean;
    /** Corners where a miter exceeded its limit and fell back to bevel. */
    miterFallbacks: number;
  };
}

function perpendicular(v: OffsetPoint): OffsetPoint {
  return { x: -v.y, y: v.x };
}

function normalize(v: OffsetPoint): OffsetPoint {
  const len = Math.hypot(v.x, v.y);
  return len < 1e-12 ? { x: 0, y: 0 } : { x: v.x / len, y: v.y / len };
}

/** Signed area > 0 → counter-clockwise in a y-down space. */
export function signedAreaMm(ring: OffsetPoint[]): number {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i]!;
    const q = ring[(i + 1) % ring.length]!;
    area += p.x * q.y - q.x * p.y;
  }
  return area / 2;
}

/** Chord count so sagitta ≤ tol across `radius` sweeping `angle`. */
function arcSegments(angleRad: number, radiusMm: number, tolMm: number): number {
  const radius = Math.abs(radiusMm);
  if (radius < tolMm) return 1;
  const step = 2 * Math.acos(Math.max(-1, 1 - tolMm / radius));
  return Math.max(1, Math.min(64, Math.ceil(Math.abs(angleRad) / step)));
}

/**
 * Offset one polyline or closed ring by distanceMm.
 * Open lines keep endpoints on their single edge normal; closed rings wrap
 * every vertex through the join logic.
 */
export function offsetPolylineMm(points: OffsetPoint[], options: OffsetOptions): OffsetResult {
  const distanceMm = options.distanceMm;
  const closed = options.closed ?? false;
  const joinType = options.joinType ?? 'round';
  const miterLimit = options.miterLimit ?? 4;
  const arcTol = options.arcToleranceMm ?? 0.1;

  if (Math.abs(distanceMm) < 1e-3 || points.length < 2 || (closed && points.length < 3)) {
    return {
      paths: [points.map((p) => ({ ...p }))],
      closed: [closed],
      stats: { inputVertices: points.length, outputVertices: points.length, cleaned: false, miterFallbacks: 0 },
    };
  }

  // Winding decides which perpendicular direction is "outward" here.
  // perpendicular() yields the LEFT normal, which faces INWARD on CCW rings
  // (positive signed area) and OUTWARD on CW rings. Open lines have no
  // winding — preserve the historical left-side convention.
  const area = closed ? signedAreaMm(points) : 0;
  const outwardSide = !closed ? 1 : area > 0 ? -1 : 1;
  const sign = (distanceMm >= 0 ? 1 : -1) * outwardSide;
  const dist = Math.abs(distanceMm);

  const out: OffsetPoint[] = [];
  let miterFallbacks = 0;
  const n = points.length;

  for (let i = 0; i < n; i++) {
    const prev = points[(i - 1 + n) % n]!;
    const curr = points[i]!;
    const next = points[(i + 1) % n]!;

    const hasPrev = closed || i > 0;
    const hasNext = closed || i < n - 1;

    const vIn = hasPrev ? { x: curr.x - prev.x, y: curr.y - prev.y } : null;
    const vOut = hasNext ? { x: next.x - curr.x, y: next.y - curr.y } : null;

    const nIn = vIn ? normalize(perpendicular(vIn)) : null;
    const nOut = vOut ? normalize(perpendicular(vOut)) : null;

    // Open-line endpoints: single edge normal, no join.
    if (!nIn || !nOut) {
      const nn = (nIn ?? nOut)!;
      out.push({ x: curr.x + nn.x * dist * sign, y: curr.y + nn.y * dist * sign });
      continue;
    }

    let bisector = normalize({ x: nIn.x + nOut.x, y: nIn.y + nOut.y });
    if (Math.hypot(bisector.x, bisector.y) < 1e-9) {
      bisector = nIn; // 180° reversal — degenerate spine
    }
    const cosHalf = nIn.x * bisector.x + nIn.y * bisector.y;
    const crossZ = nIn.x * nOut.y - nIn.y * nOut.x;
    const turnAngle = Math.atan2(crossZ, nIn.x * nOut.x + nIn.y * nOut.y);

    if (Math.abs(turnAngle) < 1e-6) {
      out.push({ x: curr.x + bisector.x * dist * sign, y: curr.y + bisector.y * dist * sign });
      continue;
    }

    if (joinType === 'round') {
      const steps = arcSegments(turnAngle, dist, arcTol);
      const startAngle = Math.atan2(nIn.y, nIn.x);
      for (let s = 0; s <= steps; s++) {
        const t = startAngle + (turnAngle * s) / steps;
        out.push({
          x: curr.x + Math.cos(t) * dist * sign,
          y: curr.y + Math.sin(t) * dist * sign,
        });
      }
      continue;
    }

    const miterScale = 1 / Math.max(cosHalf, 1e-6);
    if (joinType === 'miter' && miterScale <= miterLimit) {
      out.push({
        x: curr.x + bisector.x * dist * miterScale * sign,
        y: curr.y + bisector.y * dist * miterScale * sign,
      });
      continue;
    }

    if (joinType === 'miter') miterFallbacks++;
    // Bevel (and over-limit miter fallback): flat corner cut.
    out.push({ x: curr.x + nIn.x * dist * sign, y: curr.y + nIn.y * dist * sign });
    out.push({ x: curr.x + nOut.x * dist * sign, y: curr.y + nOut.y * dist * sign });
  }

  let paths: OffsetPoint[][] = [out];
  let closedFlags: boolean[] = [closed];
  let cleaned = false;

  // Self-intersection cleanup for closed rings: exact union of the ring with
  // itself resolves bowtie overlaps from concave insets.
  if (closed) {
    if (Math.abs(signedAreaMm(out)) > 1e-6) {
      try {
        const geom = [[out.map((p) => [p.x, p.y] as [number, number])]] as unknown as polygonClipping.MultiPolygon;
        const unified = polygonClipping.union(geom);
        const totalRings = unified.reduce((sum, poly) => sum + poly.length, 0);
        if (totalRings > 0) {
          const rebuilt: OffsetPoint[][] = [];
          for (const poly of unified) {
            for (const ring of poly) {
              const pts = ring.slice(0, -1).map(([x, y]) => ({ x, y }));
              if (pts.length >= 3) rebuilt.push(pts);
            }
          }
          if (rebuilt.length > 0) {
            const afterVerts = rebuilt.reduce((sum, r) => sum + r.length, 0);
            cleaned = totalRings > 1 || afterVerts !== out.length;
            paths = rebuilt;
            closedFlags = rebuilt.map(() => true);
          }
        }
      } catch {
        // Degenerate collapse (e.g. inset larger than the shape) — keep raw.
      }
    }
  }

  return {
    paths,
    closed: closedFlags,
    stats: {
      inputVertices: n,
      outputVertices: paths.reduce((sum, p) => sum + p.length, 0),
      cleaned,
      miterFallbacks,
    },
  };
}
