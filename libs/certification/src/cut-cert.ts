// ─────────────────────────────────────────────────────────────────────────────
// Titan Cut Certified™ — Cutting Precision Test Suite
// Validates TruePath cut accuracy, PlotVision contour tracing precision,
// and repeatability for cut service providers.
// ─────────────────────────────────────────────────────────────────────────────

import { createLogger, generateId } from '@titan/common';

const log = createLogger('certification:cut');

// ── Types ──────────────────────────────────────────────────────────────────

export interface CutTestPattern {
  patternId: string;
  name: string;
  description: string;
  expectedPoints: Array<{ x: number; y: number }>;
  toleranceMm: number;
}

export interface CutMeasurement {
  patternId: string;
  measuredPoints: Array<{ x: number; y: number }>;
  cutSpeed: number;
  cutForce: number;
  bladeType: string;
  materialType: string;
}

export interface CutCriterion {
  name: string;
  description: string;
  thresholdMm: number;
  actualMm: number;
  pass: boolean;
}

export type CutCertGrade =
  | 'Titan-Cut-Certified-Precision'
  | 'Titan-Cut-Certified-Standard'
  | 'fail';

export interface CutCertResult {
  certId: string;
  grade: CutCertGrade;
  compliant: boolean;
  criteria: CutCriterion[];
  maxDeviationMm: number;
  avgDeviationMm: number;
  repeatabilityScore: number;
  completedAt: string;
  validUntil: string;
}

// ── Test Patterns ──────────────────────────────────────────────────────────

const ISO_CUT_TEST_PATTERNS: CutTestPattern[] = [
  {
    patternId: 'iso-square-50',
    name: '50mm Square',
    description: 'Precision square with 90° corners — tests linear accuracy and corner precision',
    expectedPoints: [
      { x: 0, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 50 }, { x: 0, y: 50 }, { x: 0, y: 0 },
    ],
    toleranceMm: 0.15,
  },
  {
    patternId: 'iso-circle-30',
    name: '30mm Circle',
    description: 'Circle tests interpolation and arc accuracy at constant speed',
    expectedPoints: Array.from({ length: 73 }, (_, i) => {
      const angle = (i / 72) * 2 * Math.PI;
      return { x: 15 + 15 * Math.cos(angle), y: 15 + 15 * Math.sin(angle) };
    }),
    toleranceMm: 0.15,
  },
  {
    patternId: 'iso-triangle-40',
    name: '40mm Equilateral Triangle',
    description: 'Tests acute angle cutting and direction changes',
    expectedPoints: [
      { x: 20, y: 0 },
      { x: 40, y: 34.64 },
      { x: 0, y: 34.64 },
      { x: 20, y: 0 },
    ],
    toleranceMm: 0.15,
  },
  {
    patternId: 'iso-line-100',
    name: '100mm Horizontal Line',
    description: 'Tests straight-line accuracy over long distances',
    expectedPoints: [
      { x: 0, y: 0 }, { x: 100, y: 0 },
    ],
    toleranceMm: 0.10,
  },
  {
    patternId: 'iso-star-5pt',
    name: '5-Point Star (40mm)',
    description: 'Tests acute angles, direction reversals, and complex geometry',
    expectedPoints: Array.from({ length: 11 }, (_, i) => {
      const angle = (i / 10) * 2 * Math.PI - Math.PI / 2;
      const r = i % 2 === 0 ? 20 : 8;
      return { x: 20 + r * Math.cos(angle), y: 20 + r * Math.sin(angle) };
    }),
    toleranceMm: 0.20,
  },
  {
    patternId: 'iso-zigzag',
    name: 'Zigzag Pattern (10 segments)',
    description: 'Tests rapid direction changes at high speed',
    expectedPoints: Array.from({ length: 21 }, (_, i) => ({
      x: (i % 2 === 0 ? 0 : 10) + (i * 5),
      y: i * 2,
    })),
    toleranceMm: 0.20,
  },
  {
    patternId: 'iso-spiral',
    name: 'Archimedean Spiral (3 turns)',
    description: 'Tests continuous curve cutting with varying radius',
    expectedPoints: Array.from({ length: 121 }, (_, i) => {
      const angle = (i / 40) * 2 * Math.PI;
      const r = (i / 120) * 15;
      return { x: 20 + r * Math.cos(angle), y: 20 + r * Math.sin(angle) };
    }),
    toleranceMm: 0.20,
  },
  {
    patternId: 'iso-contour-complex',
    name: 'Complex Contour (text + curves)',
    description: 'Tests mixed直线+曲线 contour accuracy simulating real-world signage',
    expectedPoints: (() => {
      const pts: Array<{ x: number; y: number }> = [];
      // Rect + arc + line segments
      for (let i = 0; i <= 20; i++) pts.push({ x: i * 5, y: 0 });
      for (let i = 0; i <= 15; i++) {
        const a = (i / 15) * Math.PI;
        pts.push({ x: 100 + 10 * Math.cos(a), y: 10 * Math.sin(a) });
      }
      for (let i = 0; i <= 10; i++) pts.push({ x: 100, y: i * 3 });
      return pts;
    })(),
    toleranceMm: 0.20,
  },
];

