import { flattenCurveAnchors, ringsToPolygons, unionRings, weldScriptGlyphCurves } from './script-weld.js';
import type { VectorPdfCurve } from '../export/vector-pdf.js';

function squareRing(x: number, y: number, size: number): Array<[number, number]> {
  return [[x, y], [x + size, y], [x + size, y + size], [x, y + size]];
}

/** Closed square outline as a VectorPdfCurve (no handles). */
function squareCurve(x: number, y: number, size: number, fillColor = '#000000'): VectorPdfCurve {
  return {
    anchors: squareRing(x, y, size).map(([px, py]) => ({ x: px, y: py })),
    closed: true,
    fillColor,
  };
}

describe('ringsToPolygons', () => {
  it('assigns a contained ring as a hole of its smallest containing outer', () => {
    const polys = ringsToPolygons([squareRing(0, 0, 10), squareRing(2, 2, 6)]);
    expect(polys.length).toBe(1);
    expect(polys[0]!.length).toBe(2);
  });

  it('keeps disjoint rings as separate single-ring polygons', () => {
    const polys = ringsToPolygons([squareRing(0, 0, 10), squareRing(50, 50, 5)]);
    expect(polys.length).toBe(2);
    expect(polys[0]!.length).toBe(1);
    expect(polys[1]!.length).toBe(1);
  });

  it('prefers the smallest container for nested counters', () => {
    const polys = ringsToPolygons([
      squareRing(0, 0, 30),
      squareRing(2, 2, 26),
      squareRing(4, 4, 20), // inside the middle ring → hole of that one
    ]);
    expect(polys.length).toBe(1);
    expect(polys[0]!.length).toBe(3);
  });
});

describe('unionRings', () => {
  it('keeps two disjoint polygons separate', () => {
    const result = unionRings([[squareRing(0, 0, 10)], [squareRing(20, 20, 10)]]);
    expect(result.length).toBe(2);
  });

  it('merges two overlapping squares into one polygon with one ring', () => {
    const result = unionRings([[squareRing(0, 0, 10)], [squareRing(5, 0, 10)]]);
    expect(result.length).toBe(1);
    expect(result[0]!.length).toBe(1);
    expect(result[0]![0]!.length).toBeLessThanOrEqual(6);
  });

  it('preserves holes and winds them opposite to their outer', () => {
    // A glyph 'O' outline: outer ring + counter ring arrive as one polygon.
    const result = unionRings([[squareRing(0, 0, 10), squareRing(2, 2, 6)]]);
    expect(result.length).toBe(1);
    expect(result[0]!.length).toBe(2);
    expect(Math.sign(signedAreaOf(result[0]![0]!))).not.toBe(Math.sign(signedAreaOf(result[0]![1]!)));
  });

  it('drops degenerate zero-area rings', () => {
    const result = unionRings([[[[0, 0], [10, 0], [0, 0]]]]);
    expect(result.length).toBe(0);
  });
});

function signedAreaOf(ring: Array<[number, number]>): number {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i]!;
    const [x2, y2] = ring[(i + 1) % ring.length]!;
    area += x1 * y2 - x2 * y1;
  }
  return area / 2;
}

describe('flattenCurveAnchors', () => {
  it('returns straight polyline points for handle-less anchors', () => {
    const curve = squareCurve(0, 0, 10);
    const pts = flattenCurveAnchors(curve.anchors, true, 0.05);
    expect(pts.length).toBeGreaterThanOrEqual(4);
    expect(pts[0]).toEqual({ x: 0, y: 0 });
  });

  it('respects the flatness budget on cubic handles', () => {
    const anchors = [
      { x: 0, y: 0 },
      { x: 10, y: 0, handleIn: { x: 4, y: 3 }, handleOut: { x: 6, y: -3 } },
      { x: 20, y: 0 },
    ];
    const coarse = flattenCurveAnchors(anchors, true, 0.5);
    const fine = flattenCurveAnchors(anchors, true, 0.01);
    expect(fine.length).toBeGreaterThan(coarse.length);
  });
});

describe('weldScriptGlyphCurves', () => {
  it('unions overlapping filled glyphs and reports merge stats', () => {
    const result = weldScriptGlyphCurves([squareCurve(0, 0, 10), squareCurve(5, 0, 10)]);
    expect(result.stats.inputContours).toBe(2);
    expect(result.curves.length).toBe(1);
    expect(result.curves[0]!.closed).toBe(true);
    expect(result.stats.merged).toBe(true);
  });

  it('leaves disjoint filled glyphs geometrically separate but reports no merge', () => {
    const result = weldScriptGlyphCurves([squareCurve(0, 0, 10), squareCurve(50, 50, 10)]);
    expect(result.curves.length).toBe(2);
    expect(result.stats.merged).toBe(false);
  });

  it('passes open stroke contours through untouched', () => {
    const openStroke: VectorPdfCurve = {
      anchors: [{ x: 0, y: 0 }, { x: 10, y: 0 }],
      closed: false,
      fillColor: 'transparent',
      strokeColor: '#000000',
      strokeWidthMm: 0.25,
    };
    const result = weldScriptGlyphCurves([openStroke]);
    expect(result.curves.length).toBe(1);
    expect(result.curves[0]).toBe(openStroke);
    expect(result.stats.weldedContours).toBe(0);
  });

  it('carries the first contributing fill colour into welded output', () => {
    const result = weldScriptGlyphCurves([squareCurve(0, 0, 10, '#ff0000'), squareCurve(5, 0, 10, '#0000ff')]);
    expect(result.curves[0]!.fillColor).toBe('#ff0000');
  });

  it('preserves glyph counters when welding overlapping letters', () => {
    // Two touching glyphs, the first carrying a counter (like an 'o').
    const result = weldScriptGlyphCurves([
      squareCurve(0, 0, 10),
      squareCurve(2, 2, 6),   // counter of the first glyph
      squareCurve(9, 0, 10),  // overlapping neighbour
    ]);
    const filled = result.curves.filter((c) => c.fillColor !== undefined);
    expect(result.stats.merged).toBe(true);
    // Merged outer + the surviving counter = two cut loops.
    expect(filled.length).toBe(2);
    expect(result.curves[0]!.anchors.length).toBeGreaterThanOrEqual(4);
    // The counter survives as its own closed ring in the output set.
    const ringCounts = result.curves.length;
    expect(ringCounts).toBeGreaterThanOrEqual(2);
  });
});
