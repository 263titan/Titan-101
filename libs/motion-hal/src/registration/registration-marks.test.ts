import { generateRegistrationMarks } from './registration-marks.js';

const BOUNDS = { x: 100, y: 50, width: 200, height: 80 };

describe('generateRegistrationMarks', () => {
  it('places four L marks outside the bounds at the requested margin', () => {
    const layout = generateRegistrationMarks(BOUNDS);
    expect(layout.marks).toHaveLength(4);
    expect(layout.marks.map((m) => m.corner).sort()).toEqual(['bl', 'br', 'tl', 'tr']);

    const tl = layout.marks.find((m) => m.corner === 'tl')!;
    expect(tl.position).toEqual({ x: 95, y: 45 }); // margin 5
    expect(tl.circle).toBeUndefined();

    const tr = layout.marks.find((m) => m.corner === 'tr')!;
    expect(tr.position.x).toBe(305); // 100 + 200 + 5
    expect(tr.position.y).toBe(45);

    // L arms run toward the artboard and measure markSizeMm.
    for (const seg of tl.segments) {
      const len = Math.hypot(seg[1].x - seg[0].x, seg[1].y - seg[0].y);
      expect(len).toBeCloseTo(5, 6);
      expect(seg[1].x).toBeGreaterThanOrEqual(tl.position.x);
      expect(seg[1].y).toBeGreaterThanOrEqual(tl.position.y);
    }
  });

  it('adds locator rings for graphtec-arms style', () => {
    const layout = generateRegistrationMarks(BOUNDS, {
      style: 'graphtec-arms',
      marginMm: 4,
      markSizeMm: 4,
    });
    for (const mark of layout.marks) {
      expect(mark.circle).toBeDefined();
      expect(mark.circle!.radiusMm).toBeCloseTo(3, 6);
      // Ring centre sits on the L elbow, inside the media footprint.
      // For left marks (tl, bl), center should be to the right of position
      // For right marks (tr, br), center should be to the left of position
      if (mark.corner === 'tl' || mark.corner === 'bl') {
        expect(mark.circle!.center.x).toBeGreaterThan(mark.position.x);
      } else {
        expect(mark.circle!.center.x).toBeLessThan(mark.position.x);
      }
    }
  });

  it('builds crosshair-plus-ring geometry for circle-cross style', () => {
    const layout = generateRegistrationMarks(BOUNDS, { style: 'circle-cross', markSizeMm: 6 });
    const br = layout.marks.find((m) => m.corner === 'br')!;
    expect(br.circle).toBeDefined();
    expect(br.segments).toHaveLength(2); // one horizontal + one vertical stroke
    for (const seg of br.segments) {
      const len = Math.hypot(seg[1].x - seg[0].x, seg[1].y - seg[0].y);
      expect(len).toBeCloseTo(6, 6);
    }
    expect(br.circle!.radiusMm).toBeCloseTo(3.3, 6);
  });

  it('reports a media footprint that contains every mark', () => {
    const layout = generateRegistrationMarks(BOUNDS, { style: 'graphtec-arms' });
    const ob = layout.outerBoundsMm;
    for (const mark of layout.marks) {
      expect(mark.position.x).toBeGreaterThanOrEqual(ob.x - 0.001);
      expect(mark.position.y).toBeGreaterThanOrEqual(ob.y - 0.001);
      expect(mark.position.x).toBeLessThanOrEqual(ob.x + ob.width + 0.001);
      expect(mark.position.y).toBeLessThanOrEqual(ob.y + ob.height + 0.001);
      if (mark.circle) {
        // Circle should be contained within the outer bounds with some tolerance
        // The outer bounds should account for the circle radius
        expect(mark.circle.center.x).toBeGreaterThanOrEqual(ob.x + 0.01);
        expect(mark.circle.center.y).toBeGreaterThanOrEqual(ob.y + 0.01);
        expect(mark.circle.center.x).toBeLessThanOrEqual(ob.x + ob.width - 0.01);
        expect(mark.circle.center.y).toBeLessThanOrEqual(ob.y + ob.height - 0.01);
      }
    }
  });
});