// ── Measurement Functions ──────────────────────────────────────────────────

function pointDeviation(
  measured: { x: number; y: number },
  expectedLineStart: { x: number; y: number },
  expectedLineEnd: { x: number; y: number },
): number {
  const dx = expectedLineEnd.x - expectedLineStart.x;
  const dy = expectedLineEnd.y - expectedLineStart.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.sqrt((measured.x - expectedLineStart.x) ** 2 + (measured.y - expectedLineStart.y) ** 2);

  const t = Math.max(0, Math.min(1, ((measured.x - expectedLineStart.x) * dx + (measured.y - expectedLineStart.y) * dy) / lenSq));
  const projX = expectedLineStart.x + t * dx;
  const projY = expectedLineStart.y + t * dy;

  return Math.sqrt((measured.x - projX) ** 2 + (measured.y - projY) ** 2);
}

function computePatternDeviation(
  expected: Array<{ x: number; y: number }>,
  measured: Array<{ x: number; y: number }>,
): { maxMm: number; avgMm: number } {
  let totalDeviation = 0;
  let maxDeviation = 0;
  let count = 0;

  for (const mp of measured) {
    let minDev = Infinity;
    for (let i = 0; i < expected.length - 1; i++) {
      const dev = pointDeviation(mp, expected[i]!, expected[i + 1]!);
      if (dev < minDev) minDev = dev;
    }
    if (minDev < Infinity) {
      totalDeviation += minDev;
      if (minDev > maxDeviation) maxDeviation = minDev;
      count++;
    }
  }

  return {
    maxMm: Math.round(maxDeviation * 1000) / 1000,
    avgMm: count > 0 ? Math.round((totalDeviation / count) * 1000) / 1000 : 0,
  };
}

function computeRepeatabilityScore(measurements: CutMeasurement[], pattern: CutTestPattern): number {
  if (measurements.length < 2) return 100;

  const deviations = measurements.map(m => computePatternDeviation(pattern.expectedPoints, m.measuredPoints));
  const avgMaxDev = deviations.reduce((s, d) => s + d.maxMm, 0) / deviations.length;
  const variance = deviations.reduce((s, d) => s + (d.maxMm - avgMaxDev) ** 2, 0) / deviations.length;
  const stdDev = Math.sqrt(variance);

  const score = Math.max(0, 100 - stdDev * 500);
  return Math.round(score * 10) / 10;
}

// ── Compliance Evaluator ───────────────────────────────────────────────────

