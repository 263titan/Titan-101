import type { CanvasShape, Point2D, Subpath } from './canvas-operations.js';
import { engineBridge } from './engine-bridge.js';
import { computeBladeOffsetPath, unionRings, ringsToPolygons, GPGL_UNITS_PER_MM, RML1_UNITS_PER_MM, DMPL_UNITS_PER_MM } from '@titan/motion-hal';
import type { CompensatedSegment, SpoolerContour } from '@titan/motion-hal';

const PX_PER_MM = 96 / 25.4;

function mm(valuePx: number): number { return valuePx / PX_PER_MM; }
function hpgl(valuePx: number): number { return Math.round(mm(valuePx) * 40); }
function gcode(valuePx: number): string { return mm(valuePx).toFixed(3); }

export interface CutPath {
  points: Point2D[];
  closed: boolean;
}

function transformPoint(shape: CanvasShape, point: Point2D): Point2D {
  if (!shape.rotation) return point;
  const cx = shape.x + shape.width / 2;
  const cy = shape.y + shape.height / 2;
  const cos = Math.cos(shape.rotation);
  const sin = Math.sin(shape.rotation);
  const dx = point.x - cx;
  const dy = point.y - cy;
  return { x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos };
}

function ellipsePoints(shape: CanvasShape, segments = 64): Point2D[] {
  const points: Point2D[] = [];
  const cx = shape.x + shape.width / 2;
  const cy = shape.y + shape.height / 2;
  for (let i = 0; i < segments; i++) {
    const angle = (i / segments) * Math.PI * 2;
    points.push(transformPoint(shape, { x: cx + Math.cos(angle) * shape.width / 2, y: cy + Math.sin(angle) * shape.height / 2 }));
  }
  return points;
}

function rectPoints(shape: CanvasShape): Point2D[] {
  return [
    transformPoint(shape, { x: shape.x, y: shape.y }),
    transformPoint(shape, { x: shape.x + shape.width, y: shape.y }),
    transformPoint(shape, { x: shape.x + shape.width, y: shape.y + shape.height }),
    transformPoint(shape, { x: shape.x, y: shape.y + shape.height }),
  ];
}

function linePoints(shape: CanvasShape): Point2D[] {
  return shape.points.slice(0, 2).map((point) => transformPoint(shape, point));
}

function pathPoints(shape: CanvasShape): Point2D[] {
  if (shape.pathSegments.length === 0) return shape.points.map((point) => transformPoint(shape, point));
  const points: Point2D[] = [];
  const segments = shape.pathSegments;
  const segmentCount = shape.closed ? segments.length : Math.max(0, segments.length - 1);
  for (let i = 0; i < segmentCount; i++) {
    const current = segments[i]!;
    const next = segments[(i + 1) % segments.length]!;
    const p0 = transformPoint(shape, current.anchor);
    const p3 = transformPoint(shape, next.anchor);
    const p1 = transformPoint(shape, current.handleOut ?? current.anchor);
    const p2 = transformPoint(shape, next.handleIn ?? next.anchor);
    const flattened = engineBridge.flattenBezier(p0, p1, p2, p3, 0.25);
    if (i === 0) points.push(...flattened);
    else points.push(...flattened.slice(1));
  }
  if (points.length === 0) points.push(...segments.map((segment) => transformPoint(shape, segment.anchor)));
  return points;
}

/**
 * Flatten a single subpath of a compound path into cutter points.
 * Each subpath becomes its own closed loop so inner counters
 * (holes in B, e, a, P, R, A…) are cut as separate pen-up moves.
 */
function subpathPoints(shape: CanvasShape, subpath: Subpath): Point2D[] {
  if (subpath.segments.length === 0) return [];
  const points: Point2D[] = [];
  const segments = subpath.segments;
  const segmentCount = subpath.closed ? segments.length : Math.max(0, segments.length - 1);
  for (let i = 0; i < segmentCount; i++) {
    const current = segments[i]!;
    const next = segments[(i + 1) % segments.length]!;
    const p0 = transformPoint(shape, current.anchor);
    const p3 = transformPoint(shape, next.anchor);
    const p1 = transformPoint(shape, current.handleOut ?? current.anchor);
    const p2 = transformPoint(shape, next.handleIn ?? next.anchor);
    const flattened = engineBridge.flattenBezier(p0, p1, p2, p3, 0.25);
    if (i === 0) points.push(...flattened);
    else points.push(...flattened.slice(1));
  }
  if (points.length === 0) points.push(...segments.map((segment) => transformPoint(shape, segment.anchor)));
  return points;
}

/** Options controlling which canvas geometry becomes cutter paths. */
export interface CollectCutPathsOptions {
  /**
   * Registration-mark shapes are print-only by default (the optical sensor
   * reads them; the blade must not destroy them). Enable to also cut them
   * for manual-alignment workflows.
   */
  includeRegistrationMarks?: boolean;
}

