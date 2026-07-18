import type { DeviceState } from '@titan/common';

export interface DeviceStatusUpdate {
  state: DeviceState;
  inkLevels: Array<{ channel: string; color: string; percentRemaining: number }>;
  currentJobId?: string;
  jobProgress?: number;
  errorCodes: string[];
}

export interface DeviceDriver {
  readonly vendor: string;
  readonly model: string;
  connect(address: string): Promise<void>;
  disconnect(): Promise<void>;
  sendJob(data: Uint8Array): Promise<string>;
  cancelJob(jobId: string): Promise<void>;
  getStatus(): Promise<DeviceStatusUpdate>;
}
