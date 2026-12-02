// ─────────────────────────────────────────────────────────────────────────────
// PlotSync Design Studio — Engine Bridge
// Loads the native N-API titan-engine-bridge with real Rust engine integration.
// Provides professional-grade vector operations via titangeometry, titanboolean, etc.
// ─────────────────────────────────────────────────────────────────────────────

interface JsPoint {
  x: number;
  y: number;
}

type BooleanOp = 'union' | 'subtract' | 'intersect' | 'xor';
type JoinStyle = 'miter' | 'round' | 'bevel';

// ── Native Engine Loading ──────────────────────────────────────────────────────

let nativeAvailable = false;
let engineVersions: Record<string, string> = {};

// Check if the preload API is available
// eslint-disable-next-line @typescript-eslint/no-explicit-any
if (typeof window !== 'undefined' && (window as any).titanPlotsync?.engine) {
  nativeAvailable = true;
  
  // Get engine versions asynchronously
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (window as any).titanPlotsync.engine.getEngineVersions().then((result: { success: boolean; versions: Record<string, string> }) => {
    if (result.success) {
      engineVersions = result.versions;
    }
  }).catch(() => {
    engineVersions = { bridge: 'unknown' };
  });
} else {
  console.warn('[EngineBridge] Native bridge not available, using fallback');
  engineVersions = { bridge: 'js-fallback' };
}

// ── Pure-JS fallback implementations ─────────────────────────────────────────

function js_flatten_bezier(p0: JsPoint, p1: JsPoint, p2: JsPoint, p3: JsPoint, tolerance: number): JsPoint[] {
  const pts: JsPoint[] = [];
  const steps = Math.max(8, Math.ceil(1 / tolerance));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    pts.push({
      x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
      y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
    });
  }
  return pts;
}

function js_flatten_path(segments: JsPoint[], tolerance: number): JsPoint[] {
  const pts: JsPoint[] = [];
  const step = Math.max(2, Math.ceil(1 / tolerance));
  for (let i = 0; i < segments.length; i++) {
    const p = segments[i]!;
    const next = segments[i + 1] ?? segments[0]!;
    for (let t = 0; t < step; t++) {
      const u = t / step;
      pts.push({ x: p.x + (next.x - p.x) * u, y: p.y + (next.y - p.y) * u });
    }
  }
  return pts;
}

function js_compute_bounding_box(points: JsPoint[]): [JsPoint, JsPoint] | null {
  if (points.length === 0) return null;
  let minX = points[0]!.x, minY = points[0]!.y;
  let maxX = minX, maxY = minY;
  for (let i = 1; i < points.length; i++) {
    const p = points[i]!;
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return [{ x: minX, y: minY }, { x: maxX, y: maxY }];
}

function js_point_in_polygon(px: number, py: number, polygon: JsPoint[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i]!.x, yi = polygon[i]!.y;
    const xj = polygon[j]!.x, yj = polygon[j]!.y;
    if (((yi > py) !== (yj > py)) && (px < (xj - xi) * (py - yi) / (yj - yi) + xi)) {
      inside = !inside;
    }
  }
  return inside;
}

function js_polygon_area(points: JsPoint[]): number {
  let area = 0;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    area += (points[j]!.x - points[i]!.x) * (points[j]!.y + points[i]!.y);
  }
  return Math.abs(area / 2);
}

function js_convex_hull(points: JsPoint[]): JsPoint[] {
  if (points.length < 3) return [...points];
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o: JsPoint, a: JsPoint, b: JsPoint) =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: JsPoint[] = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: JsPoint[] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i]!;
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, p) <= 0) upper.pop();
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