/** Collect only vector geometry that has an actual cutter path. Text and raster assets are excluded. */
export function collectCutPaths(shapes: CanvasShape[], output: CutPath[] = [], options?: CollectCutPathsOptions): CutPath[] {
  for (const shape of shapes) {
    if (shape.type === 'group') {
      collectCutPaths(shape.childShapes ?? [], output, options);
      continue;
    }
    if (shape.isRegistrationMark && !options?.includeRegistrationMarks) continue;
    // Compound paths: emit one CutPath per subpath so outer contours AND
    // inner counter holes are both plotted (pen lifts between loops).
    if (shape.type === 'path' && shape.subpaths && shape.subpaths.length > 0) {
      for (const subpath of shape.subpaths) {
        const points = subpathPoints(shape, subpath);
        if (points.length >= 2) output.push({ points, closed: subpath.closed });
      }
      continue;
    }
    let points: Point2D[] = [];
    if (shape.type === 'rect') points = rectPoints(shape);
    else if (shape.type === 'ellipse') points = ellipsePoints(shape);
    else if (shape.type === 'line') points = linePoints(shape);
    else if (shape.type === 'path') points = pathPoints(shape);
    // Rects and ellipses are geometrically closed even though their stored
    // flag says otherwise (the editor uses closed:false to skip handle
    // rendering) — an unclosed rect would cut only three sides.
    const geometricallyClosed = shape.type === 'rect' || shape.type === 'ellipse';
    if (points.length >= 2) {
      output.push({
        points,
        closed: geometricallyClosed || (shape.type !== 'line' && shape.closed !== false),
      });
    }
  }
  return output;
}

function compileHpgl2Paths(paths: CutPath[], artboardW: number, artboardH: number, speedMmPerSecond: number, force?: number): string {
  const lines = ['IN;', `IP0,0,${hpgl(artboardW)},${hpgl(artboardH)};`, `VS${Math.max(1, Math.round(speedMmPerSecond / 10))};`];
  if (force !== undefined) lines.push(`FS${Math.max(0, Math.round(force))};`);
  for (const path of paths) {
    const first = path.points[0]!;
    lines.push(`PU${hpgl(first.x)},${hpgl(first.y)};`);
    if (path.points.length > 1) lines.push(`PD${path.points.slice(1).map((point) => `${hpgl(point.x)},${hpgl(point.y)}`).join(',')};`);
    if (path.closed) lines.push(`PD${hpgl(first.x)},${hpgl(first.y)};`);
    lines.push('PU;');
  }
  lines.push('PG;');
  return lines.join('\n');
}

function compileGcodePaths(paths: CutPath[], speedMmPerSecond: number, force?: number): string {
  const lines = ['G21 ; millimeters', 'G90 ; absolute positioning', 'G0 Z5.000'];
  const feedrate = Math.max(1, Math.round(speedMmPerSecond * 60));
  if (force !== undefined) lines.push(`M3 S${Math.max(0, Math.round(force))} ; blade force`);
  for (const path of paths) {
    const first = path.points[0]!;
    lines.push(`G0 X${gcode(first.x)} Y${gcode(first.y)}`);
    lines.push(`G1 Z0.000 F${feedrate}`);
    for (const point of path.points.slice(1)) lines.push(`G1 X${gcode(point.x)} Y${gcode(point.y)} F${feedrate}`);
    if (path.closed) lines.push(`G1 X${gcode(first.x)} Y${gcode(first.y)} F${feedrate}`);
    lines.push('G0 Z5.000');
  }
  if (force !== undefined) lines.push('M5 ; blade off');
  lines.push('M30 ; program end');
  return lines.join('\n');
}

export function compileHpgl2(
  shapes: CanvasShape[],
  artboardW: number,
  artboardH: number,
  speedMmPerSecond = 450,
  force?: number,
  options?: CollectCutPathsOptions,
): string {
  return compileHpgl2Paths(collectCutPaths(shapes, [], options), artboardW, artboardH, speedMmPerSecond, force);
}

export function compileGcode(shapes: CanvasShape[], speedMmPerSecond = 450, force?: number, options?: CollectCutPathsOptions): string {
  return compileGcodePaths(collectCutPaths(shapes, [], options), speedMmPerSecond, force);
}

export function compileGpgl(shapes: CanvasShape[], options?: CollectCutPathsOptions): string {
  return compileGpglPaths(collectCutPaths(shapes, [], options));
}

/**
 * Exact boolean union across overlapping cut paths, in millimetre space.
 * Script/connected glyphs self-overlap at entry/exit strokes; cutting them
 * un-welded doubles the blade over every overlap. Union is geometrically
 * identical for disjoint paths, so this is safe to run unconditionally —
 * only genuinely overlapping loops merge. Holes stay wound opposite their
 * outers (see motion-hal script-weld).
 */
