import { generateId } from '@titan/common';
import type { DeviceDriver, DeviceStatusUpdate } from './device-driver.js';

const INK_CHANNELS = [
  { channel: 'C', color: 'Cyan' },
  { channel: 'M', color: 'Magenta' },
  { channel: 'Y', color: 'Yellow' },
  { channel: 'K', color: 'Black' },
  { channel: 'Lx', color: 'Light Black' },
  { channel: 'Or', color: 'Orange' },
  { channel: 'Gr', color: 'Green' },
];

export class HpLatexDriver implements DeviceDriver {
  readonly vendor = 'HP';
  readonly model = 'Latex 700W';

  private currentState: 'idle' | 'busy' | 'warming-up' = 'idle';
  private currentJobId: string | null = null;
  private jobProgress = 0;
  private inkLevels = INK_CHANNELS.map((ch) => ({
    ...ch,
    percentRemaining: 30 + Math.random() * 60,
  }));
  private headTemperature = 38.5;
  private progressTimer: ReturnType<typeof setInterval> | null = null;

  async connect(_address: string): Promise<void> {
    this.currentState = 'warming-up';
    this.headTemperature = 22.0;
    // Simulate warm-up cycle — HP Latex heads reach operating temp
    for (let i = 0; i < 10; i++) {
      await new Promise((r) => setTimeout(r, 100));
      this.headTemperature = Math.min(42.0, this.headTemperature + 2.0);
    }
    this.currentState = 'idle';
  }

  async disconnect(): Promise<void> {
    this.stopProgressTimer();
    this.currentState = 'idle';
  }

  async sendJob(data: Uint8Array): Promise<string> {
    const jobId = `hp-latex700w-${generateId()}`;
    this.currentJobId = jobId;
    this.currentState = 'busy';
    this.jobProgress = 0;

    const dataMB = data.byteLength / (1024 * 1024);
    const inkPerMB = 0.1 + Math.random() * 0.12;
    for (const ink of this.inkLevels) {
      ink.percentRemaining = Math.max(0, ink.percentRemaining - dataMB * inkPerMB);
    }

    // HP Latex simulates drying temperature changes during print
    this.progressTimer = setInterval(() => {
      this.jobProgress = Math.min(100, this.jobProgress + 1.5 + Math.random() * 2.5);
      this.headTemperature = 40.0 + Math.random() * 4.0;
      if (this.jobProgress >= 100) {
        this.currentState = 'idle';
        this.currentJobId = null;
        this.jobProgress = 0;
        this.headTemperature = 38.5;
        this.stopProgressTimer();
      }
    }, 250);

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