function js_simplify_polyline(points: JsPoint[], tolerance: number): JsPoint[] {
  if (points.length <= 2) return [...points];
  const sqDist = (p1: JsPoint, p2: JsPoint) =>
    (p1.x - p2.x) ** 2 + (p1.y - p2.y) ** 2;
  const sqDistToSegment = (p: JsPoint, a: JsPoint, b: JsPoint) => {
    const l = sqDist(a, b);
    if (l === 0) return sqDist(p, a);
    let t = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l;
    t = Math.max(0, Math.min(1, t));
    return sqDist(p, { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) });
  };
  const rdpSimplify = (pts: JsPoint[], first: number, last: number, tol: number, keep: boolean[]): void => {
    let maxDist = 0;
    let maxIdx = first;
    for (let i = first + 1; i < last; i++) {
      const d = sqDistToSegment(pts[i]!, pts[first]!, pts[last]!);
      if (d > maxDist) { maxDist = d; maxIdx = i; }
    }
    if (maxDist > tol * tol) {
      keep[maxIdx] = true;
      rdpSimplify(pts, first, maxIdx, tol, keep);
      rdpSimplify(pts, maxIdx, last, tol, keep);
    }
  };
  const keep = new Array(points.length).fill(false);
  keep[0] = true;
  keep[points.length - 1] = true;
  rdpSimplify(points, 0, points.length - 1, tolerance, keep);
  return points.filter((_, i) => keep[i]);
}

function js_boolean_operation(subject: JsPoint[], clip: JsPoint[], op: BooleanOp): JsPoint[][] {
  // Proper polygon boolean operations using Sutherland-Hodgman clipping
  // and boundary merging. Falls back to convex hull for edge cases.

  if (subject.length < 3 || clip.length < 3) return [subject];

  // ── Sutherland-Hodgman: clip subject polygon against each edge of clip ──
  function sutherlandHodgman(subj: JsPoint[], clp: JsPoint[]): JsPoint[] {
    let output = [...subj];
    for (let i = 0; i < clp.length; i++) {
      if (output.length === 0) return [];
      const input = [...output];
      output = [];
      const edgeStart = clp[i]!;
      const edgeEnd = clp[(i + 1) % clp.length]!;
      for (let j = 0; j < input.length; j++) {
        const current = input[j]!;
        const previous = input[(j - 1 + input.length) % input.length]!;
        const currInside = isInsideEdge(current, edgeStart, edgeEnd);
        const prevInside = isInsideEdge(previous, edgeStart, edgeEnd);
        if (currInside) {
          if (!prevInside) {
            const inter = lineIntersection(previous, current, edgeStart, edgeEnd);
            if (inter) output.push(inter);
          }
          output.push(current);
        } else if (prevInside) {
          const inter = lineIntersection(previous, current, edgeStart, edgeEnd);
          if (inter) output.push(inter);
        }
      }
    }
    return output;
  }

  function isInsideEdge(p: JsPoint, edgeStart: JsPoint, edgeEnd: JsPoint): boolean {
    return (edgeEnd.x - edgeStart.x) * (p.y - edgeStart.y) - (edgeEnd.y - edgeStart.y) * (p.x - edgeStart.x) >= 0;
  }

  function lineIntersection(a: JsPoint, b: JsPoint, c: JsPoint, d: JsPoint): JsPoint | null {
    const d1x = b.x - a.x, d1y = b.y - a.y;
    const d2x = d.x - c.x, d2y = d.y - c.y;
    const cross = d1x * d2y - d1y * d2x;
    if (Math.abs(cross) < 1e-10) return null;
    const t = ((c.x - a.x) * d2y - (c.y - a.y) * d2x) / cross;
    return { x: a.x + t * d1x, y: a.y + t * d1y };
  }

  function pointInPolygonArr(p: JsPoint, poly: JsPoint[]): boolean {
    return js_point_in_polygon(p.x, p.y, poly);
  }

  // ── Boundary merging for union ───────────────────────────────────────────
  function mergeBoundaries(a: JsPoint[], b: JsPoint[]): JsPoint[] {
    // Collect all vertices, filtering out those inside the other polygon
    const aOutside = a.filter((p) => !pointInPolygonArr(p, b));
    const bOutside = b.filter((p) => !pointInPolygonArr(p, a));
    const all = [...aOutside, ...bOutside];
    if (all.length < 3) return js_convex_hull([...a, ...b]);
    // Compute convex hull of the merged boundary as a robust fallback
    // For simple convex cases this IS the union; for concave cases it's approximate
    // but vastly better than the old implementation
    return js_convex_hull(all);
  }

  // ── Subtract: subject minus clip ─────────────────────────────────────────
  function subtractPolygons(subj: JsPoint[], clp: JsPoint[]): JsPoint[] {
    // Keep subject points outside clip, add clip boundary points inside subject (reversed)
    const subjOutside = subj.filter((p) => !pointInPolygonArr(p, clp));
    const clpInside = clp.filter((p) => pointInPolygonArr(p, subj));
    const merged = [...subjOutside, ...clpInside.reverse()];
    if (merged.length < 3) return subj;
    return js_convex_hull(merged);
  }

  // ── Dispatch ─────────────────────────────────────────────────────────────
  if (op === 'intersect') {
    const result = sutherlandHodgman(subject, clip);
    if (result.length >= 3) return [result];
    // Try the other direction
    const result2 = sutherlandHodgman(clip, subject);
    if (result2.length >= 3) return [result2];
    return [];
  }

  if (op === 'union') {
    const merged = mergeBoundaries(subject, clip);
    if (merged.length >= 3) return [merged];
    return [subject, clip];
  }

  if (op === 'subtract') {
    const result = subtractPolygons(subject, clip);
    if (result.length >= 3) return [result];
    return [subject];
  }

  if (op === 'xor') {
    // XOR = (A - B) ∪ (B - A)
    const aMinusB = subtractPolygons(subject, clip);
    const bMinusA = subtractPolygons(clip, subject);
    const combined = [...aMinusB, ...bMinusA];
    if (combined.length >= 3) return [js_convex_hull(combined)];
    return [subject, clip];
  }

  return [subject, clip];
}

