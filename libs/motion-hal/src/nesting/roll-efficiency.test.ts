import {
  computeRollEfficiency,
  STANDARD_ROLL_WIDTHS_MM,
} from './roll-efficiency.js';
import type { NestableShape } from './roll-efficiency.js';

describe('Roll Efficiency & Shelf Packing Engine', () => {
  const shapes: NestableShape[] = [
    { id: 'box1', widthMm: 200, heightMm: 300 },
    { id: 'box2', widthMm: 250, heightMm: 200 },
    { id: 'box3', widthMm: 300, heightMm: 150 },
  ];

  it('packs shapes across a 610mm vinyl roll with margins', () => {
    const report = computeRollEfficiency(shapes, {
      rollWidthMm: 610,
      marginMm: 10,
      allowRotation: false,
    });

    expect(report.fitsOnRoll).toBe(true);
    expect(report.unplacedIds).toEqual([]);
    expect(report.placedShapes.length).toBe(3);
    expect(report.utilizationPercent).toBeGreaterThan(0);
    expect(report.rollLengthUsedMm).toBeGreaterThan(0);
    // Deterministic layout: sorted by max-dimension desc; box1 and box3 tie
    // at 300 so stable sort keeps input order (box1, box3), then box2.
    expect(report.placedShapes.map((p) => p.id)).toEqual(['box1', 'box3', 'box2']);
    expect(report.placedShapes[0]).toMatchObject({ xMm: 10, yMm: 10 });
    expect(report.placedShapes[1]!.xMm).toBe(10 + 200 + 10);
  });

  it('starts a new shelf when the row exceeds the roll width', () => {
    const report = computeRollEfficiency(shapes, {
      rollWidthMm: 610,
      marginMm: 10,
      allowRotation: false,
    });

    // box1 (200w) + box2 (250w) + box3 (300w) + margins = 800mm > 590 usable
    // → box3 must drop to a second shelf.
    expect(report.placedShapes[2]!.yMm).toBeGreaterThan(report.placedShapes[0]!.yMm);
  });

  it('rotates a shape that cannot fit upright so it fits the stock', () => {
    const wideShape: NestableShape[] = [{ id: 'wide', widthMm: 700, heightMm: 200 }];

    const unrotated = computeRollEfficiency(wideShape, {
      rollWidthMm: 610,
      marginMm: 10,
      allowRotation: false,
    });
    expect(unrotated.fitsOnRoll).toBe(false);
    expect(unrotated.unplacedIds).toEqual(['wide']);
    expect(unrotated.placedShapes).toEqual([]);

    const rotated = computeRollEfficiency(wideShape, {
      rollWidthMm: 610,
      marginMm: 10,
      allowRotation: true,
    });
    expect(rotated.fitsOnRoll).toBe(true);
    expect(rotated.placedShapes[0]!.rotated).toBe(true);
    expect(rotated.placedShapes[0]!.widthMm).toBe(200);
  });

  it('accounts for shape area versus consumed media area exactly', () => {
    const report = computeRollEfficiency(shapes, {
      rollWidthMm: 1220,
      marginMm: 5,
      allowRotation: true,
    });

    expect(report.totalShapeAreaMm2).toBe(200 * 300 + 250 * 200 + 300 * 150);
    expect(report.usedMediaAreaMm2).toBeCloseTo(1220 * report.rollLengthUsedMm, 6);
    expect(report.utilizationPercent + report.wastePercent).toBeCloseTo(100, 1);
  });

  it('exposes the standard sign-industry roll widths', () => {
    expect(STANDARD_ROLL_WIDTHS_MM.map((r) => r.widthMm)).toEqual([
      610, 914, 1070, 1220, 1370, 1520,
    ]);
  });

  it('handles empty input without dividing by zero', () => {
    const report = computeRollEfficiency([], { rollWidthMm: 610, marginMm: 10, allowRotation: true });
    expect(report.placedShapes).toEqual([]);
    expect(report.utilizationPercent).toBe(0);
    expect(report.rollLengthUsedMm).toBe(10);
  });
});
