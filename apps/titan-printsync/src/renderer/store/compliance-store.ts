// ─────────────────────────────────────────────────────────────────────────────
// Titan PrintSync — Compliance Store
// G7 / Fogra / SWOP / GRACoL compliance certification workflow.
// ─────────────────────────────────────────────────────────────────────────────

import { create } from 'zustand';
import type { ComplianceStandard, ComplianceTarget, ComplianceSession, MeasurementPatch } from '../../shared/types.js';

// ── Built-in compliance targets ──────────────────────────────────────────────

const COMPLIANCE_TARGETS: ComplianceTarget[] = [
  {
    targetId: 'g7-ideall',
    standard: 'g7',
    name: 'G7 Ideal',
    description: 'GRACoL 2013 / G7 Master target for commercial printing',
    paperWhite: { l: 95.0, a: 0.0, b: 2.0 },
    maxTvi: 5.0,
    grayBalance: { aRange: 1.5, bRange: 1.5 },
    solidInkDensity: { cyan: 1.45, magenta: 1.40, yellow: 1.15, black: 1.70 },
    trapping: 0.5,
    overprintDotGain: 22,
    proofWhitePoint: { l: 95.0, a: 0.0, b: 2.0 },
    whitePointTolerance: 2.0,
  },
  {
    targetId: 'fogra39',
    standard: 'fogra39',
    name: 'Fogra39 (PSO Coated)',
    description: 'ISO 12647-2 coated paper printing condition',
    paperWhite: { l: 94.0, a: 0.0, b: 2.0 },
    maxTvi: 4.0,
    grayBalance: { aRange: 1.0, bRange: 1.5 },
    solidInkDensity: { cyan: 1.55, magenta: 1.25, yellow: 1.30, black: 1.80 },
    trapping: 0.0,
    overprintDotGain: 18,
    proofWhitePoint: { l: 94.0, a: 0.0, b: 2.0 },
    whitePointTolerance: 1.5,
  },
  {
    targetId: 'fogra51',
    standard: 'fogra51',
    name: 'Fogra51 (PSO Matte)',
    description: 'ISO 12647-2 matte paper printing condition',
    paperWhite: { l: 92.0, a: 0.0, b: 2.0 },
    maxTvi: 4.0,
    grayBalance: { aRange: 1.0, bRange: 1.5 },
    solidInkDensity: { cyan: 1.40, magenta: 1.15, yellow: 1.20, black: 1.70 },
    trapping: 0.0,
    overprintDotGain: 16,
    proofWhitePoint: { l: 92.0, a: 0.0, b: 2.0 },
    whitePointTolerance: 1.5,
  },
  {
    targetId: 'swop-web',
    standard: 'swop',
    name: 'SWOP (Web Offset)',
    description: 'Specifications for Web Offset Publications',
    paperWhite: { l: 91.0, a: 0.0, b: 3.0 },
    maxTvi: 8.0,
    grayBalance: { aRange: 2.0, bRange: 2.0 },
    solidInkDensity: { cyan: 1.30, magenta: 1.30, yellow: 1.00, black: 1.60 },
    trapping: 0.5,
    overprintDotGain: 20,
    proofWhitePoint: { l: 91.0, a: 0.0, b: 3.0 },
    whitePointTolerance: 3.0,
  },
  {
    targetId: 'gracol2013',
    standard: 'gracol',
    name: 'GRACoL 2013',
    description: 'General Requirements for Applications in Commercial Offset Lithography',
    paperWhite: { l: 95.0, a: 0.0, b: 2.0 },
    maxTvi: 5.0,
    grayBalance: { aRange: 1.5, bRange: 1.5 },
    solidInkDensity: { cyan: 1.45, magenta: 1.40, yellow: 1.15, black: 1.70 },
    trapping: 0.5,
    overprintDotGain: 22,
    proofWhitePoint: { l: 95.0, a: 0.0, b: 2.0 },
    whitePointTolerance: 2.0,
  },
];

// ── Standard IT8.7/4 calibration patches ─────────────────────────────────────

