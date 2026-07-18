// ─────────────────────────────────────────────────────────────────────────────
// Titan PrintSync — Calibration Tool Store
// Manages 4-phase calibration wizard, simulator state, nozzle grid,
// AI copilot, spectral gamut view, and ink optimizer.
// ─────────────────────────────────────────────────────────────────────────────

import { create } from 'zustand';

// ── Types ────────────────────────────────────────────────────────────────────

export type SimMode = 'hidi' | 'step' | 'tune';
export type FilterMode = 'raw' | 'otsu' | 'hough';
export type CalibrationPhase = 1 | 2 | 3 | 4;
export type ViewMode = 'calibration' | 'gamut' | 'ink';
export type NozzleStatus = 'healthy' | 'clogged' | 'deflected';

export interface Nozzle {
  id: number;
  status: NozzleStatus;
}

export interface TelemetryEntry {
  t: number;
  offset: number;
  delay: number;
}

export interface GamutPoint {
  a: number;
  b: number;
  L: number;
}

export interface InkRecipe {
  c: number;
  m: number;
  y: number;
  k: number;
  o: number;
  g: number;
  v: number;
}

export interface OptimizationResult {
  recipe: InkRecipe;
  deltaE2000: number;
  spectralRms: number;
  metamericIndex: number;
  convergenceReached: boolean;
  iterations: number;
}

// ── Substrate presets ─────────────────────────────────────────────────────────

export const SUBSTRATE_PRESETS = [
  { id: 'coated_white', name: 'Coated White', reflectance: 0.95 },
  { id: 'uncoated_white', name: 'Uncoated White', reflectance: 0.88 },
  { id: 'gray', name: 'Gray Card', reflectance: 0.50 },
  { id: 'cardboard', name: 'Corrugated Cardboard', reflectance: 0.72 },
  { id: 'acrylic', name: 'Clear Acrylic', reflectance: 0.92 },
  { id: 'metal', name: 'Brushed Aluminum', reflectance: 0.65 },
] as const;

// ── State Interface ──────────────────────────────────────────────────────────

interface CalibrationState {
  // Mode
  active: boolean;
  viewMode: ViewMode;

  // Wizard
  phase: CalibrationPhase;
  simMode: SimMode;
  filterMode: FilterMode;

  // Physics params
  velocity: number;
  offset: number;
  gap: number;
  tension: number;

  // Head tilt (Step 1 mechanical)
  headTilt: number;

  // Nozzles (10×10 = 100)
  nozzles: Nozzle[];

  // Telemetry
  history: TelemetryEntry[];

  // AI
  authenticated: boolean;
  userEmail: string | null;

  // Spectral Gamut (NEW)
  gamutBoundary: GamutPoint[];
  gamutComputing: boolean;

  // Ink Optimizer (NEW)
  targetLab: { L: number; a: number; b: number } | null;
  selectedSubstrate: string;
  optimizationResult: OptimizationResult | null;
  optimizing: boolean;

  // Actions
  toggleCalibration: () => void;
  setViewMode: (mode: ViewMode) => void;
  nextPhase: () => void;
  prevPhase: () => void;
  setPhase: (phase: CalibrationPhase) => void;
  setSimMode: (mode: SimMode) => void;
  setFilterMode: (mode: FilterMode) => void;
  updateParam: (key: string, value: number) => void;
  setHeadTilt: (tilt: number) => void;
  toggleNozzle: (id: number) => void;
  clogRow: (row: number) => void;
  resetNozzles: () => void;
  randomizeNozzles: () => void;
  pushHistory: (entry: TelemetryEntry) => void;
  setAuthenticated: (auth: boolean, email?: string) => void;
  setGamutBoundary: (pts: GamutPoint[]) => void;
  setGamutComputing: (v: boolean) => void;
  setTargetLab: (lab: { L: number; a: number; b: number } | null) => void;
  setSelectedSubstrate: (id: string) => void;
  setOptimizationResult: (r: OptimizationResult | null) => void;
  setOptimizing: (v: boolean) => void;
}

// ── Default nozzles ──────────────────────────────────────────────────────────

function makeNozzles(): Nozzle[] {
  return Array.from({ length: 100 }, (_, i) => ({ id: i, status: 'healthy' }));
}

// ── Store ────────────────────────────────────────────────────────────────────

