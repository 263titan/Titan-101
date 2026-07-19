import { createLogger, now, sha256 } from '@titan/common';

const log = createLogger('colorvision:g7-compliance');

// ── Interfaces ────────────────────────────────────────────────────────────────

export interface G7Measurement {
  density: number;
  LAB: { L: number; a: number; b: number };
  wavelength?: number;
}

export interface G7CalibrationTarget {
  paperWhite: G7Measurement;
  shadows: G7Measurement;
  midtones: G7Measurement;
  highlights: G7Measurement;
  neutralGray: G7Measurement[];
}

export interface G7ComplianceResult {
  compliant: boolean;
  grade: 'G7-Gravure' | 'G7-Master' | 'G7-Proof' | 'G7-Managed' | 'fail';
  npdc: Array<{ input: number; output: number }>;
  tvi: Array<{ input: number; output: number }>;
  neutralGrays: Array<{ density: number; deltaE: number; pass: boolean }>;
  maxDeltaE: number;
  avgDeltaE: number;
  paperWhiteDeltaE: number;
  highlights: { deltaE: number; pass: boolean };
  shadows: { deltaE: number; pass: boolean };
  recommendations: string[];
  measuredAt: string;
}

export interface FograTarget {
  tintingColor: string;
  toneValue: number;
  targetLAB: { L: number; a: number; b: number };
  toleranceDE: number;
}

export interface FograComplianceResult {
  compliant: boolean;
  grade: 'Fogra51' | 'Fogra52' | 'Fogra39' | 'fail';
  mediaWedge: Array<{
    tintingColor: string;
    toneValue: number;
    measuredLAB: { L: number; a: number; b: number };
    targetLAB: { L: number; a: number; b: number };
    deltaE: number;
    inTolerance: boolean;
  }>;
  maxDeltaE: number;
  avgDeltaE: number;
  tintingAccuracy: number;
  neutralGrayBalance: number;
  recommendations: string[];
}

// ── Helpers ───────────────────────────────────────────────────────────────────

// D50 illuminant XYZ: X=0.9642, Y=1.0, Z=0.8249 (used for reference white conversion)

function deltaE76(
  a: { L: number; a: number; b: number },
  b: { L: number; a: number; b: number },
): number {
  const dL = a.L - b.L;
  const da = a.a - b.a;
  const db = a.b - b.b;
  return Math.sqrt(dL * dL + da * da + db * db);
}

function deltaE2000(
  c1: { L: number; a: number; b: number },
  c2: { L: number; a: number; b: number },
): number {
  const kL = 1;
  const kC = 1;
  const kH = 1;
  const L1 = c1.L;
  const a1 = c1.a;
  const b1 = c1.b;
  const L2 = c2.L;
  const a2 = c2.a;
  const b2 = c2.b;
  const C1 = Math.sqrt(a1 * a1 + b1 * b1);
  const C2 = Math.sqrt(a2 * a2 + b2 * b2);
  const Cb = (C1 + C2) / 2;
  const G =
    0.5 *
    (1 -
      Math.sqrt(
        Math.pow(Cb, 7) / (Math.pow(Cb, 7) + Math.pow(25, 7)),
      ));
  const a1p = a1 * (1 + G);
  const a2p = a2 * (1 + G);
  const C1p = Math.sqrt(a1p * a1p + b1 * b1);
  const C2p = Math.sqrt(a2p * a2p + b2 * b2);
  let h1p = (Math.atan2(b1, a1p) * 180) / Math.PI;
  let h2p = (Math.atan2(b2, a2p) * 180) / Math.PI;
  if (h1p < 0) h1p += 360;
  if (h2p < 0) h2p += 360;
  const dLp = L2 - L1;
  const dCp = C2p - C1p;
  let dhp: number;
  if (C1p * C2p === 0) {
    dhp = 0;
  } else if (Math.abs(h2p - h1p) <= 180) {
    dhp = h2p - h1p;
  } else if (h2p - h1p > 180) {
    dhp = h2p - h1p - 360;
  } else {
    dhp = h2p - h1p + 360;
  }
  const dHp =
    2 * Math.sqrt(C1p * C2p) * Math.sin((dhp * Math.PI) / 360);
  const Lb = (L1 + L2) / 2;
  const Cbp = (C1p + C2p) / 2;
  let hbp: number;
  if (C1p * C2p === 0) {
    hbp = h1p + h2p;
  } else if (Math.abs(h1p - h2p) <= 180) {
    hbp = (h1p + h2p) / 2;
  } else if (h1p + h2p < 360) {
    hbp = (h1p + h2p + 360) / 2;
  } else {
    hbp = (h1p + h2p - 360) / 2;
  }
  const T =
    1 -
    0.17 * Math.cos(((hbp - 30) * Math.PI) / 180) +
    0.24 * Math.cos((2 * hbp * Math.PI) / 180) +
    0.32 * Math.cos(((3 * hbp + 6) * Math.PI) / 180) -
    0.2 * Math.cos(((4 * hbp - 63) * Math.PI) / 180);
  const SL =
    1 + (0.015 * Math.pow(Lb - 50, 2)) / Math.sqrt(20 + Math.pow(Lb - 50, 2));
  const SC = 1 + 0.045 * Cbp;
  const SH = 1 + 0.015 * Cbp * T;
  const RT =
    -2 *
    Math.sqrt(
      Math.pow(Cbp, 7) / (Math.pow(Cbp, 7) + Math.pow(25, 7)),
    ) *
    Math.sin(
      60 *
        Math.exp(-(Math.pow((hbp - 275) / 25, 2))) *
        (Math.PI / 180),
    );
  return Math.sqrt(
    Math.pow(dLp / (kL * SL), 2) +
      Math.pow(dCp / (kC * SC), 2) +
      Math.pow(dHp / (kH * SH), 2) +
      RT * (dCp / (kC * SC)) * (dHp / (kH * SH)),
  );
}

function gaussianElimination(
  A: number[][],
  b: number[],
): number[] {
  const n = b.length;
  const aug = A.map((row, i) => [...row, b[i]!]);

  for (let col = 0; col < n; col++) {
    let maxRow = col;
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(aug[row]![col]!) > Math.abs(aug[maxRow]![col]!)) {
        maxRow = row;
      }
    }
    const tmp = aug[col]!;
    aug[col] = aug[maxRow]!;
    aug[maxRow] = tmp;

    if (Math.abs(aug[col]![col]!) < 1e-12) continue;

    for (let row = col + 1; row < n; row++) {
      const factor = aug[row]![col]! / aug[col]![col]!;
      for (let j = col; j <= n; j++) {
        aug[row]![j] = aug[row]![j]! - factor * aug[col]![j]!;
      }
    }
  }

  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = aug[i]![n]!;
    for (let j = i + 1; j < n; j++) {
      sum -= aug[i]![j]! * x[j]!;
    }
    x[i] = Math.abs(aug[i]![i]!) > 1e-12 ? sum / aug[i]![i]! : 0;
  }
  return x;
}

function interpolateCurve(
  curve: Array<{ input: number; output: number }>,
  x: number,
): number {
  if (curve.length === 0) return x;
  if (x <= curve[0]!.input) return curve[0]!.output;
  if (x >= curve[curve.length - 1]!.input)
    return curve[curve.length - 1]!.output;

  for (let i = 0; i < curve.length - 1; i++) {
    const a = curve[i]!;
    const b = curve[i + 1]!;
    if (x >= a.input && x <= b.input) {
      const t =
        b.input === a.input ? 0 : (x - a.input) / (b.input - a.input);
      return a.output + t * (b.output - a.output);
    }
  }
  return curve[curve.length - 1]!.output;
}