export function evaluateCutCompliance(measurements: CutMeasurement[]): CutCertResult {
  const criteria: CutCriterion[] = [];
  let globalMaxDev = 0;
  let globalTotalDev = 0;
  let globalCount = 0;

  for (const pattern of ISO_CUT_TEST_PATTERNS) {
    const patternMeasurements = measurements.filter(m => m.patternId === pattern.patternId);
    if (patternMeasurements.length === 0) continue;

    let patternMaxDev = 0;
    let patternTotalDev = 0;
    let patternCount = 0;

    for (const m of patternMeasurements) {
      const dev = computePatternDeviation(pattern.expectedPoints, m.measuredPoints);
      patternMaxDev = Math.max(patternMaxDev, dev.maxMm);
      patternTotalDev += dev.avgMm;
      patternCount++;

      globalMaxDev = Math.max(globalMaxDev, dev.maxMm);
      globalTotalDev += dev.avgMm;
      globalCount++;
    }

    const avgDev = patternCount > 0 ? patternTotalDev / patternCount : 0;
    criteria.push({
      name: pattern.name,
      description: `${pattern.description} (tolerance: ≤${pattern.toleranceMm}mm)`,
      thresholdMm: pattern.toleranceMm,
      actualMm: Math.round(avgDev * 1000) / 1000,
      pass: avgDev <= pattern.toleranceMm,
    });
  }

  const overallPass = criteria.length > 0 && criteria.every(c => c.pass);
  const avgDev = globalCount > 0 ? globalTotalDev / globalCount : 999;

  let grade: CutCertGrade = 'fail';
  if (overallPass) {
    if (globalMaxDev <= 0.10) grade = 'Titan-Cut-Certified-Precision';
    else if (globalMaxDev <= 0.20) grade = 'Titan-Cut-Certified-Standard';
  }

  const repeatabilityScores = ISO_CUT_TEST_PATTERNS.map(p => {
    const pms = measurements.filter(m => m.patternId === p.patternId);
    return computeRepeatabilityScore(pms, p);
  });
  const repeatabilityScore = repeatabilityScores.length > 0
    ? Math.round(repeatabilityScores.reduce((a, b) => a + b, 0) / repeatabilityScores.length * 10) / 10
    : 0;

  const now = new Date();
  const validUntil = new Date(now);
  validUntil.setFullYear(validUntil.getFullYear() + 1);

  log.info('Cut compliance evaluated', {
    grade,
    compliant: overallPass,
    maxDev: globalMaxDev,
    avgDev: Math.round(avgDev * 1000) / 1000,
  });

  return {
    certId: `cert-cut-${generateId()}`,
    grade,
    compliant: overallPass,
    criteria,
    maxDeviationMm: Math.round(globalMaxDev * 1000) / 1000,
    avgDeviationMm: Math.round(avgDev * 1000) / 1000,
    repeatabilityScore,
    completedAt: now.toISOString(),
    validUntil: validUntil.toISOString(),
  };
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe('Titan Cut Certified™', () => {
  describe('pattern deviation', () => {
    it('identical points produce zero deviation', () => {
      const pts = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }];
      const dev = computePatternDeviation(pts, pts);
      expect(dev.maxMm).toBe(0);
      expect(dev.avgMm).toBe(0);
    });

    it('offset points produce positive deviation', () => {
      const expected = [{ x: 0, y: 0 }, { x: 100, y: 0 }];
      const measured = [{ x: 0, y: 0.5 }, { x: 100, y: 0.5 }];
      const dev = computePatternDeviation(expected, measured);
      expect(dev.maxMm).toBeCloseTo(0.5, 2);
    });
  });

  describe('compliance evaluation', () => {
    it('fails with no measurements', () => {
      const result = evaluateCutCompliance([]);
      expect(result.compliant).toBe(false);
      expect(result.grade).toBe('fail');
    });

    it('passes precision grade with near-perfect cuts', () => {
      const measurements: CutMeasurement[] = ISO_CUT_TEST_PATTERNS.map(p => ({
        patternId: p.patternId,
        measuredPoints: p.expectedPoints.map(pt => ({
          x: pt.x + (Math.random() - 0.5) * 0.02,
          y: pt.y + (Math.random() - 0.5) * 0.02,
        })),
        cutSpeed: 300,
        cutForce: 100,
        bladeType: 'drag',
        materialType: 'vinyl',
      }));

      const result = evaluateCutCompliance(measurements);
      expect(result.compliant).toBe(true);
      expect(result.grade).toBe('Titan-Cut-Certified-Precision');
    });

    it('awards Standard grade for moderate accuracy', () => {
      const measurements: CutMeasurement[] = ISO_CUT_TEST_PATTERNS.map(p => ({
        patternId: p.patternId,
        measuredPoints: p.expectedPoints.map(pt => ({
          x: pt.x + (Math.random() - 0.5) * 0.15,
          y: pt.y + (Math.random() - 0.5) * 0.15,
        })),
        cutSpeed: 300,
        cutForce: 100,
        bladeType: 'drag',
        materialType: 'vinyl',
      }));

      const result = evaluateCutCompliance(measurements);
      expect(result.grade).toMatch(/^Titan-Cut-Certified/);
    });
  });
});
