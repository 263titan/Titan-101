import { create } from 'zustand';

export type JobStatus = 'queued' | 'preflight' | 'color' | 'screen' | 'spool' | 'printing' | 'completed' | 'failed' | 'cancelled';
export type JobPriority = 'low' | 'normal' | 'high' | 'urgent';

export interface PrintJob {
  id: string;
  filename: string;
  filePath: string;
  status: JobStatus;
  priority: JobPriority;
  progress: number;
  deviceName?: string;
  sizeBytes: number;
  createdAt: string;
  errorMessage?: string;
  pipelineJobId?: string;
  stageTimings?: {
    preflight: number;
    decode: number;
    color: number;
    screen: number;
    spool: number;
  };
}

interface QueueState {
  jobs: PrintJob[];
  selectedJobId: string | null;
  addJob: (job: PrintJob) => void;
  updateJob: (id: string, patch: Partial<PrintJob>) => void;
  removeJob: (id: string) => void;
  selectJob: (id: string | null) => void;
  cancelJob: (id: string) => void;
  /**
   * Submit a file to the zero-copy RIP pipeline.
   * Reads the file via the preload bridge and sends it through the
   * preflight → decode → color transform → halftone screening → spool pipeline.
   */
  submitToPipeline: (filePath: string, options?: Partial<{
    width: number;
    height: number;
    dpi: number;
    channels: number;
    renderingIntent: string;
    blackPointCompensation: boolean;
    screeningMethod: string;
    frequencyLpi: number;
  }>) => Promise<string>;
}

import type { RipProgress, RipResult } from '../../preload/index.js';

const api = () => (window as { titanPrintsync?: { pipeline?: {
  start: (c: object) => Promise<{ jobId: string }>;
  cancel: (id: string) => Promise<{ success: boolean }>;
  onProgress: (cb: (progress: RipProgress) => void) => () => void;
  onComplete: (cb: (result: RipResult) => void) => () => void;
} } }).titanPrintsync;

export const useQueueStore = create<QueueState>((set, get) => ({
  jobs: [],
  selectedJobId: null,

  addJob: (job) => set((s) => ({ jobs: [...s.jobs, job] })),
  updateJob: (id, patch) => set((s) => ({
    jobs: s.jobs.map((j) => (j.id === id ? { ...j, ...patch } : j)),
  })),
  removeJob: (id) => set((s) => ({
    jobs: s.jobs.filter((j) => j.id !== id),
  })),
  selectJob: (id) => set({ selectedJobId: id }),
  cancelJob: (id) => {
    const job = get().jobs.find((j) => j.id === id);
    if (job?.pipelineJobId) {
      api()?.pipeline?.cancel(job.pipelineJobId);
    }
    set((s) => ({
      jobs: s.jobs.map((j) => (j.id === id ? { ...j, status: 'cancelled' as const } : j)),
    }));
  },

  submitToPipeline: async (filePath: string, options) => {
    const bridge = api();
    if (!bridge?.pipeline) {
      throw new Error('Pipeline not available — bridge not loaded');
    }

    const filename = filePath.split(/[\\/]/).pop() ?? filePath;
    const jobId = `job-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    // Add job to queue
    const job: PrintJob = {
      id: jobId,
      filename,
      filePath,
      status: 'queued',
      priority: 'normal',
      progress: 0,
      sizeBytes: 0,
      createdAt: new Date().toISOString(),
    };
    get().addJob(job);

    // Launch pipeline
    const result = await bridge.pipeline.start({
      filePath,
      ...options,
    });

    // Track the pipeline job ID for cancellation
    get().updateJob(jobId, { pipelineJobId: result.jobId });

    // Subscribe to progress updates
    const unsubProgress = bridge.pipeline.onProgress((progress) => {
      if (progress.jobId !== result.jobId) return;

      const stageToStatus: Record<string, JobStatus> = {
        preflight: 'preflight',
        decode: 'color',
        color: 'color',
        screen: 'screen',
        spool: 'spool',
        complete: 'printing',
        error: 'failed',
      };

      get().updateJob(jobId, {
        status: stageToStatus[progress.stage] ?? ('ripping' as JobStatus),
        progress: progress.progress,
      });
    });

    // Subscribe to completion
    const unsubComplete = bridge.pipeline.onComplete((completion) => {
      if (completion.jobId !== result.jobId) return;

      unsubProgress();
      unsubComplete();

      if (completion.success) {
        get().updateJob(jobId, {
          status: 'completed',
          progress: 100,
          sizeBytes: completion.bytesOutput,
          stageTimings: completion.stages,
        });
      } else {
        get().updateJob(jobId, {
          status: 'failed',
          errorMessage: completion.error ?? 'Unknown error',
        });
      }
    });

    return jobId;
  },
}));