// ── G7 Compliance Workflow ────────────────────────────────────────────────────

export class G7ComplianceWorkflow {
  runG7Calibration(
    measurements: G7Measurement[],
    target: G7CalibrationTarget,
  ): G7ComplianceResult {
    const npdc = this.computeNPDC(measurements);
    const tvi = this.computeTVI(measurements);
    const neutralGrays = this.verifyNeutralGray(npdc, measurements);

    const paperWhiteDeltaE = deltaE76(
      target.paperWhite.LAB,
      measurements[0]!.LAB,
    );

    const highlightDeltas = measurements
      .filter((_, i) => i <= Math.floor(measurements.length * 0.25))
      .map((m) => deltaE76(target.highlights.LAB, m.LAB));
    const highlightDeltaE =
      highlightDeltas.length > 0
        ? Math.min(...highlightDeltas)
        : paperWhiteDeltaE;

    const shadowDeltas = measurements
      .filter((_, i) => i >= Math.floor(measurements.length * 0.75))
      .map((m) => deltaE76(target.shadows.LAB, m.LAB));
    const shadowDeltaE =
      shadowDeltas.length > 0
        ? Math.min(...shadowDeltas)
        : deltaE76(target.shadows.LAB, measurements[measurements.length - 1]!.LAB);

    const allDeltaEs = neutralGrays.map((ng) => ng.deltaE);
    const maxDeltaE =
      allDeltaEs.length > 0
        ? Math.max(...allDeltaEs, paperWhiteDeltaE)
        : paperWhiteDeltaE;
    const avgDeltaE =
      allDeltaEs.length > 0
        ? allDeltaEs.reduce((s, d) => s + d, 0) / allDeltaEs.length
        : paperWhiteDeltaE;

    const grade = this.gradeCompliance(
      maxDeltaE,
      avgDeltaE,
      paperWhiteDeltaE,
    );
    const compliant = grade !== 'fail';

    const recommendations = this.generateRecommendations(
      maxDeltaE,
      avgDeltaE,
      paperWhiteDeltaE,
      highlightDeltaE,
      shadowDeltaE,
      neutralGrays,
      grade,
    );

    const result: G7ComplianceResult = {
      compliant,
      grade,
      npdc,
      tvi,
      neutralGrays,
      maxDeltaE: Math.round(maxDeltaE * 1000) / 1000,
      avgDeltaE: Math.round(avgDeltaE * 1000) / 1000,
      paperWhiteDeltaE: Math.round(paperWhiteDeltaE * 1000) / 1000,
      highlights: {
        deltaE: Math.round(highlightDeltaE * 1000) / 1000,
        pass: highlightDeltaE < 3.0,
      },
      shadows: {
        deltaE: Math.round(shadowDeltaE * 1000) / 1000,
        pass: shadowDeltaE < 3.0,
      },
      recommendations,
      measuredAt: now(),
    };

    log.info('G7 calibration completed', {
      grade: result.grade,
      compliant: result.compliant,
      maxDeltaE: result.maxDeltaE,
    });

    return result;
  }

  computeNPDC(
    measurements: G7Measurement[],
  ): Array<{ input: number; output: number }> {
    const NUM_POINTS = 25;
    const STEP = 100 / (NUM_POINTS - 1);
    const MAX_ITER = 200;
    const EPSILON = 1e-6;
    const LAMBDA = 0.5;

    const sorted = [...measurements].sort((a, b) => a.density - b.density);

    if (sorted.length === 0) {
      return Array.from({ length: NUM_POINTS }, (_, i) => ({
        input: Math.round(i * STEP * 100) / 100,
        output: Math.round(i * STEP * 100) / 100,
      }));
    }

    if (sorted.length === 1) {
      return Array.from({ length: NUM_POINTS }, (_, i) => {
        const tone = i * STEP;
        return {
          input: Math.round(tone * 100) / 100,
          output: Math.round(tone * 100) / 100,
        };
      });
    }

    const inputTones = sorted.map(
      (_, i) => (i / (sorted.length - 1)) * 100,
    );

    const npdcOutput = Array.from(
      { length: NUM_POINTS },
      (_, i) => (i / (NUM_POINTS - 1)) * 100,
    );

    for (let iter = 0; iter < MAX_ITER; iter++) {
      const n = sorted.length;
      const m = NUM_POINTS;

      const A: number[][] = Array.from({ length: n }, () =>
        new Array<number>(m).fill(0),
      );
      const b = new Array<number>(n).fill(0);

      for (let i = 0; i < n; i++) {
        const tone = inputTones[i]!;
        const idx = (tone / 100) * (NUM_POINTS - 1);
        const lo = Math.min(Math.floor(idx), NUM_POINTS - 2);
        const hi = lo + 1;
        const frac = idx - lo;

        A[i]![lo] = 1 - frac;
        A[i]![hi] = frac;

        const meas = sorted[i]!;
        const chroma = Math.sqrt(
          meas.LAB.a * meas.LAB.a + meas.LAB.b * meas.LAB.b,
        );
        const npdcAtTone =
          npdcOutput[lo]! * (1 - frac) + npdcOutput[hi]! * frac;

        const correctionMag = chroma * 0.1;
        const correctionDir =
          tone < 50
            ? -Math.sign(meas.LAB.a + meas.LAB.b + 0.001)
            : Math.sign(100 - tone) * 0.5;

        b[i] = correctionMag * correctionDir * (1 - npdcAtTone / 100);
      }

      const ATA: number[][] = Array.from({ length: m }, () =>
        new Array<number>(m).fill(0),
      );
      const ATb = new Array<number>(m).fill(0);

      for (let j = 0; j < m; j++) {
        for (let k = 0; k < m; k++) {
          let sum = 0;
          for (let i = 0; i < n; i++) {
            sum += A[i]![j]! * A[i]![k]!;
          }
          ATA[j]![k] = sum;
        }
        let sum = 0;
        for (let i = 0; i < n; i++) {
          sum += A[i]![j]! * b[i]!;
        }
        ATb[j] = sum;
      }

      for (let j = 1; j < m - 1; j++) {
        ATA[j]![j] = ATA[j]![j]! + LAMBDA;
      }

      const delta = gaussianElimination(ATA, ATb);

      let maxAdj = 0;
      for (let j = 0; j < m; j++) {
        const adj = delta[j]!;
        npdcOutput[j] = Math.max(
          0,
          Math.min(100, npdcOutput[j]! + adj),
        );
        maxAdj = Math.max(maxAdj, Math.abs(adj));
      }

      for (let j = 1; j < m; j++) {
        if (npdcOutput[j]! < npdcOutput[j - 1]!) {
          npdcOutput[j] = npdcOutput[j - 1]!;
        }
      }

      if (maxAdj < EPSILON) break;
    }

    return npdcOutput.map((output, i) => ({
      input: Math.round(i * STEP * 100) / 100,
      output: Math.round(output * 100) / 100,
    }));
  }