const IT8_7_4_PATCHES: MeasurementPatch[] = [
  // Paper white
  { patchId: 'pw', label: 'Paper White', expected: { l: 95.0, a: 0.0, b: 2.0 }, measured: null, density: null, deltaE: null, inGamut: true },
  // CMYK solids
  { patchId: 'c100', label: 'C 100%', expected: { l: 62.0, a: -30.0, b: -52.0 }, measured: null, density: null, deltaE: null, inGamut: true },
  { patchId: 'm100', label: 'M 100%', expected: { l: 48.0, a: 75.0, b: -6.0 }, measured: null, density: null, deltaE: null, inGamut: true },
  { patchId: 'y100', label: 'Y 100%', expected: { l: 89.0, a: -5.0, b: 90.0 }, measured: null, density: null, deltaE: null, inGamut: true },
  { patchId: 'k100', label: 'K 100%', expected: { l: 16.0, a: 0.0, b: 0.0 }, measured: null, density: null, deltaE: null, inGamut: true },
  // RGB secondaries
  { patchId: 'r100', label: 'R (M+Y)', expected: { l: 47.0, a: 63.0, b: 44.0 }, measured: null, density: null, deltaE: null, inGamut: true },
  { patchId: 'g100', label: 'G (C+Y)', expected: { l: 53.0, a: -42.0, b: 30.0 }, measured: null, density: null, deltaE: null, inGamut: true },
  { patchId: 'b100', label: 'B (C+M)', expected: { l: 26.0, a: 20.0, b: -52.0 }, measured: null, density: null, deltaE: null, inGamut: true },
  // Gray balance patches (neutral grays)
  { patchId: 'g25', label: 'Gray 25%', expected: { l: 75.0, a: 0.0, b: 0.0 }, measured: null, density: null, deltaE: null, inGamut: true },
  { patchId: 'g50', label: 'Gray 50%', expected: { l: 55.0, a: 0.0, b: 0.0 }, measured: null, density: null, deltaE: null, inGamut: true },
  { patchId: 'g75', label: 'Gray 75%', expected: { l: 35.0, a: 0.0, b: 0.0 }, measured: null, density: null, deltaE: null, inGamut: true },
  // TVI patches
  { patchId: 'tvi-c25', label: 'C 25% TVI', expected: { l: 78.0, a: -8.0, b: -14.0 }, measured: null, density: null, deltaE: null, inGamut: true },
  { patchId: 'tvi-m25', label: 'M 25% TVI', expected: { l: 70.0, a: 20.0, b: -2.0 }, measured: null, density: null, deltaE: null, inGamut: true },
  { patchId: 'tvi-y25', label: 'Y 25% TVI', expected: { l: 84.0, a: -2.0, b: 25.0 }, measured: null, density: null, deltaE: null, inGamut: true },
  { patchId: 'tvi-k25', label: 'K 25% TVI', expected: { l: 72.0, a: 0.0, b: 0.0 }, measured: null, density: null, deltaE: null, inGamut: true },
  { patchId: 'tvi-c50', label: 'C 50% TVI', expected: { l: 62.0, a: -18.0, b: -32.0 }, measured: null, density: null, deltaE: null, inGamut: true },
  { patchId: 'tvi-m50', label: 'M 50% TVI', expected: { l: 52.0, a: 48.0, b: -4.0 }, measured: null, density: null, deltaE: null, inGamut: true },
  { patchId: 'tvi-y50', label: 'Y 50% TVI', expected: { l: 78.0, a: -3.0, b: 55.0 }, measured: null, density: null, deltaE: null, inGamut: true },
  { patchId: 'tvi-k50', label: 'K 50% TVI', expected: { l: 50.0, a: 0.0, b: 0.0 }, measured: null, density: null, deltaE: null, inGamut: true },
  { patchId: 'tvi-c75', label: 'C 75% TVI', expected: { l: 48.0, a: -24.0, b: -42.0 }, measured: null, density: null, deltaE: null, inGamut: true },
  { patchId: 'tvi-m75', label: 'M 75% TVI', expected: { l: 38.0, a: 60.0, b: -5.0 }, measured: null, density: null, deltaE: null, inGamut: true },
  { patchId: 'tvi-y75', label: 'Y 75% TVI', expected: { l: 70.0, a: -4.0, b: 72.0 }, measured: null, density: null, deltaE: null, inGamut: true },
  { patchId: 'tvi-k75', label: 'K 75% TVI', expected: { l: 30.0, a: 0.0, b: 0.0 }, measured: null, density: null, deltaE: null, inGamut: true },
];

// ── Helper: compute Delta-E 2000 (simplified) ───────────────────────────────

function deltaE2000(lab1: { l: number; a: number; b: number }, lab2: { l: number; a: number; b: number }): number {
  const { l: l1, a: a1, b: b1 } = lab1;
  const { l: l2, a: a2, b: b2 } = lab2;
  const dL = l1 - l2;
  const da = a1 - a2;
  const db = b1 - b2;
  return Math.sqrt(dL * dL + da * da + db * db);
}

interface ComplianceState {
  targets: ComplianceTarget[];
  sessions: ComplianceSession[];
  activeSessionId: string | null;
  selectedStandard: ComplianceStandard;