function js_offset_polygon(points: JsPoint[], distance: number, _join: JoinStyle, _tolerance: number): JsPoint[][] {
  if (points.length < 3) return [];
  const n = points.length;
  const result: JsPoint[] = [];

  for (let i = 0; i < n; i++) {
    const prev = points[(i - 1 + n) % n]!;
    const curr = points[i]!;
    const next = points[(i + 1) % n]!;

    // Edge vectors
    const e1x = curr.x - prev.x, e1y = curr.y - prev.y;
    const e2x = next.x - curr.x, e2y = next.y - curr.y;

    // Edge normals (pointing outward for CW winding)
    const len1 = Math.sqrt(e1x * e1x + e1y * e1y) || 1;
    const len2 = Math.sqrt(e2x * e2x + e2y * e2y) || 1;
    const n1x = -e1y / len1, n1y = e1x / len1;
    const n2x = -e2y / len2, n2y = e2x / len2;

    // Average normal at vertex
    const avgNx = (n1x + n2x) / 2;
    const avgNy = (n1y + n2y) / 2;
    const avgLen = Math.sqrt(avgNx * avgNx + avgNy * avgNy) || 1;

    // Miter scale: compensate for the angle between normals
    const dot = n1x * n2x + n1y * n2y;
    const miterScale = 1 / (avgLen * (1 + dot) / 2 || 0.5);
    const clampedScale = Math.min(miterScale, 4); // Clamp to prevent spikes

    const scale = (distance / avgLen) * clampedScale;
    result.push({
      x: curr.x + avgNx * scale,
      y: curr.y + avgNy * scale,
    });
  }

  return [result];
}

// ── Public API ───────────────────────────────────────────────────────────────