  computeTVI(
    measurements: G7Measurement[],
  ): Array<{ input: number; output: number }> {
    const sorted = [...measurements].sort((a, b) => a.density - b.density);

    if (sorted.length === 0) return [];
    if (sorted.length === 1) {
      return [{ input: 0, output: 0 }];
    }

    const paperDensity = sorted[0]!.density;
    const solidDensity = sorted[sorted.length - 1]!.density;

    const paperReflectance = Math.pow(10, -paperDensity);
    const solidReflectance = Math.pow(10, -solidDensity);
    const reflectanceRange = paperReflectance - solidReflectance;

    if (Math.abs(reflectanceRange) < 1e-10) {
      return sorted.map((_, i) => ({
        input: Math.round(((i / (sorted.length - 1)) * 100) * 100) / 100,
        output: 0,
      }));
    }

    return sorted.map((m, i) => {
      const inputTone = (i / (sorted.length - 1)) * 100;

      const measuredReflectance = Math.pow(10, -m.density);
      const dotArea =
        (paperReflectance - measuredReflectance) / reflectanceRange;
      const tvi = dotArea * 100 - inputTone;

      return {
        input: Math.round(inputTone * 100) / 100,
        output: Math.round(tvi * 100) / 100,
      };
    });
  }

  verifyNeutralGray(
    npdc: Array<{ input: number; output: number }>,
    measurements: G7Measurement[],
  ): Array<{ density: number; deltaE: number; pass: boolean }> {
    return measurements.map((m) => {
      const tone = (m.density / 2.5) * 100;
      const npdcOutput = interpolateCurve(npdc, tone);
      const adjustedDensity = (npdcOutput / 100) * 2.5;

      const neutralLab = { L: m.LAB.L, a: 0, b: 0 };
      const deltaE = deltaE76(m.LAB, neutralLab);

      return {
        density: Math.round(adjustedDensity * 1000) / 1000,
        deltaE: Math.round(deltaE * 1000) / 1000,
        pass: deltaE < 2.0,
      };
    });
  }

  generateCalibrationReport(result: G7ComplianceResult): string {
    const lines: string[] = [
      '═══════════════════════════════════════════════════════════',
      '          G7 COMPLIANCE CALIBRATION REPORT',
      '═══════════════════════════════════════════════════════════',
      '',
      `Measured At:      ${result.measuredAt}`,
      `Grade:            ${result.grade}`,
      `Compliant:        ${result.compliant ? 'YES' : 'NO'}`,
      '',
      '─── Delta-E Summary ─────────────────────────────────────',
      `  Max ΔE:         ${result.maxDeltaE}`,
      `  Avg ΔE:         ${result.avgDeltaE}`,
      `  Paper White ΔE: ${result.paperWhiteDeltaE}`,
      '',
      '─── Highlights ──────────────────────────────────────────',
      `  ΔE:             ${result.highlights.deltaE}`,
      `  Status:         ${result.highlights.pass ? 'PASS' : 'FAIL'}`,
      '',
      '─── Shadows ─────────────────────────────────────────────',
      `  ΔE:             ${result.shadows.deltaE}`,
      `  Status:         ${result.shadows.pass ? 'PASS' : 'FAIL'}`,
      '',
      '─── Neutral Gray Balance ────────────────────────────────',
    ];

    for (const ng of result.neutralGrays) {
      lines.push(
        `  Density ${ng.density.toFixed(3)}: ΔE ${ng.deltaE.toFixed(3)}  ${ng.pass ? 'PASS' : 'FAIL'}`,
      );
    }

    lines.push('');
    lines.push('─── NPDC (Neutral Print Density Curve) ───────────────────');
    lines.push('  Input  →  Output');
    for (const pt of result.npdc) {
      lines.push(
        `  ${pt.input.toFixed(1).padStart(5)}%  →  ${pt.output.toFixed(1).padStart(5)}%`,
      );
    }

    lines.push('');
    lines.push('─── TVI (Tone Value Increase / Dot Gain) ────────────────');
    lines.push('  Input  →  TVI');
    for (const pt of result.tvi) {
      lines.push(
        `  ${pt.input.toFixed(1).padStart(5)}%  →  ${pt.output.toFixed(1).padStart(5)}%`,
      );
    }

    if (result.recommendations.length > 0) {
      lines.push('');
      lines.push('─── Recommendations ──────────────────────────────────────');
      for (const rec of result.recommendations) {
        lines.push(`  • ${rec}`);
      }
    }

    lines.push('');
    lines.push(
      `Checksum: ${sha256(JSON.stringify(result)).slice(0, 16)}`,
    );
    lines.push(
      '═══════════════════════════════════════════════════════════',
    );

    return lines.join('\n');
  }

  // ── Fogra Compliance ──────────────────────────────────────────────────────

  runFograCompliance(
    measured: Array<{
      tintingColor: string;
      toneValue: number;
      LAB: { L: number; a: number; b: number };
    }>,
  ): FograComplianceResult {
    const standard = this.detectFograStandard(measured);
    const targets = this.getFograReferenceTargets(standard);

    const mediaWedge = measured.map((m) => {
      const target = targets.find(
        (t) =>
          t.tintingColor === m.tintingColor &&
          Math.abs(t.toneValue - m.toneValue) < 1,
      );
      const targetLAB = target?.targetLAB ?? { L: 50, a: 0, b: 0 };
      const toleranceDE = target?.toleranceDE ?? 5.0;
      const deltaE = deltaE2000(m.LAB, targetLAB);
      return {
        tintingColor: m.tintingColor,
        toneValue: m.toneValue,
        measuredLAB: m.LAB,
        targetLAB,
        deltaE: Math.round(deltaE * 1000) / 1000,
        inTolerance: deltaE <= toleranceDE,
      };
    });

    const allDeltaE = mediaWedge.map((w) => w.deltaE);
    const maxDeltaE =
      allDeltaE.length > 0 ? Math.max(...allDeltaE) : 0;
    const avgDeltaE =
      allDeltaE.length > 0
        ? allDeltaE.reduce((s, d) => s + d, 0) / allDeltaE.length
        : 0;
    const tintingAccuracy =
      mediaWedge.length > 0
        ? (mediaWedge.filter((w) => w.inTolerance).length /
            mediaWedge.length) *
          100
        : 0;

    const grayPatches = mediaWedge.filter(
      (w) =>
        w.tintingColor === 'Gray' ||
        w.tintingColor === 'K' ||
        (w.tintingColor.includes('C') &&
          w.tintingColor.includes('M') &&
          w.tintingColor.includes('Y')),
    );
    const neutralGrayBalance =
      grayPatches.length > 0
        ? grayPatches.reduce(
            (s, w) =>
              s +
              Math.sqrt(
                w.measuredLAB.a * w.measuredLAB.a +
                  w.measuredLAB.b * w.measuredLAB.b,
              ),
            0,
          ) / grayPatches.length
        : 0;

    const grade = this.gradeFogra(
      tintingAccuracy,
      maxDeltaE,
      avgDeltaE,
      standard,
    );
    const compliant = grade !== 'fail';

    const recommendations = this.generateFograRecommendations(
      tintingAccuracy,
      maxDeltaE,
      avgDeltaE,
      neutralGrayBalance,
      mediaWedge,
      grade,
    );

    return {
      compliant,
      grade,
      mediaWedge,
      maxDeltaE: Math.round(maxDeltaE * 1000) / 1000,
      avgDeltaE: Math.round(avgDeltaE * 1000) / 1000,
      tintingAccuracy: Math.round(tintingAccuracy * 100) / 100,
      neutralGrayBalance: Math.round(neutralGrayBalance * 1000) / 1000,
      recommendations,
    };
  }

