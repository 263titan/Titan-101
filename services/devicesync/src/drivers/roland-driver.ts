import { generateId } from '@titan/common';
import type { DeviceDriver, DeviceStatusUpdate } from './device-driver.js';

const INK_CHANNELS = [
  { channel: 'C', color: 'Cyan' },
  { channel: 'M', color: 'Magenta' },
  { channel: 'Y', color: 'Yellow' },
  { channel: 'K', color: 'Black' },
  { channel: 'Lc', color: 'Light Cyan' },
  { channel: 'Lm', color: 'Light Magenta' },
];

export class RolandDriver implements DeviceDriver {
  readonly vendor = 'Roland';
  readonly model = 'SolJet EJ-640';

  private currentState: 'idle' | 'busy' | 'warming-up' = 'idle';
  private currentJobId: string | null = null;
  private jobProgress = 0;
  private inkLevels = INK_CHANNELS.map((ch) => ({
    ...ch,
    percentRemaining: 40 + Math.random() * 55,
  }));
  private progressTimer: ReturnType<typeof setInterval> | null = null;

  async connect(_address: string): Promise<void> {
    this.currentState = 'warming-up';
    await new Promise((r) => setTimeout(r, 800));
    this.currentState = 'idle';
  }

  async disconnect(): Promise<void> {
    this.stopProgressTimer();
    this.currentState = 'idle';
  }

  async sendJob(data: Uint8Array): Promise<string> {
    const jobId = `roland-ej640-${generateId()}`;
    this.currentJobId = jobId;
    this.currentState = 'busy';
    this.jobProgress = 0;

    // Simulate ink consumption proportional to data size
    const dataMB = data.byteLength / (1024 * 1024);
    const inkPerMB = 0.15 + Math.random() * 0.1;
    for (const ink of this.inkLevels) {
      ink.percentRemaining = Math.max(0, ink.percentRemaining - dataMB * inkPerMB);
    }

    // Simulate print progress over time
    this.progressTimer = setInterval(() => {
      this.jobProgress = Math.min(100, this.jobProgress + 2 + Math.random() * 3);
      if (this.jobProgress >= 100) {
        this.currentState = 'idle';
        this.currentJobId = null;
        this.jobProgress = 0;
        this.stopProgressTimer();
      }
    }, 200);

    return jobId;
  }

  async cancelJob(_jobId: string): Promise<void> {
    this.stopProgressTimer();
    this.currentState = 'idle';
    this.currentJobId = null;
    this.jobProgress = 0;
  }

  async getStatus(): Promise<DeviceStatusUpdate> {
    return {
      state: this.currentState,
      inkLevels: this.inkLevels.map((l) => ({ ...l })),
      currentJobId: this.currentJobId ?? undefined,
      jobProgress: this.jobProgress,
      errorCodes: [],
    };
  }

  private stopProgressTimer(): void {
    if (this.progressTimer) {
      clearInterval(this.progressTimer);
      this.progressTimer = null;
    }
  }
}