export const useCalibrationStore = create<CalibrationState>((set) => ({
  active: false,
  viewMode: 'calibration',
  phase: 1,
  simMode: 'hidi',
  filterMode: 'hough',

  velocity: 1.2,
  offset: 15.0,
  gap: 1.50,
  tension: 22,

  headTilt: 4.5,

  nozzles: makeNozzles(),

  history: [],

  authenticated: false,
  userEmail: null,

  gamutBoundary: [],
  gamutComputing: false,

  targetLab: null,
  selectedSubstrate: 'coated_white',
  optimizationResult: null,
  optimizing: false,

  toggleCalibration: () => set((s) => ({ active: !s.active })),
  setViewMode: (viewMode) => set({ viewMode }),

  nextPhase: () => set((s) => {
    const next = (Math.min(s.phase + 1, 4) as CalibrationPhase);
    const simModeMap: Record<CalibrationPhase, SimMode> = { 1: 'hidi', 2: 'step', 3: 'tune', 4: 'hidi' };
    return { phase: next, simMode: simModeMap[next] };
  }),

  prevPhase: () => set((s) => {
    const prev = (Math.max(s.phase - 1, 1) as CalibrationPhase);
    const simModeMap: Record<CalibrationPhase, SimMode> = { 1: 'hidi', 2: 'step', 3: 'tune', 4: 'hidi' };
    return { phase: prev, simMode: simModeMap[prev] };
  }),

  setPhase: (phase) => {
    const simModeMap: Record<CalibrationPhase, SimMode> = {
      1: 'hidi',
      2: 'hidi',
      3: 'step',
      4: 'tune',
    };
    set({ phase, simMode: simModeMap[phase] });
  },

  setSimMode: (simMode) => set({ simMode }),
  setFilterMode: (filterMode) => set({ filterMode }),

  updateParam: (key, value) => {
    const patch: Record<string, unknown> = { [key]: value };
    set(patch as Partial<CalibrationState>);

    // Auto-push telemetry
    const timestamp = Date.now();
    set((s) => {
      const delayNs = ((s.offset * 1e-6) / s.velocity) * 1e9;
      const history = [...s.history, { t: timestamp, offset: s.offset, delay: delayNs }];
      return { history: history.slice(-60) };
    });
  },

  setHeadTilt: (headTilt) => set({ headTilt }),

  toggleNozzle: (id) =>
    set((s) => ({
      nozzles: s.nozzles.map((n) =>
        n.id === id
          ? { ...n, status: cycleNozzleStatus(n.status) }
          : n,
      ),
    })),

  clogRow: (row) =>
    set((s) => ({
      nozzles: s.nozzles.map((n) =>
        Math.floor(n.id / 10) === row ? { ...n, status: 'clogged' as const } : n,
      ),
    })),

  resetNozzles: () => set({ nozzles: makeNozzles() }),

  randomizeNozzles: () =>
    set({
      nozzles: makeNozzles().map((n) => {
        const r = Math.random();
        return {
          ...n,
          status: r < 0.08 ? 'clogged' : r < 0.14 ? 'deflected' : 'healthy',
        };
      }),
    }),

  pushHistory: (entry) =>
    set((s) => ({ history: [...s.history, entry].slice(-60) })),

  setAuthenticated: (authenticated, userEmail) =>
    set({ authenticated, userEmail: userEmail ?? null }),

  setGamutBoundary: (gamutBoundary) => set({ gamutBoundary }),
  setGamutComputing: (gamutComputing) => set({ gamutComputing }),
  setTargetLab: (targetLab) => set({ targetLab }),
  setSelectedSubstrate: (selectedSubstrate) => set({ selectedSubstrate }),
  setOptimizationResult: (optimizationResult) => set({ optimizationResult }),
  setOptimizing: (optimizing) => set({ optimizing }),
}));

// ── Helpers ──────────────────────────────────────────────────────────────────

function cycleNozzleStatus(current: NozzleStatus): NozzleStatus {
  if (current === 'healthy') return 'clogged';
  if (current === 'clogged') return 'deflected';
  return 'healthy';
}

// ── Derived selectors ────────────────────────────────────────────────────────

export function computeMetrics(s: {
  velocity: number;
  offset: number;
  gap: number;
  tension: number;
  nozzles: Nozzle[];
  phase: CalibrationPhase;
}) {
  const inkVelocity = 8.0; // m/s default
  const flightTime = (s.gap * 1e-3) / inkVelocity;
  const flightUs = flightTime * 1e6;
  const lateralDrift = s.velocity * flightTime * 1e6;

  // Alignment mode: Phase 2+ uses AI correction
  let currentCorrection = 0;
  let calculatedDelay = 0;
  if (s.phase >= 2) {
    calculatedDelay = ((s.offset * 1e-6) / s.velocity) * 1e9;
    currentCorrection = s.offset;
  }

  const residualError = s.offset - currentCorrection;
  const throughput = Math.round(s.velocity * 125 * (1 - Math.abs(residualError) / 150));
  const deltaE = Math.max(0.4, Math.abs(residualError) * 0.12).toFixed(2);

  const healthyCount = s.nozzles.filter((n) => n.status === 'healthy').length;
  const clogCount = s.nozzles.filter((n) => n.status === 'clogged').length;
  const deflCount = s.nozzles.filter((n) => n.status === 'deflected').length;
  const boostFactor = clogCount > 0 ? 1 + clogCount * 0.03 : 1.0;

  let passMode = '4-Pass (Standard)';
  if (clogCount > 15) passMode = '8-Pass (Heavy Masking)';
  else if (clogCount > 0 || deflCount > 0) passMode = '6-Pass (Masking +30%)';

  return {
    flightUs,
    lateralDrift,
    calculatedDelay,
    residualError,
    throughput,
    deltaE,
    healthyCount,
    clogCount,
    deflCount,
    boostFactor,
    passMode,
  };
}