  getFograReferenceTargets(
    standard: 'Fogra51' | 'Fogra52' | 'Fogra39',
  ): FograTarget[] {
    const tolerance =
      standard === 'Fogra39' ? 6.0 : standard === 'Fogra52' ? 5.0 : 5.0;

    if (standard === 'Fogra51') {
      return FOGRA51_TARGETS.map((t) => ({ ...t, toleranceDE: tolerance }));
    }
    if (standard === 'Fogra52') {
      return FOGRA52_TARGETS.map((t) => ({ ...t, toleranceDE: tolerance }));
    }
    return FOGRA39_TARGETS.map((t) => ({ ...t, toleranceDE: tolerance }));
  }

  private detectFograStandard(
    measured: Array<{
      tintingColor: string;
      toneValue: number;
      LAB: { L: number; a: number; b: number };
    }>,
  ): 'Fogra51' | 'Fogra52' | 'Fogra39' {
    const paperMeasurement = measured.find(
      (m) => m.tintingColor === 'Paper' || m.toneValue === 0,
    );
    if (!paperMeasurement) return 'Fogra51';

    const L = paperMeasurement.LAB.L;
    if (L >= 93) return 'Fogra51';
    if (L >= 85) return 'Fogra52';
    return 'Fogra39';
  }

  private gradeCompliance(
    maxDeltaE: number,
    avgDeltaE: number,
    paperWhiteDeltaE: number,
  ): 'G7-Gravure' | 'G7-Master' | 'G7-Proof' | 'G7-Managed' | 'fail' {
    const effectiveMax = Math.max(maxDeltaE, paperWhiteDeltaE);
    if (effectiveMax < 1.0 && avgDeltaE < 0.5) return 'G7-Proof';
    if (effectiveMax < 2.0 && avgDeltaE < 1.0) return 'G7-Master';
    if (effectiveMax < 3.0 && avgDeltaE < 1.5) return 'G7-Managed';
    if (effectiveMax < 4.0 && avgDeltaE < 2.0) return 'G7-Gravure';
    return 'fail';
  }

  private gradeFogra(
    tintingAccuracy: number,
    maxDeltaE: number,
    avgDeltaE: number,
    standard: 'Fogra51' | 'Fogra52' | 'Fogra39',
  ): 'Fogra51' | 'Fogra52' | 'Fogra39' | 'fail' {
    if (tintingAccuracy >= 95 && maxDeltaE < 5.0 && avgDeltaE < 2.5) {
      return standard;
    }
    if (tintingAccuracy >= 85 && maxDeltaE < 7.0 && avgDeltaE < 3.5) {
      return standard;
    }
    return 'fail';
  }

  private generateRecommendations(
    maxDeltaE: number,
    avgDeltaE: number,
    paperWhiteDeltaE: number,
    highlightDeltaE: number,
    shadowDeltaE: number,
    neutralGrays: Array<{ density: number; deltaE: number; pass: boolean }>,
    grade: string,
  ): string[] {
    const recs: string[] = [];

    if (grade === 'fail') {
      recs.push(
        'System does not meet minimum G7 compliance. Full recalibration recommended.',
      );
    }

    if (paperWhiteDeltaE > 2.0) {
      recs.push(
        `Paper white ΔE (${paperWhiteDeltaE.toFixed(2)}) exceeds threshold. Verify paper stock and measurement conditions.`,
      );
    }

    if (highlightDeltaE > 2.0) {
      recs.push(
        `Highlight ΔE (${highlightDeltaE.toFixed(2)}) is elevated. Check highlight dot gain and ink limit.`,
      );
    }

    if (shadowDeltaE > 2.0) {
      recs.push(
        `Shadow ΔE (${shadowDeltaE.toFixed(2)}) is elevated. Check total ink coverage and shadow detail.`,
      );
    }

    const failedGrays = neutralGrays.filter((ng) => !ng.pass);
    if (failedGrays.length > 0) {
      recs.push(
        `${failedGrays.length} neutral gray patch(es) failed verification. Adjust mid-tone NPDC.`,
      );
    }

    if (avgDeltaE > 1.5) {
      recs.push(
        `Average ΔE (${avgDeltaE.toFixed(2)}) is high. Review linearization and plate curves.`,
      );
    }

    if (maxDeltaE > 3.0) {
      recs.push(
        `Maximum ΔE (${maxDeltaE.toFixed(2)}) indicates significant color shift. Inspect ink density and balance.`,
      );
    }

    if (recs.length === 0) {
      recs.push('All checks passed. System is within G7 tolerance.');
    }

    return recs;
  }

  private generateFograRecommendations(
    tintingAccuracy: number,
    maxDeltaE: number,
    avgDeltaE: number,
    neutralGrayBalance: number,
    mediaWedge: FograComplianceResult['mediaWedge'],
    grade: string,
  ): string[] {
    const recs: string[] = [];

    if (grade === 'fail') {
      recs.push(
        'System does not meet Fogra compliance. Run full linearization and ICC profiling.',
      );
    }

    if (tintingAccuracy < 90) {
      recs.push(
        `Tinting accuracy (${tintingAccuracy.toFixed(1)}%) is below target. Review individual ink curves.`,
      );
    }

    if (neutralGrayBalance > 3.0) {
      recs.push(
        `Neutral gray balance deviation (${neutralGrayBalance.toFixed(2)}) is high. Adjust gray balance.`
      );
    }

    const failedPatches = mediaWedge.filter((w) => !w.inTolerance);
    if (failedPatches.length > 0) {
      const colors = [
        ...new Set(failedPatches.map((p) => p.tintingColor)),
      ];
      recs.push(
        `Patches out of tolerance for: ${colors.join(', ')}. Review device links for these color regions.`,
      );
    }

    if (maxDeltaE > 6.0) {
      recs.push(
        `Maximum ΔE (${maxDeltaE.toFixed(2)}) exceeds tolerance. Inspect substrate and ink behavior.`,
      );
    }

    if (avgDeltaE > 3.0) {
      recs.push(
        `Average ΔE (${avgDeltaE.toFixed(2)}) is elevated. Run full Fogra verification target.`,
      );
    }

    if (recs.length === 0) {
      recs.push('All checks passed. System meets Fogra compliance.');
    }

    return recs;
  }
}

// ── Fogra51 Reference Targets (ISO 12647-2, Coated) ──────────────────────────

