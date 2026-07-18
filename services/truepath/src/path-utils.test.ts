// Copyright (c) 2025. Cognizyn — Titan Production Suite. MIT License.

interface Point { x: number; y: number }
interface PathInput { points: Point[]; closed: boolean; layer?: string; bladeOffset?: number; overcut?: number }
interface Bounds { minX: number; minY: number; maxX: number; maxY: number }

function pathLength(points: Point[]): number {
  let len = 0;
  for (let i = 1; i < points.length; i++) {
    const dx = points[i]!.x - points[i - 1]!.x;
    const dy = points[i]!.y - points[i - 1]!.y;
    len += Math.sqrt(dx * dx + dy * dy);
  }
  if (points.length > 1) {
    const dx = points[0]!.x - points[points.length - 1]!.x;
    const dy = points[0]!.y - points[points.length - 1]!.y;
    len += Math.sqrt(dx * dx + dy * dy);
  }
  return len;
}

function nearestNeighborOrder(paths: PathInput[]): number[] {
  const n = paths.length;
  if (n <= 1) return [0];
  const centroids: Point[] = paths.map(p => ({
    x: p.points.reduce((s, pt) => s + pt.x, 0) / p.points.length,
    y: p.points.reduce((s, pt) => s + pt.y, 0) / p.points.length,
  }));
  const visited = new Set<number>();
  const order: number[] = [];
  let current = 0;
  visited.add(0);
  order.push(0);
  while (order.length < n) {
    let best = -1;
    let bestDist = Infinity;
    const { x: cx, y: cy } = centroids[current]!;
    for (let i = 0; i < n; i++) {
      if (visited.has(i)) continue;
      const dx = centroids[i]!.x - cx;
      const dy = centroids[i]!.y - cy;
      const d = dx * dx + dy * dy;
      if (d < bestDist) { bestDist = d; best = i; }
    }
    if (best === -1) break;
    visited.add(best);
    order.push(best);
    current = best;
  }
  return order;
}

function formatHPGL2(paths: PathInput[], order: number[]): string {
  const lines: string[] = [];
  lines.push('IN;SP1;');
  let prevX = 0;
  let prevY = 0;
  for (const idx of order) {
    const path = paths[idx]!;
    if (path.points.length === 0) continue;
    const x0 = Math.round(path.points[0]!.x * 40);
    const y0 = Math.round(path.points[0]!.y * 40);
    lines.push(`PU${prevX},${prevY};PD${x0},${y0};`);
    for (let i = 1; i < path.points.length; i++) {
      const x = Math.round(path.points[i]!.x * 40);
      const y = Math.round(path.points[i]!.y * 40);
      lines.push(`PD${x},${y};`);
    }
    if (path.closed && path.points.length > 2) {
      lines.push(`PD${x0},${y0};`);
    }
    prevX = x0;
    prevY = y0;
  }
  lines.push('SP0;IN;');
  return lines.join('\n');
}

function formatGPGL(paths: PathInput[], order: number[]): string {
  const lines: string[] = [];
  for (const idx of order) {
    const path = paths[idx]!;
    if (path.points.length === 0) continue;
    if (path.closed) lines.push('SP1;');
    else lines.push('SP2;');
    for (const pt of path.points) {
      lines.push(`PU${Math.round(pt.x * 1000)},${Math.round(pt.y * 1000)};`);
    }
    lines.push('PD;');
  }
  lines.push('SP0;');
  return lines.join('\n');
}

function computeBounds(paths: PathInput[]): Bounds {
  let minX = Infinity; let minY = Infinity;
  let maxX = -Infinity; let maxY = -Infinity;
  for (const path of paths) {
    for (const pt of path.points) {
      if (pt.x < minX) minX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y > maxY) maxY = pt.y;
    }
  }
  return { minX, minY, maxX, maxY };
}