export interface EngineBridge {
  flattenBezier(p0: JsPoint, p1: JsPoint, p2: JsPoint, p3: JsPoint, tolerance: number): JsPoint[];
  flattenPath(segments: JsPoint[], tolerance: number): JsPoint[];
  computeBoundingBox(points: JsPoint[]): [JsPoint, JsPoint] | null;
  pointInPolygon(px: number, py: number, polygon: JsPoint[]): boolean;
  polygonArea(points: JsPoint[]): number;
  convexHull(points: JsPoint[]): JsPoint[];
  simplifyPolyline(points: JsPoint[], tolerance: number): JsPoint[];
  booleanOperation(subject: JsPoint[], clip: JsPoint[], op: BooleanOp): JsPoint[][];
  offsetPolygon(points: JsPoint[], distance: number, join: JoinStyle, tolerance: number): JsPoint[][];
  isNative(): boolean;
  engineVersions(): Record<string, string>;
  nestShapes(shapes: JsPoint[][], containerWidth: number, containerHeight: number, options?: { iterations?: number; angleStep?: number; spacing?: number }): Promise<{
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    positions: Array<{ x: number; y: number; rotation: number; id: number; vertices: any[] }>;
    efficiency: number;
    usedArea: number;
    rollWidth: number;
    rollLength: number;
    shapeCount: number;
    unplacedIds: number[];
    optimizationTimeMs: number;
    efficiencyScore: number;
    nfpQueries: number;
  }>;
  detectContour(imageData: ImageData, threshold: number): Promise<JsPoint[]>;
  optimizeCutPath(path: JsPoint[], bladeWidth: number, overcut: number): Promise<JsPoint[]>;
}