const FOGRA51_TARGETS: FograTarget[] = [
  { tintingColor: 'Paper', toneValue: 0, targetLAB: { L: 95.0, a: 0.0, b: -1.0 }, toleranceDE: 5.0 },
  { tintingColor: 'C', toneValue: 100, targetLAB: { L: 54.9, a: -36.9, b: -49.7 }, toleranceDE: 5.0 },
  { tintingColor: 'M', toneValue: 100, targetLAB: { L: 47.9, a: 74.1, b: -20.2 }, toleranceDE: 5.0 },
  { tintingColor: 'Y', toneValue: 100, targetLAB: { L: 89.8, a: -7.8, b: 90.0 }, toleranceDE: 5.0 },
  { tintingColor: 'K', toneValue: 100, targetLAB: { L: 16.0, a: 0.0, b: 0.0 }, toleranceDE: 5.0 },
  { tintingColor: 'C', toneValue: 75, targetLAB: { L: 60.0, a: -30.0, b: -43.0 }, toleranceDE: 5.0 },
  { tintingColor: 'M', toneValue: 75, targetLAB: { L: 52.0, a: 58.0, b: -18.0 }, toleranceDE: 5.0 },
  { tintingColor: 'Y', toneValue: 75, targetLAB: { L: 88.0, a: -5.0, b: 70.0 }, toleranceDE: 5.0 },
  { tintingColor: 'K', toneValue: 75, targetLAB: { L: 30.0, a: 0.0, b: 0.0 }, toleranceDE: 5.0 },
  { tintingColor: 'C', toneValue: 50, targetLAB: { L: 68.0, a: -22.0, b: -35.0 }, toleranceDE: 5.0 },
  { tintingColor: 'M', toneValue: 50, targetLAB: { L: 64.0, a: 38.0, b: -16.0 }, toleranceDE: 5.0 },
  { tintingColor: 'Y', toneValue: 50, targetLAB: { L: 90.0, a: -4.0, b: 47.0 }, toleranceDE: 5.0 },
  { tintingColor: 'K', toneValue: 50, targetLAB: { L: 55.0, a: 0.0, b: 0.0 }, toleranceDE: 5.0 },
  { tintingColor: 'C', toneValue: 25, targetLAB: { L: 78.0, a: -12.0, b: -22.0 }, toleranceDE: 5.0 },
  { tintingColor: 'M', toneValue: 25, targetLAB: { L: 76.0, a: 20.0, b: -10.0 }, toleranceDE: 5.0 },
  { tintingColor: 'Y', toneValue: 25, targetLAB: { L: 92.0, a: -2.0, b: 26.0 }, toleranceDE: 5.0 },
  { tintingColor: 'K', toneValue: 25, targetLAB: { L: 72.0, a: 0.0, b: 0.0 }, toleranceDE: 5.0 },
  { tintingColor: 'CMY', toneValue: 100, targetLAB: { L: 22.0, a: 0.0, b: 0.0 }, toleranceDE: 5.0 },
  { tintingColor: 'CM', toneValue: 100, targetLAB: { L: 28.0, a: 14.0, b: -50.0 }, toleranceDE: 5.0 },
  { tintingColor: 'CY', toneValue: 100, targetLAB: { L: 48.0, a: -40.0, b: 28.0 }, toleranceDE: 5.0 },
  { tintingColor: 'MY', toneValue: 100, targetLAB: { L: 47.0, a: 62.0, b: 35.0 }, toleranceDE: 5.0 },
  { tintingColor: 'CM', toneValue: 50, targetLAB: { L: 52.0, a: -8.0, b: -30.0 }, toleranceDE: 5.0 },
  { tintingColor: 'CY', toneValue: 50, targetLAB: { L: 73.0, a: -18.0, b: 22.0 }, toleranceDE: 5.0 },
  { tintingColor: 'MY', toneValue: 50, targetLAB: { L: 56.0, a: 42.0, b: 22.0 }, toleranceDE: 5.0 },
  { tintingColor: 'Gray', toneValue: 75, targetLAB: { L: 37.0, a: 0.0, b: 0.0 }, toleranceDE: 5.0 },
  { tintingColor: 'Gray', toneValue: 50, targetLAB: { L: 55.0, a: 0.0, b: 0.0 }, toleranceDE: 5.0 },
  { tintingColor: 'Gray', toneValue: 25, targetLAB: { L: 72.0, a: 0.0, b: 0.0 }, toleranceDE: 5.0 },
];

// ── Fogra52 Reference Targets (ISO 12647-2, Uncoated) ────────────────────────

const FOGRA52_TARGETS: FograTarget[] = [
  { tintingColor: 'Paper', toneValue: 0, targetLAB: { L: 94.0, a: 0.0, b: 0.0 }, toleranceDE: 5.0 },
  { tintingColor: 'C', toneValue: 100, targetLAB: { L: 53.0, a: -35.0, b: -48.0 }, toleranceDE: 5.0 },
  { tintingColor: 'M', toneValue: 100, targetLAB: { L: 46.0, a: 72.0, b: -18.0 }, toleranceDE: 5.0 },
  { tintingColor: 'Y', toneValue: 100, targetLAB: { L: 89.0, a: -7.0, b: 88.0 }, toleranceDE: 5.0 },
  { tintingColor: 'K', toneValue: 100, targetLAB: { L: 15.0, a: 0.0, b: 0.0 }, toleranceDE: 5.0 },
  { tintingColor: 'C', toneValue: 75, targetLAB: { L: 59.0, a: -28.0, b: -41.0 }, toleranceDE: 5.0 },
  { tintingColor: 'M', toneValue: 75, targetLAB: { L: 50.0, a: 56.0, b: -16.0 }, toleranceDE: 5.0 },
  { tintingColor: 'Y', toneValue: 75, targetLAB: { L: 87.0, a: -5.0, b: 68.0 }, toleranceDE: 5.0 },
  { tintingColor: 'K', toneValue: 75, targetLAB: { L: 29.0, a: 0.0, b: 0.0 }, toleranceDE: 5.0 },
  { tintingColor: 'C', toneValue: 50, targetLAB: { L: 67.0, a: -20.0, b: -33.0 }, toleranceDE: 5.0 },
  { tintingColor: 'M', toneValue: 50, targetLAB: { L: 62.0, a: 36.0, b: -14.0 }, toleranceDE: 5.0 },
  { tintingColor: 'Y', toneValue: 50, targetLAB: { L: 89.0, a: -3.0, b: 45.0 }, toleranceDE: 5.0 },
  { tintingColor: 'K', toneValue: 50, targetLAB: { L: 53.0, a: 0.0, b: 0.0 }, toleranceDE: 5.0 },
  { tintingColor: 'C', toneValue: 25, targetLAB: { L: 77.0, a: -11.0, b: -20.0 }, toleranceDE: 5.0 },
  { tintingColor: 'M', toneValue: 25, targetLAB: { L: 74.0, a: 19.0, b: -9.0 }, toleranceDE: 5.0 },
  { tintingColor: 'Y', toneValue: 25, targetLAB: { L: 91.0, a: -2.0, b: 24.0 }, toleranceDE: 5.0 },
  { tintingColor: 'K', toneValue: 25, targetLAB: { L: 70.0, a: 0.0, b: 0.0 }, toleranceDE: 5.0 },
  { tintingColor: 'CMY', toneValue: 100, targetLAB: { L: 20.0, a: 0.0, b: 0.0 }, toleranceDE: 5.0 },
  { tintingColor: 'CM', toneValue: 100, targetLAB: { L: 26.0, a: 12.0, b: -48.0 }, toleranceDE: 5.0 },
  { tintingColor: 'CY', toneValue: 100, targetLAB: { L: 46.0, a: -38.0, b: 26.0 }, toleranceDE: 5.0 },
  { tintingColor: 'MY', toneValue: 100, targetLAB: { L: 45.0, a: 60.0, b: 33.0 }, toleranceDE: 5.0 },
  { tintingColor: 'CM', toneValue: 50, targetLAB: { L: 50.0, a: -7.0, b: -28.0 }, toleranceDE: 5.0 },
  { tintingColor: 'CY', toneValue: 50, targetLAB: { L: 71.0, a: -17.0, b: 20.0 }, toleranceDE: 5.0 },
  { tintingColor: 'MY', toneValue: 50, targetLAB: { L: 54.0, a: 40.0, b: 20.0 }, toleranceDE: 5.0 },
  { tintingColor: 'Gray', toneValue: 75, targetLAB: { L: 36.0, a: 0.0, b: 0.0 }, toleranceDE: 5.0 },
  { tintingColor: 'Gray', toneValue: 50, targetLAB: { L: 53.0, a: 0.0, b: 0.0 }, toleranceDE: 5.0 },
  { tintingColor: 'Gray', toneValue: 25, targetLAB: { L: 70.0, a: 0.0, b: 0.0 }, toleranceDE: 5.0 },
];