export function weldCutPaths(paths: CutPath[]): { paths: CutPath[]; merged: boolean } {
  const closedRings = paths
    .filter((path) => path.closed && path.points.length >= 3)
    .map((path) => path.points.map((p) => [p.x / PX_PER_MM, p.y / PX_PER_MM] as [number, number]));
  if (closedRings.length === 0) return { paths, merged: false };

  const welded = unionRings(ringsToPolygons(closedRings), 1e-6);
  const openPaths = paths.filter((path) => !(path.closed && path.points.length >= 3));
  if (welded.length === 0) return { paths: openPaths, merged: false };

  const weldedPaths: CutPath[] = welded.map((polygon) =>
    polygon.map((ring) => ({
      points: ring.map(([xMm, yMm]) => ({ x: xMm * PX_PER_MM, y: yMm * PX_PER_MM })),
      closed: true,
    })),
  ).flat();

  return {
    paths: [...weldedPaths, ...openPaths],
    merged: weldedPaths.length + openPaths.length < paths.length,
  };
}

/**
 * Single source of truth for spooler input: converts canvas cut paths into
 * millimetre-space compensated contours ("compensate in mm, spool in mm").
 * Shared by file export and live serial dispatch so both paths are
 * byte-for-byte identical for the same settings.
 */
export function buildSpoolContours(
  paths: CutPath[],
  bladeOffsetMm: number,
  overcutMm: number,
): SpoolerContour[] {
  return paths.map((path) => {
    const geometryMm = path.points.map((p) => ({ x: p.x / PX_PER_MM, y: p.y / PX_PER_MM }));
    let segments: CompensatedSegment[];
    if (bladeOffsetMm > 0 && geometryMm.length >= 2) {
      segments = computeBladeOffsetPath(
        geometryMm,
        { offsetMm: bladeOffsetMm, overcutMm, angleThresholdDeg: 30 },
        { closed: path.closed },
      );
    } else {
      if (geometryMm.length < 2) return { segments: [] };
      const ring = path.closed ? [...geometryMm, geometryMm[0]!] : geometryMm;
      segments = [];
      for (let i = 1; i < ring.length; i++) {
        segments.push({ type: 'line', start: ring[i - 1]!, end: ring[i]! });
      }
    }
    return { segments };
  });
}

/** Roland RML-1 (CAMM-1): 0.025 mm grid, PA absolute framing, H; home. */
export function compileRml1Paths(paths: CutPath[], speedMmPerSecond = 300, force?: number): string {
  const u = (p: Point2D): string => `${Math.round(mm(p.x) * RML1_UNITS_PER_MM)},${Math.round(mm(p.y) * RML1_UNITS_PER_MM)}`;
  const lines: string[] = ['IN;', 'PA;', '!ST1;', `VS${Math.max(1, Math.round(speedMmPerSecond / 10))};`];
  if (force !== undefined) lines.push(`!PC${Math.max(0, Math.round(force))};`);
  for (const path of paths) {
    const first = path.points[0]!;
    lines.push(`PU${u(first)};`);
    for (const point of path.points.slice(1)) lines.push(`PD${u(point)};`);
    if (path.closed) lines.push(`PD${u(first)};`);
  }
  lines.push('PU;', 'H;');
  return lines.join('\n');
}

/** Houston Instruments DM/PL (Summa legacy / Creation PCut): ;V;P1; U/D moves. */
export function compileDmplPaths(paths: CutPath[], speedMmPerSecond = 300): string {
  const u = (p: Point2D): string => `${Math.round(mm(p.x) * DMPL_UNITS_PER_MM)},${Math.round(mm(p.y) * DMPL_UNITS_PER_MM)}`;
  const lines: string[] = [';:IN;H;', `;V${Math.max(1, Math.round(speedMmPerSecond / 10))};`, ';P1;'];
  for (const path of paths) {
    const first = path.points[0]!;
    lines.push(`U${u(first)};`);
    for (const point of path.points.slice(1)) lines.push(`D${u(point)};`);
    if (path.closed) lines.push(`D${u(first)};`);
  }
  lines.push('U0,0;', ';E;');
  return lines.join('\n');
}

/**
 * Native Graphtec GP-GL: ESC-initiated, 0.1 mm grid, M/D moves, H; home.
 * Replaces the previous Gerber-style X/Y D01 output which no Graphtec unit accepts.
 */
export function compileGpglPaths(paths: CutPath[]): string {
  const U = (p: Point2D): string => `${Math.round(mm(p.x) * GPGL_UNITS_PER_MM)},${Math.round(mm(p.y) * GPGL_UNITS_PER_MM)}`;
  const lines: string[] = ['\x1b\x03', ';J0;'];
  for (const path of paths) {
    const first = path.points[0]!;
    lines.push(`M${U(first)};`);
    for (const point of path.points.slice(1)) lines.push(`D${U(point)};`);
    if (path.closed) lines.push(`D${U(first)};`);
  }
  lines.push('H;');
  return lines.join('\n');
}

/**
 * Brother ScanNCut requires FCM vector files delivered via USB mass-storage
 * or WLAN transfer — raw serial streaming is physically impossible on this
 * hardware, so any serial dispatch attempt is refused with guidance.
 */
export function compileFcmJob(): { ok: false; error: string } {
  return {
    ok: false,
    error:
      'Brother ScanNCut (FCM) cannot accept streamed cut data over serial. ' +
      'Export the design as an FCM file and transfer it via USB drive or ScanNCutCanvas (WLAN).',
  };
}

export { compileHpgl2Paths, compileGcodePaths };
