/**
 * Raster contour extraction — ordered silhouette tracing for print-and-cut.
 *
 * Input is a raw RGBA pixel buffer (ImageData-compatible view); no DOM types
 * here so the module runs in Node for spooling/tests. Boundaries are traced
 * with directed edge chaining (every solid/empty pixel transition emits one
 * directed segment, then segments zip into closed loops), which yields
 * properly ORDERED rings — unlike naive boundary scans that produce
 * unordered point clouds. Ramer–Douglas–Peucker then thins collinear runs
 * while preserving corners.
 *
 * Points come back in GRID units (pixels, y-down); callers scale them into
 * world space against the source artwork placement.
 */

export interface AlphaGrid {
  /** Packed RGBA bytes (row-major, 4 bytes per pixel). */
  data: Uint8Array | Uint8ClampedArray;
  width: number;
  height: number;
}

export interface RasterContourOptions {
  /** Grid-value cutoff marking a pixel as inside the silhouette (default 16). */
  threshold?: number;
  /** Which channel drives the mask: 'alpha' (default) or 'luminance'. */
  channel?: 'alpha' | 'luminance';
  /** RDP tolerance in grid units (default 0.75 ≈ sub-pixel smoothing). */
  tolerancePx?: number;
  /** Emit interior hole loops in addition to outer silhouettes (default true). */
  includeHoles?: boolean;
}

export interface TracedContour {
  points: Array<{ x: number; y: number }>;
  /**
   * Shoelace area in px². Under this tracer's "interior on the left" winding
   * in y-down image space, outer silhouettes are NEGATIVE and holes positive.
   */
  signedAreaPx2: number;
  isHole: boolean;
}

/** Ramer–Douglas–Peucker polyline simplification. */
export function simplifyRDP<T extends { x: number; y: number }>(points: T[], epsilon: number): T[] {
  if (points.length <= 2 || epsilon <= 0) return points.slice();
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack: Array<[number, number]> = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [start, end] = stack.pop()!;
    if (end - start < 2) continue;
    const ax = points[start]!.x;
    const ay = points[start]!.y;
    const bx = points[end]!.x;
    const by = points[end]!.y;
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    let maxDist = -1;
    let maxIdx = -1;
    for (let i = start + 1; i < end; i++) {
      const p = points[i]!;
      let distSq: number;
      if (lenSq === 0) {
        distSq = (p.x - ax) ** 2 + (p.y - ay) ** 2;
      } else {
        let t = ((p.x - ax) * dx + (p.y - ay) * dy) / lenSq;
        if (t < 0) t = 0;
        else if (t > 1) t = 1;
        const projX = ax + t * dx;
        const projY = ay + t * dy;
        distSq = (p.x - projX) ** 2 + (p.y - projY) ** 2;
      }
      if (distSq > maxDist) {
        maxDist = distSq;
        maxIdx = i;
      }
    }
    if (maxDist > epsilon * epsilon && maxIdx > 0) {
      keep[maxIdx] = 1;
      stack.push([start, maxIdx], [maxIdx, end]);
    }
  }
  const result: T[] = [];
  for (let i = 0; i < points.length; i++) {
    if (keep[i]) result.push(points[i]!);
  }
  return result;
}

function pixelValue(grid: AlphaGrid, x: number, y: number, channel: 'alpha' | 'luminance'): number {
  const idx = (y * grid.width + x) * 4;
  const r = grid.data[idx]!;
  const g = grid.data[idx + 1]!;
  const b = grid.data[idx + 2]!;
  const a = grid.data[idx + 3]!;
  if (channel === 'alpha') return a;
  // Fully transparent pixels never read as bright content.
  return a === 0 ? 0 : Math.round(0.299 * r + 0.587 * g + 0.114 * b);
}

/**
 * Trace every solid/empty boundary of the grid into ordered closed loops.
 * Outer loops wind one way, holes the other; `isHole` reflects that split.
 */