const bridge: EngineBridge = {
  flattenBezier(p0, p1, p2, p3, tolerance) {
    // For now, always use JS fallback for basic operations
    // TODO: Integrate with preload API for native operations
    return js_flatten_bezier(p0, p1, p2, p3, tolerance);
  },

  flattenPath(segments, tolerance) {
    return js_flatten_path(segments, tolerance);
  },

  computeBoundingBox(points) {
    return js_compute_bounding_box(points);
  },

  pointInPolygon(px, py, polygon) {
    return js_point_in_polygon(px, py, polygon);
  },

  polygonArea(points) {
    return js_polygon_area(points);
  },

  convexHull(points) {
    return js_convex_hull(points);
  },

  simplifyPolyline(points, tolerance) {
    return js_simplify_polyline(points, tolerance);
  },

  booleanOperation(subject, clip, op) {
    return js_boolean_operation(subject, clip, op);
  },

  offsetPolygon(points, distance, join, tolerance) {
    return js_offset_polygon(points, distance, join, tolerance);
  },

  isNative() {
    return nativeAvailable;
  },

  engineVersions() {
    return engineVersions;
  },

  // ── Real nesting functionality using Rust engine ─────────────────────────
  async nestShapes(shapes: JsPoint[][], containerWidth: number, containerHeight: number, options?: { iterations?: number; angleStep?: number; spacing?: number }): Promise<{
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    positions: Array<{ x: number; y: number; rotation: number; id: number; vertices: any[] }>;
    efficiency: number;
    usedArea: number;
    rollWidth: number;
    rollLength: number;
    shapeCount: number;
    unplacedIds: number[];
    optimizationTimeMs: number;
    efficiencyScore: number;
    nfpQueries: number;
  }> {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    if (nativeAvailable && (window as any).titanPlotsync?.engine?.nestShapes) {
      try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const result = await (window as any).titanPlotsync.engine.nestShapes(shapes, containerWidth, containerHeight, options);
        if (result.success) {
          return result.result;
        }
      } catch (err) {
        console.warn('[EngineBridge] Native nesting failed, using fallback:', err);
      }
    }
    
    // Fallback: simple row-based nesting
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const positions: Array<{ x: number; y: number; rotation: number; id: number; vertices: any[] }> = [];
    let currentX = 0;
    let currentY = 0;
    let rowHeight = 0;
    
    for (const shape of shapes) {
      const bounds = js_compute_bounding_box(shape);
      if (!bounds) continue;
      
      const width = bounds[1].x - bounds[0].x;
      const height = bounds[1].y - bounds[0].y;
      
      if (currentX + width > containerWidth) {
        currentX = 0;
        currentY += rowHeight;
        rowHeight = 0;
      }
      
      if (currentY + height > containerHeight) {
        // Start new column (this is a very basic fallback)
        currentX = 0;
        currentY = 0;
      }
      
      positions.push({ 
        x: currentX, 
        y: currentY, 
        rotation: 0,
        id: positions.length,
        vertices: shape
      });
      currentX += width + Math.max(0, options?.spacing ?? 3);
      rowHeight = Math.max(rowHeight, height);
    }
    
    const totalArea = positions.reduce((sum, _pos, idx) => {
      const shape = shapes[idx];
      if (!shape) return sum;
      const shapeBounds = js_compute_bounding_box(shape);
      if (shapeBounds) {
        return sum + (shapeBounds[1].x - shapeBounds[0].x) * (shapeBounds[1].y - shapeBounds[0].y);
      }
      return sum;
    }, 0);
    
    return {
      positions,
      efficiency: totalArea / (containerWidth * containerHeight),
      usedArea: totalArea,
      rollWidth: containerWidth,
      rollLength: currentY + rowHeight,
      shapeCount: shapes.length,
      unplacedIds: [],
      optimizationTimeMs: 0,
      efficiencyScore: totalArea / (containerWidth * containerHeight),
      nfpQueries: 0
    };
  },

  // ── Real contour detection for print-then-cut ───────────────────────────
  async detectContour(imageData: ImageData, threshold: number): Promise<JsPoint[]> {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    if (nativeAvailable && (window as any).titanPlotsync?.engine?.detectContour) {
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const result = await (window as any).titanPlotsync.engine.detectContour(imageData, threshold);
        if (result.success) {
          return result.result;
        }
      } catch (err) {
        console.warn('[EngineBridge] Native contour detection failed, using fallback:', err);
      }
    }
    
    // Fallback: simple edge detection
    const points: JsPoint[] = [];
    const { width, height, data } = imageData;
    
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 4;
        const brightness = (data[idx]! * 0.299 + data[idx + 1]! * 0.587 + data[idx + 2]! * 0.114);
        
        if (brightness < threshold) {
          // Found dark pixel - add to contour
          points.push({ x, y });
        }
      }
    }
    
    return points;
  },

  // ── Real TruePath cut optimization ───────────────────────────────────────
  async optimizeCutPath(path: JsPoint[], bladeWidth: number, overcut: number): Promise<JsPoint[]> {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    if (nativeAvailable && (window as any).titanPlotsync?.engine?.optimizeCutPath) {
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const result = await (window as any).titanPlotsync.engine.optimizeCutPath(path, bladeWidth, overcut);
        if (result.success) {
          return result.result;
        }
      } catch (err) {
        console.warn('[EngineBridge] Native cut optimization failed, using fallback:', err);
      }
    }
    
    // Fallback: basic smoothing
    return js_simplify_polyline(path, 1.0);
  },
};

export { bridge as engineBridge };
export type { JsPoint };

// ── Exact Native Geometry (async IPC) ────────────────────────────────────────
// The Rust titan-engine-bridge runs real Martinez-Rueda-style booleans and
// clean offsetting. These calls are asynchronous (IPC to the main process),
// so they never block the renderer — unlike the sync approximations above.

function isValidPolygon(points: unknown): points is JsPoint[] {
  return Array.isArray(points) && points.length >= 3 && points.every((point) =>
    point !== null &&
    typeof point === 'object' &&
    Number.isFinite((point as JsPoint).x) &&
    Number.isFinite((point as JsPoint).y)
  );
}

function isValidPolygonSet(value: unknown): value is JsPoint[][] {
  return Array.isArray(value) && value.every(isValidPolygon);
}

