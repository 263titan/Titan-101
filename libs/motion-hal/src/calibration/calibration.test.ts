import {
  computeScaleCorrection,
  computeAxisCalibrationReport,
  generateBladeOffsetTestPattern,
  BLADE_OFFSET_PATTERN_DEFAULTS,
} from './calibration.js';

describe('axis step calibration', () => {
  it('computes a multiplier above 1 when the machine under-cuts', () => {
    // Commanded 500mm, measured 498.2mm → machine shrinks → multiply up.
    const correction = computeScaleCorrection('x', 500, 498.2, { tolerancePercent: 0.2 });
    expect(correction.multiplier).toBeCloseTo(500 / 498.2, 4);
    expect(correction.errorMm).toBeCloseTo(1.8, 3);
    expect(correction.acceptable).toBe(false);
    expect(correction.clamped).toBe(false);
  });

  it('marks small deviations acceptable inside the tolerance', () => {
    const correction = computeScaleCorrection('y', 500, 499.5, { tolerancePercent: 0.2 });
    expect(correction.acceptable).toBe(true);
  });

  it('clamps runaway multipliers into the safe band', () => {
    const correction = computeScaleCorrection('x', 500, 400); // raw 1.25
    expect(correction.clamped).toBe(true);
    expect(correction.multiplier).toBe(1.1);
  });

  it('reports combined X/Y wizard state', () => {
    const report = computeAxisCalibrationReport(
      { nominalMm: 500, measuredMm: 498.2 },
      { nominalMm: 500, measuredMm: 500.4 },
      { tolerancePercent: 0.2 },
    );
    expect(report.x.multiplier).toBeGreaterThan(1);
    expect(report.y.multiplier).toBeLessThan(1);
    expect(report.y.acceptable).toBe(true);
    expect(report.needsCorrection).toBe(true);
  });
});

describe('blade-offset test pattern', () => {
  it('generates one individually-compensated box per offset step', () => {
    const pattern = generateBladeOffsetTestPattern();
    expect(pattern.offsetsMm).toEqual([0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.45]);
    expect(pattern.boxes).toHaveLength(7);
    // Every box carries swivel-arc segments from its own compensation pass.
    for (const box of pattern.boxes) {
      expect(box.segments.some((s) => s.type === 'swivel-arc')).toBe(true);
    }
  });

  it('lays boxes out left-to-right without overlap', () => {
    const size = BLADE_OFFSET_PATTERN_DEFAULTS.boxSizeMm;
    const gap = BLADE_OFFSET_PATTERN_DEFAULTS.gapMm;
    const pattern = generateBladeOffsetTestPattern();
    expect(pattern.totalWidthMm).toBe(7 * (size + gap) - gap);
    for (let i = 1; i < pattern.boxes.length; i++) {
      expect(pattern.boxes[i]!.originMm.x).toBeGreaterThan(pattern.boxes[i - 1]!.originMm.x + size);
    }
  });

  it('translates compensated geometry into place', () => {
    const pattern = generateBladeOffsetTestPattern({ startMm: 0.25, endMm: 0.25, stepMm: 0.05 });
    const first = pattern.boxes[0]!;
    const minX = Math.min(...first.segments.map((s) =>
      s.type === 'swivel-arc' ? s.center.x : Math.min(s.start.x, s.end.x),
    ));
    // Compensation pushes the pivot path forward (negative x) before the
    // origin translation; nothing may sit left of −1mm after translation.
    expect(minX).toBeGreaterThan(-1);
    expect(pattern.contours).toHaveLength(1);
  });
});
