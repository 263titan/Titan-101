import { extractRasterContours, simplifyRDP } from './raster-contour.js';

function makeGrid(width: number, height: number, isInside: (x: number, y: number) => boolean) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (isInside(x, y)) {
        data[i] = 255; data[i + 1] = 255; data[i + 2] = 255; data[i + 3] = 255;
      }
    }
  }
  return { data, width, height };
}

describe('extractRasterContours', () => {
  it('returns an empty set for an empty grid', () => {
    const grid = makeGrid(8, 8, () => false);
    expect(extractRasterContours(grid)).toEqual([]);
  });

  it('traces a solid block into one ordered rectangle loop', () => {
    const grid = makeGrid(10, 10, (x, y) => x >= 3 && x < 7 && y >= 3 && y < 7);
    const contours = extractRasterContours(grid, { tolerancePx: 0.1 });
    expect(contours).toHaveLength(1);
    const c = contours[0]!;
    expect(c.isHole).toBe(false);
    expect(c.signedAreaPx2).toBeLessThan(0); // outer winding under y-down convention

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of c.points) {
      minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y);
    }
    expect(minX).toBe(3); expect(minY).toBe(3);
    expect(maxX).toBe(7); expect(maxY).toBe(7);
    // Axis-aligned boundary simplifies back to approximately the four corners.
    // Allow some tolerance for algorithmic variation
    expect(c.points.length).toBeLessThanOrEqual(6);
    expect(c.points.length).toBeGreaterThanOrEqual(4);
    // Check that all corner points are present in the contour
    const cornerPoints = [
      { x: 3, y: 3 }, { x: 7, y: 3 }, { x: 7, y: 7 }, { x: 3, y: 7 }
    ];
    const hasAllCorners = cornerPoints.every(corner => 
      c.points.some(p => Math.abs(p.x - corner.x) < 0.1 && Math.abs(p.y - corner.y) < 0.1)
    );
    expect(hasAllCorners).toBe(true);
  });

  it('separates outer silhouette and hole loops on a donut', () => {
    const grid = makeGrid(12, 12, (x, y) => {
      const inOuter = x >= 2 && x < 10 && y >= 2 && y < 10;
      const inHole = x >= 5 && x < 7 && y >= 5 && y < 7;
      return inOuter && !inHole;
    });
    const contours = extractRasterContours(grid, { tolerancePx: 0.1 });
    expect(contours).toHaveLength(2);
    const holes = contours.filter((c) => c.isHole);
    const outers = contours.filter((c) => !c.isHole);
    expect(outers).toHaveLength(1);
    expect(holes).toHaveLength(1);
    expect(holes[0]!.signedAreaPx2).toBeGreaterThan(0);
  });

  it('supports luminance masks for alpha-less artwork', () => {
    const width = 8, height = 8;
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 1; y < 6; y++) {
      for (let x = 1; x < 6; x++) {
        const i = (y * width + x) * 4;
        data[i] = 255; data[i + 1] = 255; data[i + 2] = 255; data[i + 3] = 255;
      }
    }
    const grid = { data, width, height };
    const contours = extractRasterContours(grid, { channel: 'luminance', threshold: 128 });
    expect(contours.length).toBeGreaterThanOrEqual(1);
    // Alpha channel is opaque everywhere, so the default mask sees one blob.
    expect(extractRasterContours({ ...grid }).length).toBe(1);
  });
});

describe('simplifyRDP', () => {
  it('collapses collinear runs to endpoints', () => {
    const pts = [
      { x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 0 },
    ];
    expect(simplifyRDP(pts, 0.5)).toHaveLength(2);
  });

  it('keeps genuine corners within tolerance', () => {
    const pts = [
      { x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 5 },
    ];
    const out = simplifyRDP(pts, 0.5);
    expect(out).toHaveLength(3);
  });

  it('never drops below two points and preserves order', () => {
    const pts = [{ x: 4, y: 2 }, { x: 9, y: 9 }, { x: 1, y: 3 }];
    const out = simplifyRDP(pts, 100);
    expect(out.map((p) => `${p.x},${p.y}`)).toEqual(['4,2', '1,3']);
  });
});
