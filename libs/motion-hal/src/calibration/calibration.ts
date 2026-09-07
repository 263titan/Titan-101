// ─────────────────────────────────────────────────────────────────────────────
// Hardware Calibration Wizards
// Axis step-correction from measured reference cuts, and a blade-offset test
// pattern where every corner box is compensated with its own offset value.
// All geometry in canvas millimetres (y-down).
// ─────────────────────────────────────────────────────────────────────────────

import { computeBladeOffsetPath } from '../kinematics/blade-offset.js';
import type { CompensatedSegment, Point2 } from '../kinematics/blade-offset.js';
import type { SpoolerContour } from '../spooler/spooler.js';

// ── Axis step calibration ────────────────────────────────────────────────────

export interface ScaleCorrection {
  axis: 'x' | 'y';
  nominalMm: number;
  measuredMm: number;
  /** Multiply commanded distances by this to hit true dimensions. */
  multiplier: number;
  errorMm: number;
  errorPercent: number;
  clamped: boolean;
  acceptable: boolean;
}

export interface AxisCalibrationOptions {
  /** Deviation below this percentage needs no correction (default 0.5). */
  tolerancePercent?: number;
  clampMin?: number;
  clampMax?: number;
}

export function computeScaleCorrection(
  axis: 'x' | 'y',
  nominalMm: number,
  measuredMm: number,
  options: AxisCalibrationOptions = {},
): ScaleCorrection {
  const tolerancePercent = options.tolerancePercent ?? 0.5;
  const clampMin = options.clampMin ?? 0.9;
  const clampMax = options.clampMax ?? 1.1;

  if (nominalMm <= 0 || measuredMm <= 0) {
    throw new Error('nominal and measured dimensions must be positive');
  }

  const raw = nominalMm / measuredMm;
  const clamped = raw < clampMin || raw > clampMax;
  const multiplier = Math.min(clampMax, Math.max(clampMin, raw));
  const errorMm = nominalMm - measuredMm;
  const errorPercent = (errorMm / nominalMm) * 100;

  return {
    axis,
    nominalMm,
    measuredMm,
    multiplier: Number(multiplier.toFixed(5)),
    errorMm: Number(errorMm.toFixed(3)),
    errorPercent: Number(errorPercent.toFixed(3)),
    clamped,
    acceptable: Math.abs(errorPercent) <= tolerancePercent,
  };
}

export interface ReferenceMeasurement {
  nominalMm: number;
  measuredMm: number;
}

/** Full wizard result for an X/Y reference square cut. */
export function computeAxisCalibrationReport(
  x: ReferenceMeasurement,
  y: ReferenceMeasurement,
  options: AxisCalibrationOptions = {},
): { x: ScaleCorrection; y: ScaleCorrection; needsCorrection: boolean } {
  const cx = computeScaleCorrection('x', x.nominalMm, x.measuredMm, options);
  const cy = computeScaleCorrection('y', y.nominalMm, y.measuredMm, options);
  return { x: cx, y: cy, needsCorrection: !cx.acceptable || !cy.acceptable };
}

// ── Blade-offset test pattern ────────────────────────────────────────────────

export const BLADE_OFFSET_PATTERN_DEFAULTS = {
  startMm: 0.15,
  endMm: 0.45,
  stepMm: 0.05,
  boxSizeMm: 25,
  gapMm: 12,
} as const;

export interface BladeOffsetPatternOptions {
  startMm?: number;
  endMm?: number;
  stepMm?: number;
  boxSizeMm?: number;
  gapMm?: number;
  overcutMm?: number;
}

export interface BladeOffsetTestBox {
  index: number;
  offsetMm: number;
  originMm: Point2;
  sizeMm: number;
  segments: CompensatedSegment[];
}

export interface BladeOffsetTestPattern {
  boxes: BladeOffsetTestBox[];
  contours: SpoolerContour[];
  totalWidthMm: number;
  totalHeightMm: number;
  offsetsMm: number[];
}

/**
 * A row of open "C" corner boxes, one per candidate offset. Every box is
 * compensated INDIVIDUALLY with its own offset before assembly, so a single
 * pass shows the operator exactly which offset produces the cleanest
 * corners on their machine + blade + media combination.
 */
export function generateBladeOffsetTestPattern(
  options: BladeOffsetPatternOptions = {},
): BladeOffsetTestPattern {
  const startMm = options.startMm ?? BLADE_OFFSET_PATTERN_DEFAULTS.startMm;
  const endMm = options.endMm ?? BLADE_OFFSET_PATTERN_DEFAULTS.endMm;
  const stepMm = options.stepMm ?? BLADE_OFFSET_PATTERN_DEFAULTS.stepMm;
  const sizeMm = options.boxSizeMm ?? BLADE_OFFSET_PATTERN_DEFAULTS.boxSizeMm;
  const gapMm = options.gapMm ?? BLADE_OFFSET_PATTERN_DEFAULTS.gapMm;
  const overcutMm = options.overcutMm ?? 0.1;

  if (startMm <= 0 || endMm < startMm || stepMm <= 0) {
    throw new Error('invalid blade-offset pattern range');
  }

  const steps = Math.floor((endMm - startMm) / stepMm + 1e-9) + 1;
  const config = { offsetMm: 0, overcutMm, angleThresholdDeg: 20 };

  const boxes: BladeOffsetTestBox[] = [];
  for (let i = 0; i < steps; i++) {
    const offsetMm = Number((startMm + i * stepMm).toFixed(3));
    // Open C shape: three sides, two sharp 90° corners at the right edge —
    // the corner quality there reveals the correct offset directly.
    const geometry: Point2[] = [
      { x: 0, y: 0 },
      { x: sizeMm, y: 0 },
      { x: sizeMm, y: sizeMm },
      { x: 0, y: sizeMm },
    ];
    // Compensate in LOCAL space with this box's own offset…
    const compensated = computeBladeOffsetPath(geometry, { ...config, offsetMm }, { closed: false });
    const originMm: Point2 = { x: i * (sizeMm + gapMm), y: 0 };
    // …then translate the whole segment set into place.
    const segments = compensated.map((segment) =>
      segment.type === 'swivel-arc'
        ? {
            ...segment,
            center: { x: segment.center.x + originMm.x, y: segment.center.y + originMm.y },
            start: { x: segment.start.x + originMm.x, y: segment.start.y + originMm.y },
            end: { x: segment.end.x + originMm.x, y: segment.end.y + originMm.y },
          }
        : {
            ...segment,
            start: { x: segment.start.x + originMm.x, y: segment.start.y + originMm.y },
            end: { x: segment.end.x + originMm.x, y: segment.end.y + originMm.y },
          },
    );
    boxes.push({ index: i, offsetMm, originMm, sizeMm, segments });
  }

  return {
    boxes,
    contours: boxes.map((box) => ({ segments: box.segments })),
    totalWidthMm: boxes.length * (sizeMm + gapMm) - gapMm,
    totalHeightMm: sizeMm,
    offsetsMm: boxes.map((b) => b.offsetMm),
  };
}