describe('truepath path-utils', () => {
  describe('pathLength', () => {
    it('returns 0 for empty array', () => {
      expect(pathLength([])).toBe(0);
    });

    it('returns 0 for single point', () => {
      expect(pathLength([{ x: 0, y: 0 }])).toBe(0);
    });

    it('computes distance for two points (includes closing segment)', () => {
      expect(pathLength([{ x: 0, y: 0 }, { x: 3, y: 4 }])).toBeCloseTo(10);
    });

    it('computes closed path length', () => {
      const pts: Point[] = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
      expect(pathLength(pts)).toBeCloseTo(4);
    });

    it('computes open path length (no return)', () => {
      const pts: Point[] = [{ x: 0, y: 0 }, { x: 1, y: 0 }];
      const len = pathLength(pts);
      expect(len).toBeCloseTo(2);
    });
  });

  describe('nearestNeighborOrder', () => {
    it('returns [0] for single path', () => {
      const paths: PathInput[] = [{ points: [{ x: 0, y: 0 }], closed: false }];
      expect(nearestNeighborOrder(paths)).toEqual([0]);
    });

    it('returns all indices', () => {
      const paths: PathInput[] = [
        { points: [{ x: 0, y: 0 }], closed: false },
        { points: [{ x: 10, y: 0 }], closed: false },
        { points: [{ x: 5, y: 5 }], closed: false },
      ];
      const order = nearestNeighborOrder(paths);
      expect(order).toHaveLength(3);
      expect(new Set(order).size).toBe(3);
    });

    it('visits closest neighbor first', () => {
      const paths: PathInput[] = [
        { points: [{ x: 0, y: 0 }], closed: false },
        { points: [{ x: 100, y: 0 }], closed: false },
        { points: [{ x: 1, y: 0 }], closed: false },
      ];
      const order = nearestNeighborOrder(paths);
      expect(order[1]).toBe(2);
    });
  });

  describe('formatHPGL2', () => {
    it('starts with IN;SP1;', () => {
      const paths: PathInput[] = [{ points: [{ x: 0, y: 0 }], closed: false }];
      const output = formatHPGL2(paths, [0]);
      expect(output).toMatch(/^IN;SP1;/);
    });

    it('ends with SP0;IN;', () => {
      const paths: PathInput[] = [{ points: [{ x: 0, y: 0 }], closed: false }];
      const output = formatHPGL2(paths, [0]);
      expect(output).toMatch(/SP0;IN;$/);
    });

    it('contains PD commands', () => {
      const paths: PathInput[] = [{ points: [{ x: 10, y: 20 }, { x: 30, y: 40 }], closed: false }];
      const output = formatHPGL2(paths, [0]);
      expect(output).toContain('PD');
    });
  });

  describe('formatGPGL', () => {
    it('ends with SP0;', () => {
      const paths: PathInput[] = [{ points: [{ x: 0, y: 0 }], closed: false }];
      const output = formatGPGL(paths, [0]);
      expect(output).toMatch(/SP0;$/);
    });

    it('uses SP1 for closed paths', () => {
      const paths: PathInput[] = [{ points: [{ x: 0, y: 0 }, { x: 1, y: 1 }], closed: true }];
      const output = formatGPGL(paths, [0]);
      expect(output).toContain('SP1;');
    });

    it('uses SP2 for open paths', () => {
      const paths: PathInput[] = [{ points: [{ x: 0, y: 0 }, { x: 1, y: 1 }], closed: false }];
      const output = formatGPGL(paths, [0]);
      expect(output).toContain('SP2;');
    });
  });

  describe('computeBounds', () => {
    it('returns correct bounds for single path', () => {
      const paths: PathInput[] = [{ points: [{ x: 1, y: 2 }, { x: 5, y: 8 }], closed: false }];
      const bounds = computeBounds(paths);
      expect(bounds).toEqual({ minX: 1, minY: 2, maxX: 5, maxY: 8 });
    });

    it('returns correct bounds for multiple paths', () => {
      const paths: PathInput[] = [
        { points: [{ x: 0, y: 0 }, { x: 5, y: 5 }], closed: false },
        { points: [{ x: -2, y: 10 }, { x: 8, y: -3 }], closed: false },
      ];
      const bounds = computeBounds(paths);
      expect(bounds.minX).toBe(-2);
      expect(bounds.minY).toBe(-3);
      expect(bounds.maxX).toBe(8);
      expect(bounds.maxY).toBe(10);
    });
  });
});
