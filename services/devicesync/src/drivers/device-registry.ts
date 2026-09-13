import { now } from '@titan/common';
import type { DeviceState } from '@titan/common';

export interface RegisteredDevice {
  id: string; name: string; vendor: string; model: string;
  type: 'printer'|'cutter'|'print-and-cut'; protocol: 'usb'|'ethernet'|'wifi';
  address: string; driverVersion: string; state: DeviceState;
  inkLevels: Array<{ channel: string; color: string; percentRemaining: number }>;
  currentJobId?: string; jobProgress?: number; errorCodes: string[];
  capabilities: { maxWidthMm: number; colorChannels: string[]; maxDpi: number; supportsCut: boolean; supportsPrint: boolean };
  connectedAt: string; lastSeenAt: string;
  /** Live sensor readings reported by the driver, when available. Absent
   *  means "no sensor data" — never synthesize placeholder values here. */
  sensors?: {
    temperatureCelsius?: number;
    voltageVolts?: number;
    vibrationRms?: number;
    dutyCycle?: number;
    motorLoad?: number;
    carriageVelocityMms?: number;
    sampledAt?: number;
  };
}

export class DeviceRegistry {
  private readonly devices = new Map<string, RegisteredDevice>();

  /** Populated exclusively by live discovery (USB PnP / network probes). */
  list(): RegisteredDevice[] { return Array.from(this.devices.values()); }
  get(id: string): RegisteredDevice | undefined { return this.devices.get(id); }
  register(d: RegisteredDevice): void { this.devices.set(d.id, d); }
  updateStatus(id: string, patch: Partial<Pick<RegisteredDevice, 'state'|'currentJobId'|'jobProgress'|'errorCodes'|'sensors'>>): void {
    const d = this.devices.get(id);
    if (d) Object.assign(d, patch, { lastSeenAt: now() });
  }
}

