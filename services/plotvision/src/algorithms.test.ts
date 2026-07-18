// Copyright (c) 2025. Cognizyn — Titan Production Suite. MIT License.

interface Point { x: number; y: number }

function otsuThreshold(pixels: Uint8Array): number {
  const hist = new Uint32Array(256);
  for (let i = 0; i < pixels.length; i++) hist[pixels[i]!] = hist[pixels[i]!]! + 1;
  const total = pixels.length;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i]!;
  let sumB = 0;
  let wB = 0;
  let wF = 0;
  let maxVar = 0;
  let threshold = 0;
  for (let i = 0; i < 256; i++) {
    wB += hist[i]!;
    if (wB === 0) continue;
    wF = total - wB;
    if (wF === 0) break;
    sumB += i * hist[i]!;
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const varBetween = wB * wF * (mB - mF) * (mB - mF);
    if (varBetween > maxVar) { maxVar = varBetween; threshold = i; }
  }
  return threshold;
}

function perpendicularDist(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.sqrt(dx * dx + dy * dy);
  if (len === 0) return Math.sqrt((p.x - a.x) ** 2 + (p.y - a.y) ** 2);
  return Math.abs(dy * p.x - dx * p.y + b.x * a.y - b.y * a.x) / len;
}

function rdpSimplify(points: Point[], epsilon: number): Point[] {
  if (points.length <= 2) return points;
  let dmax = 0;
  let idx = 0;
  const first = points[0]!;
  const last = points[points.length - 1]!;
  for (let i = 1; i < points.length - 1; i++) {
    const d = perpendicularDist(points[i]!, first, last);
    if (d > dmax) { dmax = d; idx = i; }
  }
  if (dmax > epsilon) {
    const left = rdpSimplify(points.slice(0, idx + 1), epsilon);
    const right = rdpSimplify(points.slice(idx), epsilon);
    return [...left.slice(0, -1), ...right];
  }
  return [first, last];
}

function contourArea(points: Point[]): number {
  if (points.length < 3) return 0;
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const j = (i + 1) % points.length;
    area += points[i]!.x * points[j]!.y;
    area -= points[j]!.x * points[i]!.y;
  }
  return Math.abs(area) / 2;
}

function contourPerimeter(points: Point[]): number {
  let perim = 0;
  for (let i = 0; i < points.length; i++) {
    const j = (i + 1) % points.length;
    const dx = points[j]!.x - points[i]!.x;
    const dy = points[j]!.y - points[i]!.y;
    perim += Math.sqrt(dx * dx + dy * dy);
  }
  return perim;
}

describe('plotvision algorithms', () => {
  describe('otsuThreshold', () => {
    it('returns 0 for all-black image', () => {
      const pixels = new Uint8Array(100).fill(0);
      expect(otsuThreshold(pixels)).toBe(0);
    });

    it('returns 0 for all-white image (no bimodal split possible)', () => {
      const pixels = new Uint8Array(100).fill(255);
      expect(otsuThreshold(pixels)).toBe(0);
    });

    it('returns a threshold between 0 and 255 for mixed image', () => {
      const pixels = new Uint8Array(200);
      pixels.fill(30, 0, 100);
      pixels.fill(200, 100, 200);
      const t = otsuThreshold(pixels);
      expect(t).toBeGreaterThanOrEqual(0);
      expect(t).toBeLessThanOrEqual(255);
    });

    it('finds a reasonable threshold for bimodal distribution', () => {
      const pixels = new Uint8Array(400);
      pixels.fill(50, 0, 200);
      pixels.fill(200, 200, 400);
      const t = otsuThreshold(pixels);
      expect(t).toBeGreaterThan(30);
      expect(t).toBeLessThan(220);
    });
  });

  describe('rdpSimplify', () => {
    it('returns original for 2 or fewer points', () => {
      const pts: Point[] = [{ x: 0, y: 0 }, { x: 1, y: 1 }];
      expect(rdpSimplify(pts, 1.0)).toEqual(pts);
    });

    it('simplifies a straight line to 2 points', () => {
      const pts: Point[] = [
        { x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 0 }, { x: 4, y: 0 },
      ];
      const result = rdpSimplify(pts, 0.5);
      expect(result.length).toBe(2);
    });

    it('preserves significant corners', () => {
      const pts: Point[] = [
        { x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 5 }, { x: 0, y: 5 },
      ];
      const result = rdpSimplify(pts, 0.1);
      expect(result.length).toBeGreaterThan(2);
    });
  });

  describe('contourArea', () => {
    it('returns 0 for fewer than 3 points', () => {
      expect(contourArea([{ x: 0, y: 0 }, { x: 1, y: 1 }])).toBe(0);
    });

    it('computes area of a unit square', () => {
      const square: Point[] = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
      expect(contourArea(square)).toBe(1);
    });

    it('computes area of a triangle', () => {
      const tri: Point[] = [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 0, y: 3 }];
      expect(contourArea(tri)).toBe(6);
    });
  });

  describe('contourPerimeter', () => {
    it('returns 0 for empty array', () => {
      expect(contourPerimeter([])).toBe(0);
    });

    it('computes perimeter of a unit square', () => {
      const square: Point[] = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
      expect(contourPerimeter(square)).toBeCloseTo(4);
    });

    it('computes perimeter of a triangle', () => {
      const tri: Point[] = [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 0, y: 4 }];
      expect(contourPerimeter(tri)).toBeCloseTo(12);
    });
  });
});