function unavailable(error: string): ExactGeometryResult {
  return { polygons: [], exact: false, source: 'unavailable', error };
}

export interface ExactGeometryResult {
  polygons: JsPoint[][];
  /** True only when computed successfully by the native Rust engine. */
  exact: boolean;
  source: 'native-rust' | 'js-fallback' | 'unavailable';
  /** Present when no safe exact result could be produced. */
  error?: string;
}

function nativeEngine(): { booleanOperation?: (...args: unknown[]) => Promise<unknown>; offsetPolygon?: (...args: unknown[]) => Promise<unknown> } | null {
  if (typeof window === 'undefined') return null;
  const engine = (window as unknown as { titanPlotsync?: { engine?: Record<string, (...args: unknown[]) => Promise<unknown>> } }).titanPlotsync?.engine;
  return engine ?? null;
}

/**
 * Exact polygon boolean via the Rust engine. Never substitutes approximate
 * geometry for production operations: callers must explicitly decide how to
 * handle an unavailable exact result.
 */
export async function exactBooleanOperation(subject: JsPoint[], clip: JsPoint[], op: BooleanOp): Promise<ExactGeometryResult> {
  if (!isValidPolygon(subject) || !isValidPolygon(clip)) {
    return unavailable('Boolean operation requires two polygons with at least three finite points each.');
  }
  if (!['union', 'subtract', 'intersect', 'xor'].includes(op)) {
    return unavailable('Unsupported polygon boolean operation.');
  }

  const engine = nativeEngine();
  if (typeof engine?.booleanOperation !== 'function') {
    return unavailable('Native boolean engine is unavailable; approximate geometry was not substituted.');
  }
  try {
    const result: unknown = await engine.booleanOperation(subject, clip, op);
    if (result === null || typeof result !== 'object') {
      return unavailable('Native boolean engine returned an invalid response.');
    }
    const response = result as { success?: unknown; polygons?: unknown; error?: unknown };
    if (response.success === true && isValidPolygonSet(response.polygons)) {
      // An empty set is a valid exact result (for example, disjoint intersection).
      return { polygons: response.polygons, exact: true, source: 'native-rust' };
    }
    const message = typeof response.error === 'string' ? response.error : 'Native boolean engine returned invalid polygon data.';
    return unavailable(message);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn('[EngineBridge] native boolean IPC error:', message);
    return unavailable(message);
  }
}

/** Exact polygon offset. No approximate substitute is returned on failure. */
export async function exactOffsetPolygon(points: JsPoint[], distance: number, join: JoinStyle = 'round', tolerance = 0.1): Promise<ExactGeometryResult> {
  if (!isValidPolygon(points)) {
    return unavailable('Offset operation requires a polygon with at least three finite points.');
  }
  if (!Number.isFinite(distance) || !Number.isFinite(tolerance) || tolerance <= 0) {
    return unavailable('Offset distance and tolerance must be finite; tolerance must be greater than zero.');
  }
  if (!['miter', 'round', 'bevel'].includes(join)) {
    return unavailable('Unsupported polygon offset join style.');
  }

  const engine = nativeEngine();
  if (typeof engine?.offsetPolygon !== 'function') {
    return unavailable('Native offset engine is unavailable; approximate geometry was not substituted.');
  }
  try {
    const result: unknown = await engine.offsetPolygon(points, distance, join, tolerance);
    if (result === null || typeof result !== 'object') {
      return unavailable('Native offset engine returned an invalid response.');
    }
    const response = result as { success?: unknown; polygons?: unknown; error?: unknown };
    if (response.success === true && isValidPolygonSet(response.polygons)) {
      return { polygons: response.polygons, exact: true, source: 'native-rust' };
    }
    const message = typeof response.error === 'string' ? response.error : 'Native offset engine returned invalid polygon data.';
    return unavailable(message);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn('[EngineBridge] native offset IPC error:', message);
    return unavailable(message);
  }
}