  createSession: (standard: ComplianceStandard, printerId: string) => string;
  setSessionStatus: (sessionId: string, status: ComplianceSession['status']) => void;
  setMeasuredPatch: (sessionId: string, patchId: string, measured: { l: number; a: number; b: number }, density: number | null) => void;
  evaluateSession: (sessionId: string) => void;
  deleteSession: (sessionId: string) => void;
  setActiveSession: (sessionId: string | null) => void;
  setSelectedStandard: (standard: ComplianceStandard) => void;
  getTargetForStandard: (standard: ComplianceStandard) => ComplianceTarget | undefined;
}

export const useComplianceStore = create<ComplianceState>((set, get) => ({
  targets: COMPLIANCE_TARGETS,
  sessions: [],
  activeSessionId: null,
  selectedStandard: 'g7',

  createSession: (standard, printerId) => {
    const target = COMPLIANCE_TARGETS.find((t) => t.standard === standard);
    if (!target) return '';
    const sessionId = `comp-${Date.now()}`;
    const session: ComplianceSession = {
      sessionId,
      standard,
      targetId: target.targetId,
      printerId,
      measurementTool: 'spectrophotometer',
      patches: IT8_7_4_PATCHES.map((p) => ({
        ...p,
        expected: standard === 'g7'
          ? p.expected
          : standard === 'fogra39'
            ? { l: p.expected.l * 0.99, a: p.expected.a * 1.01, b: p.expected.b * 0.98 }
            : p.expected,
      })),
      status: 'pending',
      overallDeltaE: null,
      grayBalancePass: null,
      densityPass: null,
      tviPass: null,
      startedAt: new Date().toISOString(),
      completedAt: null,
      notes: '',
    };
    set((s) => ({
      sessions: [...s.sessions, session],
      activeSessionId: sessionId,
    }));
    return sessionId;
  },

  setSessionStatus: (sessionId, status) => set((s) => ({
    sessions: s.sessions.map((sess) =>
      sess.sessionId === sessionId
        ? { ...sess, status, completedAt: status === 'passed' || status === 'failed' ? new Date().toISOString() : sess.completedAt }
        : sess
    ),
  })),

  setMeasuredPatch: (sessionId, patchId, measured, density) => set((s) => ({
    sessions: s.sessions.map((sess) =>
      sess.sessionId === sessionId
        ? {
            ...sess,
            patches: sess.patches.map((p) =>
              p.patchId === patchId
                ? { ...p, measured, density, deltaE: deltaE2000(p.expected, measured) }
                : p
            ),
          }
        : sess
    ),
  })),

  evaluateSession: (sessionId) => {
    const state = get();
    const session = state.sessions.find((s) => s.sessionId === sessionId);
    if (!session) return;
    const target = COMPLIANCE_TARGETS.find((t) => t.targetId === session.targetId);
    if (!target) return;

    // Check overall delta-E
    const measuredPatches = session.patches.filter((p) => p.measured !== null);
    const avgDeltaE = measuredPatches.length > 0
      ? measuredPatches.reduce((sum, p) => sum + (p.deltaE ?? 0), 0) / measuredPatches.length
      : Infinity;

    // Check gray balance
    const grayPatches = session.patches.filter((p) => p.label.startsWith('Gray') && p.measured);
    const grayBalancePass = grayPatches.every((p) => {
      if (!p.measured) return false;
      return Math.abs(p.measured.a) <= target.grayBalance.aRange
        && Math.abs(p.measured.b) <= target.grayBalance.bRange;
    });

    // Check density
    const cPatch = session.patches.find((p) => p.patchId === 'c100');
    const mPatch = session.patches.find((p) => p.patchId === 'm100');
    const yPatch = session.patches.find((p) => p.patchId === 'y100');
    const kPatch = session.patches.find((p) => p.patchId === 'k100');
    const densityPass =
      (cPatch?.density ?? 0) > 0 && (mPatch?.density ?? 0) > 0 &&
      (yPatch?.density ?? 0) > 0 && (kPatch?.density ?? 0) > 0;

    const passed = avgDeltaE <= target.maxTvi && grayBalancePass && densityPass;

    set((s) => ({
      sessions: s.sessions.map((sess) =>
        sess.sessionId === sessionId
          ? {
              ...sess,
              status: passed ? 'passed' : 'failed',
              overallDeltaE: avgDeltaE,
              grayBalancePass,
              densityPass,
              tviPass: avgDeltaE <= target.maxTvi,
              completedAt: new Date().toISOString(),
            }
          : sess
      ),
    }));
  },

  deleteSession: (sessionId) => set((s) => ({
    sessions: s.sessions.filter((sess) => sess.sessionId !== sessionId),
    activeSessionId: s.activeSessionId === sessionId ? null : s.activeSessionId,
  })),

  setActiveSession: (sessionId) => set({ activeSessionId: sessionId }),
  setSelectedStandard: (standard) => set({ selectedStandard: standard }),
  getTargetForStandard: (standard) => COMPLIANCE_TARGETS.find((t) => t.standard === standard),
}));
