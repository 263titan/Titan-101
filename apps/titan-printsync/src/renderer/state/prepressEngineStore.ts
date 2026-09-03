import { create } from 'zustand';

export type VsdtLadderMode = 'fine' | 'balanced' | 'high_speed';
export type ScreeningMode = 'poisson_disk' | 'stochastic_v4' | 'error_diffusion';

export interface PrepressState {
  underwhiteChokeMicrons: number;
  totalInkLimitPercent: number;
  vsdtLadderMode: VsdtLadderMode;
  screeningMode: ScreeningMode;
  gpuAcceleration: boolean;
  outOfGamutWarning: boolean;
}

export interface EngineUpdateResult {
  applied: boolean;
  tier: 'native' | 'fallback' | 'queued';
  screeningKind?: string;
  chokeMicrons?: number;
  vsdtLadderPL?: number[];
  message?: string;
}

export const PREPRESS_DEFAULTS: PrepressState = {
  underwhiteChokeMicrons: 17.64,
  totalInkLimitPercent: 300,
  vsdtLadderMode: 'balanced',
  screeningMode: 'poisson_disk',
  gpuAcceleration: true,
  outOfGamutWarning: false,
};

export const CHOKE_STEP_UM = 17.64;
export const CHOKE_MAX_UM = 105.84;
export const TIL_MIN = 180;
export const TIL_MAX = 400;
export const TIL_STEP = 5;

interface PrepressEngineState extends PrepressState {
  dirty: boolean;
  lastResult: EngineUpdateResult | null;
  setUnderwhiteChokeMicrons: (v: number) => void;
  setTotalInkLimitPercent: (v: number) => void;
  setVsdtLadderMode: (m: VsdtLadderMode) => void;
  setScreeningMode: (m: ScreeningMode) => void;
  setGpuAcceleration: (v: boolean) => void;
  setOutOfGamutWarning: (v: boolean) => void;
  commit: () => Promise<EngineUpdateResult | undefined>;
  syncFromEngine: () => Promise<void>;
  reset: () => Promise<void>;
}

function patch(p: Partial<PrepressState> & { dirty: true }): Partial<PrepressState> & { dirty: true } {
  return p;
}

export const usePrepressEngineStore = create<PrepressEngineState>((set, get) => ({
  ...PREPRESS_DEFAULTS,
  dirty: false,
  lastResult: null,

  setUnderwhiteChokeMicrons: (underwhiteChokeMicrons) =>
    set(patch({ underwhiteChokeMicrons, dirty: true })),

  setTotalInkLimitPercent: (totalInkLimitPercent) =>
    set(patch({ totalInkLimitPercent, dirty: true })),

  setVsdtLadderMode: (vsdtLadderMode) => set(patch({ vsdtLadderMode, dirty: true })),

  setScreeningMode: (screeningMode) => set(patch({ screeningMode, dirty: true })),

  setGpuAcceleration: (gpuAcceleration) => set(patch({ gpuAcceleration, dirty: true })),

  setOutOfGamutWarning: (outOfGamutWarning) => set(patch({ outOfGamutWarning, dirty: true })),

  commit: async () => {
    const s = get();
    const state: PrepressState = {
      underwhiteChokeMicrons: s.underwhiteChokeMicrons,
      totalInkLimitPercent: s.totalInkLimitPercent,
      vsdtLadderMode: s.vsdtLadderMode,
      screeningMode: s.screeningMode,
      gpuAcceleration: s.gpuAcceleration,
      outOfGamutWarning: s.outOfGamutWarning,
    };
    try {
      const result = await window.titanPrintsync?.engine.updateEngineParams(state);
      if (result) set({ lastResult: result, dirty: false });
      return result;
    } catch (err) {
      console.error('[PrepressEngine] commit failed:', err);
      return undefined;
    }
  },

  syncFromEngine: async () => {
    try {
      const state = await window.titanPrintsync?.engine.getEngineParams();
      if (!state) return;
      set({
        ...state,
        dirty: false,
      });
    } catch (err) {
      console.error('[PrepressEngine] sync failed:', err);
    }
  },

  reset: async () => {
    set({ ...PREPRESS_DEFAULTS, dirty: true });
    await get().commit();
  },
}));