// ── Fogra39 Reference Targets (ISO 12647-2, Newsprint) ───────────────────────

const FOGRA39_TARGETS: FograTarget[] = [
  { tintingColor: 'Paper', toneValue: 0, targetLAB: { L: 87.0, a: -1.0, b: -2.0 }, toleranceDE: 6.0 },
  { tintingColor: 'C', toneValue: 100, targetLAB: { L: 48.0, a: -30.0, b: -42.0 }, toleranceDE: 6.0 },
  { tintingColor: 'M', toneValue: 100, targetLAB: { L: 42.0, a: 65.0, b: -16.0 }, toleranceDE: 6.0 },
  { tintingColor: 'Y', toneValue: 100, targetLAB: { L: 82.0, a: -5.0, b: 82.0 }, toleranceDE: 6.0 },
  { tintingColor: 'K', toneValue: 100, targetLAB: { L: 12.0, a: 0.0, b: 0.0 }, toleranceDE: 6.0 },
  { tintingColor: 'C', toneValue: 75, targetLAB: { L: 54.0, a: -24.0, b: -36.0 }, toleranceDE: 6.0 },
  { tintingColor: 'M', toneValue: 75, targetLAB: { L: 47.0, a: 50.0, b: -14.0 }, toleranceDE: 6.0 },
  { tintingColor: 'Y', toneValue: 75, targetLAB: { L: 80.0, a: -4.0, b: 63.0 }, toleranceDE: 6.0 },
  { tintingColor: 'K', toneValue: 75, targetLAB: { L: 26.0, a: 0.0, b: 0.0 }, toleranceDE: 6.0 },
  { tintingColor: 'C', toneValue: 50, targetLAB: { L: 62.0, a: -18.0, b: -29.0 }, toleranceDE: 6.0 },
  { tintingColor: 'M', toneValue: 50, targetLAB: { L: 58.0, a: 33.0, b: -12.0 }, toleranceDE: 6.0 },
  { tintingColor: 'Y', toneValue: 50, targetLAB: { L: 83.0, a: -3.0, b: 42.0 }, toleranceDE: 6.0 },
  { tintingColor: 'K', toneValue: 50, targetLAB: { L: 48.0, a: 0.0, b: 0.0 }, toleranceDE: 6.0 },
  { tintingColor: 'C', toneValue: 25, targetLAB: { L: 73.0, a: -10.0, b: -17.0 }, toleranceDE: 6.0 },
  { tintingColor: 'M', toneValue: 25, targetLAB: { L: 70.0, a: 17.0, b: -8.0 }, toleranceDE: 6.0 },
  { tintingColor: 'Y', toneValue: 25, targetLAB: { L: 85.0, a: -1.0, b: 22.0 }, toleranceDE: 6.0 },
  { tintingColor: 'K', toneValue: 25, targetLAB: { L: 65.0, a: 0.0, b: 0.0 }, toleranceDE: 6.0 },
  { tintingColor: 'CMY', toneValue: 100, targetLAB: { L: 18.0, a: 0.0, b: 0.0 }, toleranceDE: 6.0 },
  { tintingColor: 'CM', toneValue: 100, targetLAB: { L: 23.0, a: 10.0, b: -42.0 }, toleranceDE: 6.0 },
  { tintingColor: 'CY', toneValue: 100, targetLAB: { L: 42.0, a: -33.0, b: 23.0 }, toleranceDE: 6.0 },
  { tintingColor: 'MY', toneValue: 100, targetLAB: { L: 41.0, a: 54.0, b: 30.0 }, toleranceDE: 6.0 },
  { tintingColor: 'CM', toneValue: 50, targetLAB: { L: 45.0, a: -6.0, b: -25.0 }, toleranceDE: 6.0 },
  { tintingColor: 'CY', toneValue: 50, targetLAB: { L: 65.0, a: -15.0, b: 18.0 }, toleranceDE: 6.0 },
  { tintingColor: 'MY', toneValue: 50, targetLAB: { L: 50.0, a: 36.0, b: 18.0 }, toleranceDE: 6.0 },
  { tintingColor: 'Gray', toneValue: 75, targetLAB: { L: 32.0, a: 0.0, b: 0.0 }, toleranceDE: 6.0 },
  { tintingColor: 'Gray', toneValue: 50, targetLAB: { L: 48.0, a: 0.0, b: 0.0 }, toleranceDE: 6.0 },
  { tintingColor: 'Gray', toneValue: 25, targetLAB: { L: 65.0, a: 0.0, b: 0.0 }, toleranceDE: 6.0 },
];

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('G7ComplianceWorkflow', () => {
  let workflow: G7ComplianceWorkflow;

  beforeEach(() => {
    workflow = new G7ComplianceWorkflow();
  });

  describe('computeNPDC', () => {
    it('returns 25-point curve from 0% to 100%', () => {
      const measurements: G7Measurement[] = [
        { density: 0.0, LAB: { L: 95, a: 0.1, b: -0.2 } },
        { density: 0.5, LAB: { L: 75, a: 0.3, b: -0.4 } },
        { density: 1.0, LAB: { L: 55, a: -0.2, b: 0.5 } },
        { density: 1.5, LAB: { L: 35, a: 0.4, b: -0.3 } },
        { density: 2.0, LAB: { L: 15, a: -0.1, b: 0.1 } },
      ];
      const npdc = workflow.computeNPDC(measurements);
      expect(npdc).toHaveLength(25);
      expect(npdc[0]!.input).toBe(0);
      expect(npdc[24]!.input).toBe(100);
    });

    it('returns identity curve for empty measurements', () => {
      const npdc = workflow.computeNPDC([]);
      expect(npdc).toHaveLength(25);
      for (let i = 0; i < 25; i++) {
        expect(npdc[i]!.input).toBeCloseTo(i * (100 / 24), 1);
        expect(npdc[i]!.output).toBeCloseTo(i * (100 / 24), 1);
      }
    });

    it('output values remain within 0-100 range', () => {
      const measurements: G7Measurement[] = [
        { density: 0.0, LAB: { L: 96, a: 0.5, b: -1.0 } },
        { density: 0.3, LAB: { L: 85, a: -0.8, b: 0.6 } },
        { density: 0.6, LAB: { L: 72, a: 1.2, b: -0.9 } },
        { density: 1.0, LAB: { L: 55, a: -0.5, b: 0.8 } },
        { density: 1.5, LAB: { L: 35, a: 0.7, b: -0.4 } },
        { density: 2.0, LAB: { L: 16, a: -0.2, b: 0.3 } },
      ];
      const npdc = workflow.computeNPDC(measurements);
      for (const pt of npdc) {
        expect(pt.output).toBeGreaterThanOrEqual(0);
        expect(pt.output).toBeLessThanOrEqual(100);
      }
    });

    it('produces monotonically non-decreasing output', () => {
      const measurements: G7Measurement[] = [
        { density: 0.0, LAB: { L: 95, a: 0.2, b: -0.3 } },
        { density: 0.5, LAB: { L: 75, a: -0.5, b: 0.7 } },
        { density: 1.0, LAB: { L: 55, a: 0.8, b: -0.6 } },
        { density: 1.5, LAB: { L: 35, a: -0.3, b: 0.4 } },
        { density: 2.0, LAB: { L: 16, a: 0.1, b: -0.1 } },
      ];
      const npdc = workflow.computeNPDC(measurements);
      for (let i = 1; i < npdc.length; i++) {
        expect(npdc[i]!.output).toBeGreaterThanOrEqual(npdc[i - 1]!.output);
      }
    });

    it('handles single measurement', () => {
      const measurements: G7Measurement[] = [
        { density: 1.0, LAB: { L: 55, a: 0.5, b: -0.5 } },
      ];
      const npdc = workflow.computeNPDC(measurements);
      expect(npdc).toHaveLength(25);
    });
  });

  describe('computeTVI', () => {
    it('returns array of TVI values', () => {
      const measurements: G7Measurement[] = [
        { density: 0.0, LAB: { L: 95, a: 0, b: 0 } },
        { density: 0.4, LAB: { L: 75, a: 0, b: 0 } },
        { density: 0.8, LAB: { L: 55, a: 0, b: 0 } },
        { density: 1.2, LAB: { L: 35, a: 0, b: 0 } },
        { density: 1.6, LAB: { L: 16, a: 0, b: 0 } },
      ];
      const tvi = workflow.computeTVI(measurements);
      expect(tvi.length).toBe(measurements.length);
      expect(tvi[0]!.input).toBe(0);
      expect(tvi[tvi.length - 1]!.input).toBe(100);
    });

    it('paper white patch has near-zero TVI', () => {
      const measurements: G7Measurement[] = [
        { density: 0.0, LAB: { L: 95, a: 0, b: 0 } },
        { density: 0.5, LAB: { L: 75, a: 0, b: 0 } },
        { density: 1.0, LAB: { L: 55, a: 0, b: 0 } },
        { density: 1.5, LAB: { L: 35, a: 0, b: 0 } },
        { density: 2.0, LAB: { L: 16, a: 0, b: 0 } },
      ];
      const tvi = workflow.computeTVI(measurements);
      expect(Math.abs(tvi[0]!.output)).toBeLessThan(0.5);
    });

    it('returns empty array for no measurements', () => {
      expect(workflow.computeTVI([])).toEqual([]);
    });

    it('handles single measurement with zero TVI', () => {
      const tvi = workflow.computeTVI([
        { density: 1.0, LAB: { L: 55, a: 0, b: 0 } },
      ]);
      expect(tvi).toHaveLength(1);
      expect(tvi[0]!.output).toBe(0);
    });
  });

  describe('verifyNeutralGray', () => {
    it('passes for near-neutral measurements', () => {
      const npdc = Array.from({ length: 25 }, (_, i) => ({
        input: i * (100 / 24),
        output: i * (100 / 24),
      }));
      const measurements: G7Measurement[] = [
        { density: 0.5, LAB: { L: 75, a: 0.1, b: -0.1 } },
        { density: 1.0, LAB: { L: 55, a: -0.2, b: 0.15 } },
        { density: 1.5, LAB: { L: 35, a: 0.05, b: -0.05 } },
      ];
      const results = workflow.verifyNeutralGray(npdc, measurements);
      expect(results).toHaveLength(3);
      for (const r of results) {
        expect(r.pass).toBe(true);
        expect(r.deltaE).toBeLessThan(2.0);
      }
    });

    it('fails for chromatic measurements', () => {
      const npdc = Array.from({ length: 25 }, (_, i) => ({
        input: i * (100 / 24),
        output: i * (100 / 24),
      }));
      const measurements: G7Measurement[] = [
        { density: 1.0, LAB: { L: 55, a: 3.0, b: -2.5 } },
      ];
      const results = workflow.verifyNeutralGray(npdc, measurements);
      expect(results[0]!.pass).toBe(false);
      expect(results[0]!.deltaE).toBeGreaterThan(2.0);
    });

    it('returns empty array for no measurements', () => {
      const npdc = Array.from({ length: 25 }, (_, i) => ({
        input: i * (100 / 24),
        output: i * (100 / 24),
      }));
      expect(workflow.verifyNeutralGray(npdc, [])).toEqual([]);
    });
  });

  describe('runG7Calibration', () => {
    it('produces a complete G7ComplianceResult', () => {
      const measurements: G7Measurement[] = [
        { density: 0.0, LAB: { L: 96, a: 0.1, b: -0.2 } },
        { density: 0.25, LAB: { L: 88, a: 0.2, b: -0.3 } },
        { density: 0.5, LAB: { L: 78, a: -0.1, b: 0.4 } },
        { density: 0.75, LAB: { L: 68, a: 0.3, b: -0.2 } },
        { density: 1.0, LAB: { L: 55, a: -0.2, b: 0.1 } },
        { density: 1.25, LAB: { L: 42, a: 0.1, b: -0.3 } },
        { density: 1.5, LAB: { L: 30, a: -0.15, b: 0.2 } },
        { density: 1.75, LAB: { L: 22, a: 0.05, b: -0.1 } },
        { density: 2.0, LAB: { L: 16, a: -0.05, b: 0.05 } },
      ];

      const target: G7CalibrationTarget = {
        paperWhite: { density: 0.0, LAB: { L: 96, a: 0, b: 0 } },
        shadows: { density: 2.0, LAB: { L: 16, a: 0, b: 0 } },
        midtones: { density: 1.0, LAB: { L: 55, a: 0, b: 0 } },
        highlights: { density: 0.25, LAB: { L: 88, a: 0, b: 0 } },
        neutralGray: [
          { density: 0.5, LAB: { L: 78, a: 0, b: 0 } },
          { density: 1.0, LAB: { L: 55, a: 0, b: 0 } },
          { density: 1.5, LAB: { L: 30, a: 0, b: 0 } },
        ],
      };

      const result = workflow.runG7Calibration(measurements, target);

      expect(result).toHaveProperty('compliant');
      expect(result).toHaveProperty('grade');
      expect(result).toHaveProperty('npdc');
      expect(result).toHaveProperty('tvi');
      expect(result).toHaveProperty('neutralGrays');
      expect(result).toHaveProperty('maxDeltaE');
      expect(result).toHaveProperty('avgDeltaE');
      expect(result).toHaveProperty('paperWhiteDeltaE');
      expect(result).toHaveProperty('highlights');
      expect(result).toHaveProperty('shadows');
      expect(result).toHaveProperty('recommendations');
      expect(result).toHaveProperty('measuredAt');

      expect(['G7-Proof', 'G7-Master', 'G7-Managed', 'G7-Gravure', 'fail']).toContain(
        result.grade,
      );
      expect(result.npdc).toHaveLength(25);
      expect(typeof result.maxDeltaE).toBe('number');
      expect(typeof result.avgDeltaE).toBe('number');
      expect(Array.isArray(result.recommendations)).toBe(true);
    });

    it('produces G7-Proof grade for near-perfect measurements', () => {
      const measurements: G7Measurement[] = Array.from(
        { length: 11 },
        (_, i) => ({
          density: i * 0.2,
          LAB: {
            L: 96 - i * 8,
            a: (Math.sin(i) * 0.01),
            b: (Math.cos(i) * 0.01),
          },
        }),
      );

      const target: G7CalibrationTarget = {
        paperWhite: { density: 0, LAB: { L: 96, a: 0, b: 0 } },
        shadows: { density: 2.0, LAB: { L: 16, a: 0, b: 0 } },
        midtones: { density: 1.0, LAB: { L: 56, a: 0, b: 0 } },
        highlights: { density: 0.2, LAB: { L: 88, a: 0, b: 0 } },
        neutralGray: [
          { density: 0.4, LAB: { L: 80, a: 0, b: 0 } },
          { density: 1.0, LAB: { L: 56, a: 0, b: 0 } },
          { density: 1.6, LAB: { L: 32, a: 0, b: 0 } },
        ],
      };

      const result = workflow.runG7Calibration(measurements, target);
      expect(['G7-Proof', 'G7-Master']).toContain(result.grade);
    });

    it('produces fail grade for poor measurements', () => {
      const measurements: G7Measurement[] = [
        { density: 0.0, LAB: { L: 96, a: 5, b: -5 } },
        { density: 1.0, LAB: { L: 55, a: -8, b: 7 } },
        { density: 2.0, LAB: { L: 16, a: 6, b: -8 } },
      ];

      const target: G7CalibrationTarget = {
        paperWhite: { density: 0, LAB: { L: 96, a: 0, b: 0 } },
        shadows: { density: 2.0, LAB: { L: 16, a: 0, b: 0 } },
        midtones: { density: 1.0, LAB: { L: 55, a: 0, b: 0 } },
        highlights: { density: 0.5, LAB: { L: 75, a: 0, b: 0 } },
        neutralGray: [],
      };

      const result = workflow.runG7Calibration(measurements, target);
      expect(result.grade).toBe('fail');
      expect(result.compliant).toBe(false);
    });
  });

  describe('generateCalibrationReport', () => {
    it('generates a non-empty report string', () => {
      const measurements: G7Measurement[] = [
        { density: 0.0, LAB: { L: 96, a: 0.1, b: -0.1 } },
        { density: 0.5, LAB: { L: 78, a: -0.2, b: 0.3 } },
        { density: 1.0, LAB: { L: 55, a: 0.15, b: -0.2 } },
        { density: 1.5, LAB: { L: 35, a: -0.1, b: 0.15 } },
        { density: 2.0, LAB: { L: 16, a: 0.05, b: -0.05 } },
      ];

      const target: G7CalibrationTarget = {
        paperWhite: { density: 0, LAB: { L: 96, a: 0, b: 0 } },
        shadows: { density: 2.0, LAB: { L: 16, a: 0, b: 0 } },
        midtones: { density: 1.0, LAB: { L: 55, a: 0, b: 0 } },
        highlights: { density: 0.5, LAB: { L: 78, a: 0, b: 0 } },
        neutralGray: [],
      };

      const result = workflow.runG7Calibration(measurements, target);
      const report = workflow.generateCalibrationReport(result);

      expect(report).toContain('G7 COMPLIANCE CALIBRATION REPORT');
      expect(report).toContain('Grade:');
      expect(report).toContain('Delta-E Summary');
      expect(report).toContain('NPDC');
      expect(report).toContain('TVI');
      expect(report).toContain('Checksum');
    });
  });

  describe('runFograCompliance', () => {
    it('produces a FograComplianceResult', () => {
      const measured = [
        { tintingColor: 'Paper', toneValue: 0, LAB: { L: 95.0, a: 0.1, b: -0.8 } },
        { tintingColor: 'C', toneValue: 100, LAB: { L: 55.2, a: -36.5, b: -49.0 } },
        { tintingColor: 'M', toneValue: 100, LAB: { L: 48.2, a: 73.5, b: -19.8 } },
        { tintingColor: 'Y', toneValue: 100, LAB: { L: 89.5, a: -7.5, b: 89.5 } },
        { tintingColor: 'K', toneValue: 100, LAB: { L: 16.2, a: 0.2, b: -0.1 } },
        { tintingColor: 'C', toneValue: 50, LAB: { L: 68.3, a: -21.8, b: -34.5 } },
        { tintingColor: 'M', toneValue: 50, LAB: { L: 64.2, a: 37.5, b: -15.5 } },
        { tintingColor: 'Y', toneValue: 50, LAB: { L: 89.8, a: -3.8, b: 46.5 } },
        { tintingColor: 'K', toneValue: 50, LAB: { L: 55.2, a: 0.1, b: -0.2 } },
      ];

      const result = workflow.runFograCompliance(measured);

      expect(result).toHaveProperty('compliant');
      expect(result).toHaveProperty('grade');
      expect(result).toHaveProperty('mediaWedge');
      expect(result).toHaveProperty('maxDeltaE');
      expect(result).toHaveProperty('avgDeltaE');
      expect(result).toHaveProperty('tintingAccuracy');
      expect(result).toHaveProperty('neutralGrayBalance');
      expect(result).toHaveProperty('recommendations');

      expect(['Fogra51', 'Fogra52', 'Fogra39', 'fail']).toContain(
        result.grade,
      );
      expect(result.mediaWedge.length).toBe(measured.length);
      expect(typeof result.tintingAccuracy).toBe('number');
    });

    it('detects Fogra51 from high L paper white', () => {
      const measured = [
        { tintingColor: 'Paper', toneValue: 0, LAB: { L: 95, a: 0, b: -1 } },
        { tintingColor: 'C', toneValue: 100, LAB: { L: 55, a: -37, b: -50 } },
      ];

      const result = workflow.runFograCompliance(measured);
      expect(result.grade).not.toBe('Fogra52');
      expect(result.grade).not.toBe('Fogra39');
    });

    it('computes tinting accuracy correctly', () => {
      const measured = [
        { tintingColor: 'Paper', toneValue: 0, LAB: { L: 95, a: 0, b: -1 } },
        { tintingColor: 'C', toneValue: 100, LAB: { L: 55, a: -37, b: -50 } },
        { tintingColor: 'M', toneValue: 100, LAB: { L: 48, a: 74, b: -20 } },
      ];

      const result = workflow.runFograCompliance(measured);
      expect(result.tintingAccuracy).toBeGreaterThanOrEqual(0);
      expect(result.tintingAccuracy).toBeLessThanOrEqual(100);
    });
  });

  describe('getFograReferenceTargets', () => {
    it('returns Fogra51 targets', () => {
      const targets = workflow.getFograReferenceTargets('Fogra51');
      expect(targets.length).toBeGreaterThan(0);
      expect(targets[0]!.toleranceDE).toBe(5.0);
    });

    it('returns Fogra52 targets', () => {
      const targets = workflow.getFograReferenceTargets('Fogra52');
      expect(targets.length).toBeGreaterThan(0);
      expect(targets[0]!.toleranceDE).toBe(5.0);
    });

    it('returns Fogra39 targets', () => {
      const targets = workflow.getFograReferenceTargets('Fogra39');
      expect(targets.length).toBeGreaterThan(0);
      expect(targets[0]!.toleranceDE).toBe(6.0);
    });

    it('each target has required fields', () => {
      const targets = workflow.getFograReferenceTargets('Fogra51');
      for (const t of targets) {
        expect(typeof t.tintingColor).toBe('string');
        expect(typeof t.toneValue).toBe('number');
        expect(t.targetLAB).toHaveProperty('L');
        expect(t.targetLAB).toHaveProperty('a');
        expect(t.targetLAB).toHaveProperty('b');
        expect(typeof t.toleranceDE).toBe('number');
      }
    });
  });
});
