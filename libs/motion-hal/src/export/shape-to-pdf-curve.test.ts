import {
  convertEllipseToVectorPdfCurve,
  convertRectToVectorPdfCurve,
  convertCanvasShapeToVectorPdfItem,
} from './shape-to-pdf-curve.js';
import { buildVectorPdfContent } from './vector-pdf.js';
import type { VectorPdfCurve } from './vector-pdf.js';

describe('shape walker & primitive vector-PDF converter', () => {
  it('converts an ellipse into a 4-anchor Bézier circle with exact κ handles', () => {
    // 100px × 100px circle → 25mm radius in mm space.
    const curve = convertEllipseToVectorPdfCurve({
      id: '1', type: 'ellipse', x: 0, y: 0, width: 100, height: 100,
    });

    expect(curve.closed).toBe(true);
    expect(curve.anchors).toHaveLength(4);

    const top = curve.anchors[0]!;
    const r = 50 / (96 / 25.4);
    expect(top.x).toBeCloseTo(r, 6);          // centre lands at (r, r)
    expect(top.y).toBeCloseTo(r - r, 6);
    // κ handle offset must match the exact quarter-circle constant.
    expect(top.handleOut!.x - top.x).toBeCloseTo(r * 0.5522847498307936, 6);
    expect(top.handleIn!.x).toBeLessThan(top.x);
  });

  it('keeps sharp rectangles handle-free and closed', () => {
    const curve = convertRectToVectorPdfCurve({
      id: '2', type: 'rect', x: 0, y: 0, width: 200, height: 100,
    });
    expect(curve.anchors).toHaveLength(4);
    expect(curve.closed).toBe(true);
    for (const anchor of curve.anchors) {
      expect(anchor.handleIn ?? null).toBeNull();
      expect(anchor.handleOut ?? null).toBeNull();
    }
  });

  it('builds rounded rectangles as 8-anchor corner-arc curves', () => {
    const curve = convertRectToVectorPdfCurve({
      id: '3', type: 'rect', x: 0, y: 0, width: 200, height: 100, rx: 20, ry: 20,
    });
    expect(curve.closed).toBe(true);
    expect(curve.anchors).toHaveLength(8);

    // Corner arcs resolve through wrap-around handles: every edge anchor on a
    // rounded corner must carry exactly one handle.
    const withHandles = curve.anchors.filter((a) => a.handleIn || a.handleOut);
    expect(withHandles.length).toBeGreaterThanOrEqual(8);

    // Emitting through the engine yields only c spans (no polyline l ops).
    const content = buildVectorPdfContent([curve], 300, 200);
    expect(content.match(/ c\n/g)?.length).toBe(8);
    expect(content).not.toContain(' l\n');
  });

  it('preserves raw path control handles without inventing closure', () => {
    const item = convertCanvasShapeToVectorPdfItem({
      id: '4',
      type: 'path',
      pathSegments: [
        { x: 0, y: 0, handleOut: { x: 10, y: 5 } },
        { x: 50, y: 50, handleIn: { x: 40, y: 45 } },
      ],
      closed: false,
    }) as VectorPdfCurve;

    expect(item.closed).toBe(false);
    expect(item.anchors[0]!.handleOut).toBeDefined();
    expect(item.anchors[1]!.handleIn).toBeDefined();

    const content = buildVectorPdfContent([item], 100, 100);
    expect(content.match(/ c\n/g)?.length).toBe(1); // open: no wrap span
    expect(content).not.toContain('h\n');
  });

  it('treats missing pathSegments as an empty (non-rendering) item', () => {
    const item = convertCanvasShapeToVectorPdfItem({ id: '5' }) as VectorPdfCurve;
    expect(item.anchors).toHaveLength(0);
    expect(buildVectorPdfContent([item], 100, 100)).toBe('');
  });
});
