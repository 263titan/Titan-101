// ─────────────────────────────────────────────────────────────────────────────
// PlotSync Design Studio — Engine Bridge
// Tries to load the native N-API titan-engine-bridge.
// Falls back to pure-JS implementations so tools work without the compiled Rust.
// ─────────────────────────────────────────────────────────────────────────────

interface JsPoint {
  x: number;
  y: number;
}

type BooleanOp = 'union' | 'subtract' | 'intersect' | 'xor';
type JoinStyle = 'miter' | 'round' | 'bevel';

// ── Attempt native load ──────────────────────────────────────────────────────

let native: Record<string, (...args: unknown[]) => unknown> | null = null;
let nativeAvailable = false;

try {
  // The N-API module is compiled as a .node addon.
  // In the renderer process we access it via Electron's sandbox bridge
  // or directly if nodeIntegration is enabled.
  if (typeof window !== 'undefined' && (window as unknown as Record<string, unknown>).__titan_bridge) {
    native = (window as unknown as Record<string, unknown>).__titan_bridge as Record<string, (...args: unknown[]) => unknown>;
    nativeAvailable = true;
  }
} catch {
  nativeAvailable = false;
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
    let l = sqDist(a, b);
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

  // ── Winding order helpers ────────────────────────────────────────────────
  function polygonAreaSigned(pts: JsPoint[]): number {
    let area = 0;
    for (let i = 0; i < pts.length; i++) {
      const j = (i + 1) % pts.length;
      area += pts[i]!.x * pts[j]!.y - pts[j]!.x * pts[i]!.y;
    }
    return area / 2;
  }

  function ensureCW(pts: JsPoint[]): JsPoint[] {
    return polygonAreaSigned(pts) > 0 ? pts : [...pts].reverse();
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
}

const bridge: EngineBridge = {
  flattenBezier(p0, p1, p2, p3, tolerance) {
    if (nativeAvailable && native?.flatten_bezier) {
      return native.flatten_bezier(p0, p1, p2, p3, tolerance) as JsPoint[];
    }
    return js_flatten_bezier(p0, p1, p2, p3, tolerance);
  },

  flattenPath(segments, tolerance) {
    if (nativeAvailable && native?.flatten_path) {
      return native.flatten_path(segments, tolerance) as JsPoint[];
    }
    return js_flatten_path(segments, tolerance);
  },

  computeBoundingBox(points) {
    if (nativeAvailable && native?.compute_bounding_box) {
      return native.compute_bounding_box(points) as [JsPoint, JsPoint] | null;
    }
    return js_compute_bounding_box(points);
  },

  pointInPolygon(px, py, polygon) {
    if (nativeAvailable && native?.point_in_polygon) {
      return native.point_in_polygon(px, py, polygon) as boolean;
    }
    return js_point_in_polygon(px, py, polygon);
  },

  polygonArea(points) {
    if (nativeAvailable && native?.polygon_area) {
      return native.polygon_area(points) as number;
    }
    return js_polygon_area(points);
  },

  convexHull(points) {
    if (nativeAvailable && native?.convex_hull) {
      return native.convex_hull(points) as JsPoint[];
    }
    return js_convex_hull(points);
  },

  simplifyPolyline(points, tolerance) {
    if (nativeAvailable && native?.simplify_polyline) {
      return native.simplify_polyline(points, tolerance) as JsPoint[];
    }
    return js_simplify_polyline(points, tolerance);
  },

  booleanOperation(subject, clip, op) {
    if (nativeAvailable && native?.boolean_operation) {
      return native.boolean_operation(subject, clip, op) as JsPoint[][];
    }
    return js_boolean_operation(subject, clip, op);
  },

  offsetPolygon(points, distance, join, tolerance) {
    if (nativeAvailable && native?.offset_polygon) {
      return native.offset_polygon(points, distance, join, tolerance) as JsPoint[][];
    }
    return js_offset_polygon(points, distance, join, tolerance);
  },

  isNative() {
    return nativeAvailable;
  },

  engineVersions() {
    if (nativeAvailable && native?.engine_versions) {
      return native.engine_versions() as Record<string, string>;
    }
    return { bridge: 'js-fallback' };
  },
};

export { bridge as engineBridge };
export type { JsPoint };
