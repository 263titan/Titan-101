import {
  layoutLine,
  alignShiftMm,
  quadToCubicControls,
  glyphCommandsToCurves,
} from './text-to-vector.js';
import type { VectorPdfCurve } from '../export/vector-pdf.js';
import type * as opentype from 'opentype.js';

/** Minimal glyph/font doubles — no font binaries needed for layout math. */
function fakeGlyph(advanceWidth: number): opentype.Glyph {
  return { advanceWidth } as opentype.Glyph;
}
function fakeFont(kern = 0): Pick<opentype.Font, 'getKerningValue'> {
  return { getKerningValue: () => kern };
}

const SCALE = 1; // pt per font unit in fixtures

describe('layoutLine', () => {
  it('advances glyphs by scaled widths plus kerning', () => {
    const laid = layoutLine(
      fakeFont(40),
      [
        { glyph: fakeGlyph(500), scalePtPerUnit: SCALE },
        { glyph: fakeGlyph(300), scalePtPerUnit: SCALE },
      ],
      0,
    );
    // First at 0; second at 500 + kern 40.
    expect(laid.glyphs[0]!.xOffsetPt).toBe(0);
    expect(laid.glyphs[1]!.xOffsetPt).toBe(540);
    expect(laid.widthPt).toBe(840); // 540 + 300 (no trailing letter-spacing)
  });

  it('adds letter-spacing between but not after the final glyph', () => {
    const laid = layoutLine(
      fakeFont(0),
      [
        { glyph: fakeGlyph(100), scalePtPerUnit: SCALE },
        { glyph: fakeGlyph(100), scalePtPerUnit: SCALE },
      ],
      10,
    );
    expect(laid.glyphs[1]!.xOffsetPt).toBe(110);
    expect(laid.widthPt).toBe(210); // 110 + 100, no trailing spacing
  });
});

describe('alignShiftMm', () => {
  it('shifts centered and right-aligned lines by line width', () => {
    expect(alignShiftMm('left', 30)).toBe(0);
    expect(alignShiftMm('center', 30)).toBe(-15);
    expect(alignShiftMm('right', 30)).toBe(-30);
  });
});

describe('quadToCubicControls', () => {
  it('promotes quadratics with the exact one-third rule', () => {
    const p0 = { x: 0, y: 0 }, p1 = { x: 3, y: 6 }, p2 = { x: 9, y: 0 };
    const [c1, c2] = quadToCubicControls(p0, p1, p2);
    // c1 = P0 + 2/3(P1−P0) → (2, 4)
    expect(c1.x).toBeCloseTo(2, 9);
    expect(c1.y).toBeCloseTo(4, 9);
    // c2 = P2 + 2/3(P1−P2) → (5, 4)
    expect(c2.x).toBeCloseTo(5, 9);
    expect(c2.y).toBeCloseTo(4, 9);
  });

  it('reproduces the original curve endpoints exactly', () => {
    const p0 = { x: 1.25, y: -3.5 }, p1 = { x: 7, y: 8 }, p2 = { x: 12, y: 2 };
    const [c1, c2] = quadToCubicControls(p0, p1, p2);
    // Cubic B(0)=P0 and B(1)=P2 by construction.
    expect(c1).not.toBeNull();
    // Midpoint sanity: cubic midpoint ≈ quadratic midpoint when controls derive exactly.
    const qMid = { x: 0.25 * p0.x + 0.5 * p1.x + 0.25 * p2.x, y: 0.25 * p0.y + 0.5 * p1.y + 0.25 * p2.y };
    const cMid = {
      x: 0.125 * p0.x + 0.375 * c1.x + 0.375 * c2.x + 0.125 * p2.x,
      y: 0.125 * p0.y + 0.375 * c1.y + 0.375 * c2.y + 0.125 * p2.y,
    };
    expect(cMid.x).toBeCloseTo(qMid.x, 9);
    expect(cMid.y).toBeCloseTo(qMid.y, 9);
  });
});

describe('glyphCommandsToCurves', () => {
  const paint = { fillColor: '#000000', strokeColor: undefined };

  it('splits contours on M and closes on Z', () => {
    const curves = glyphCommandsToCurves([
      { type: 'M', x: 0, y: 0 },
      { type: 'L', x: 4, y: 0 },
      { type: 'L', x: 4, y: 4 },
      { type: 'Z' },
      { type: 'M', x: 10, y: 0 },
      { type: 'L', x: 12, y: 0 },
      { type: 'Z' },
    ], paint);
    expect(curves).toHaveLength(2);
    expect(curves[0]!.anchors).toHaveLength(3);
    expect(curves[0]!.closed).toBe(true);
    expect(curves[1]!.anchors).toHaveLength(2);
  });

  it('attaches native cubic handles without altering anchors', () => {
    const curves = glyphCommandsToCurves([
      { type: 'M', x: 0, y: 0 },
      { type: 'C', x: 6, y: 6, x1: 2, y1: 0, x2: 4, y2: 6 },
    ], paint);
    expect(curves).toHaveLength(1);
    const first = curves[0]!.anchors[0]!;
    const second = curves[0]!.anchors[1]!;
    expect(first.handleOut).toEqual({ x: 2, y: 0 });
    expect(second.handleIn).toEqual({ x: 4, y: 6 });
    expect(second.x).toBe(6);
  });

  it('promotes quadratic commands to exact cubic handles', () => {
    const curves = glyphCommandsToCurves([
      { type: 'M', x: 0, y: 0 },
      { type: 'Q', x: 9, y: 0, x1: 3, y1: 6 },
    ], paint);
    const first = (curves[0] as VectorPdfCurve).anchors[0]!;
    const second = (curves[0] as VectorPdfCurve).anchors[1]!;
    expect(first.handleOut!.x).toBeCloseTo(2, 9);
    expect(first.handleOut!.y).toBeCloseTo(4, 9);
    expect(second.handleIn!.x).toBeCloseTo(5, 9);
    expect(second.handleIn!.y).toBeCloseTo(4, 9);
  });

  it('flushes an unterminated trailing contour as open', () => {
    const curves = glyphCommandsToCurves([
      { type: 'M', x: 0, y: 0 },
      { type: 'L', x: 1, y: 1 },
    ], paint);
    expect(curves).toHaveLength(1);
    expect(curves[0]!.closed).toBe(false);
  });
});