export function extractRasterContours(grid: AlphaGrid, options: RasterContourOptions = {}): TracedContour[] {
  const threshold = options.threshold ?? 16;
  const channel = options.channel ?? 'alpha';
  const tolerance = options.tolerancePx ?? 0.75;
  const includeHoles = options.includeHoles ?? true;

  const { width, height } = grid;
  if (width < 1 || height < 1 || grid.data.length < width * height * 4) return [];

  // Binary occupancy map.
  const solid = new Uint8Array(width * height);
  let anySolid = false;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (pixelValue(grid, x, y, channel) >= threshold) {
        solid[y * width + x] = 1;
        anySolid = true;
      }
    }
  }
  if (!anySolid) return [];

  const at = (x: number, y: number): boolean =>
    x >= 0 && y >= 0 && x < width && y < height && solid[y * width + x] === 1;

  // Directed boundary edges: interior always on the LEFT of travel direction.
  // Keyed by integer start vertex so chaining is O(1).
  const key = (x: number, y: number) => y * (width + 1) + x;
  const edgesByStart = new Map<number, Array<{ ex: number; ey: number }>>();

  const addEdge = (sx: number, sy: number, ex: number, ey: number) => {
    const k = key(sx, sy);
    const list = edgesByStart.get(k);
    if (list) list.push({ ex, ey });
    else edgesByStart.set(k, [{ ex, ey }]);
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!at(x, y)) continue;
      if (!at(x, y - 1)) addEdge(x + 1, y, x, y);         // top face → travel left
      if (!at(x + 1, y)) addEdge(x + 1, y + 1, x + 1, y); // right face → travel up
      if (!at(x, y + 1)) addEdge(x, y + 1, x + 1, y + 1); // bottom face → travel right
      if (!at(x - 1, y)) addEdge(x, y, x, y + 1);         // left face → travel down
    }
  }

  const consumed = new Set<string>();
  const loops: Array<Array<{ x: number; y: number }>> = [];
  const edgeId = (sx: number, sy: number, ex: number, ey: number) => `${sx},${sy}>${ex},${ey}`;

  for (const [startKey, starts] of edgesByStart) {
    for (const first of starts) {
      const sx = startKey % (width + 1);
      const sy = Math.floor(startKey / (width + 1));
      if (consumed.has(edgeId(sx, sy, first.ex, first.ey))) continue;

      const loop: Array<{ x: number; y: number }> = [];
      let cx = sx;
      let cy = sy;
      let ce = first;
      // Safety bound: a loop can never exceed the total edge budget.
      const budget = edgesByStart.size * 4 + 16;
      for (let step = 0; step < budget; step++) {
        loop.push({ x: cx, y: cy });
        consumed.add(edgeId(cx, cy, ce.ex, ce.ey));
        cx = ce.ex;
        cy = ce.ey;
        if (cx === sx && cy === sy) break;
        const candidates = edgesByStart.get(key(cx, cy));
        if (!candidates || candidates.length === 0) break;
        let next = null as null | { ex: number; ey: number };
        for (const cand of candidates) {
          if (!consumed.has(edgeId(cx, cy, cand.ex, cand.ey))) {
            next = cand;
            break;
          }
        }
        if (!next) break;
        ce = next;
      }
      if (loop.length >= 4) loops.push(loop);
    }
  }

  const results: TracedContour[] = [];
  for (const loop of loops) {
    const simplifiedClosed = simplifyRDP([...loop, loop[0]!], tolerance).slice(0, -1);
    if (simplifiedClosed.length < 3) continue;
    let area = 0;
    for (let i = 0; i < simplifiedClosed.length; i++) {
      const p = simplifiedClosed[i]!;
      const q = simplifiedClosed[(i + 1) % simplifiedClosed.length]!;
      area += p.x * q.y - q.x * p.y;
    }
    area /= 2;
    const isHole = area > 0;
    if (isHole && !includeHoles) continue;
    results.push({ points: simplifiedClosed, signedAreaPx2: area, isHole });
  }

  // Deterministic order: largest outer silhouette first.
  results.sort((a, b) => Math.abs(b.signedAreaPx2) - Math.abs(a.signedAreaPx2));
  return results;
}
