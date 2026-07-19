// ─────────────────────────────────────────────────────────────────────────────
// Pipeline Telemetry Store — Live monitoring of the zero-copy RIP pipeline.
// Receives real-time progress from the main process and displays it in the UI.
// ─────────────────────────────────────────────────────────────────────────────
import { create } from 'zustand';

export interface PipelineStageTiming {
  preflight: number;
  decode: number;
  color: number;
  screen: number;
  spool: number;
}

export interface PipelineEvent {
  id: string;
  jobId: string;
  timestamp: number;
  stage: string;
  message: string;
  progress: number;
  bytesProcessed: number;
}

export interface PipelineStats {
  totalJobsProcessed: number;
  totalBytesProcessed: number;
  averagePipelineTime: number;
  colorTransformTime: number;
  screeningTime: number;
  activeJobCount: number;
}

interface PipelineTelemetryState {
  events: PipelineEvent[];
  stats: PipelineStats;
  currentStage: string;
  currentJobId: string | null;
  isProcessing: boolean;
  addEvent: (event: PipelineEvent) => void;
  setProcessing: (active: boolean, jobId?: string) => void;
  updateStats: (timing: PipelineStageTiming, bytesOutput: number) => void;
  clearEvents: () => void;
}

export const usePipelineTelemetry = create<PipelineTelemetryState>((set, _get) => ({
  events: [],
  stats: {
    totalJobsProcessed: 0,
    totalBytesProcessed: 0,
    averagePipelineTime: 0,
    colorTransformTime: 0,
    screeningTime: 0,
    activeJobCount: 0,
  },
  currentStage: 'idle',
  currentJobId: null,
  isProcessing: false,

  addEvent: (event) => set((s) => ({
    events: [...s.events.slice(-99), event], // Keep last 100 events
    currentStage: event.stage,
  })),

  setProcessing: (active, jobId) => set((s) => ({
    isProcessing: active,
    currentJobId: jobId ?? s.currentJobId,
    stats: {
      ...s.stats,
      activeJobCount: active ? s.stats.activeJobCount + 1 : Math.max(0, s.stats.activeJobCount - 1),
    },
  })),

  updateStats: (timing, bytesOutput) => set((s) => {
    const totalTime = timing.preflight + timing.decode + timing.color + timing.screen + timing.spool;
    const count = s.stats.totalJobsProcessed + 1;
    return {
      stats: {
        totalJobsProcessed: count,
        totalBytesProcessed: s.stats.totalBytesProcessed + bytesOutput,
        averagePipelineTime: (s.stats.averagePipelineTime * s.stats.totalJobsProcessed + totalTime) / count,
        colorTransformTime: (s.stats.colorTransformTime * s.stats.totalJobsProcessed + timing.color) / count,
        screeningTime: (s.stats.screeningTime * s.stats.totalJobsProcessed + timing.screen) / count,
        activeJobCount: s.stats.activeJobCount,
      },
    };
  }),

  clearEvents: () => set({ events: [] }),
}));
