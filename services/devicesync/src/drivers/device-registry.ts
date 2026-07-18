import { createLogger, now } from '@titan/common';
import type { DeviceState } from '@titan/common';
const log = createLogger('devicesync:registry');

export interface RegisteredDevice {
  id: string; name: string; vendor: string; model: string;
  type: 'printer'|'cutter'|'print-and-cut'; protocol: 'usb'|'ethernet'|'wifi';
  address: string; driverVersion: string; state: DeviceState;
  inkLevels: Array<{ channel: string; color: string; percentRemaining: number }>;
  currentJobId?: string; jobProgress?: number; errorCodes: string[];
  capabilities: { maxWidthMm: number; colorChannels: string[]; maxDpi: number; supportsCut: boolean; supportsPrint: boolean };
  connectedAt: string; lastSeenAt: string;
}

export class DeviceRegistry {
  private readonly devices = new Map<string, RegisteredDevice>();

  constructor() {
    if (process.env['NODE_ENV'] !== 'production') this._registerMockDevices();
  }

  private _registerMockDevices(): void {
    const mocks: RegisteredDevice[] = [
      { id:'roland-gs24-001', name:'Roland CAMM-1 GS-24', vendor:'Roland', model:'GS-24', type:'cutter', protocol:'usb', address:'usb:0403:6001', driverVersion:'1.0.0', state:'idle', inkLevels:[], errorCodes:[], capabilities:{maxWidthMm:584,colorChannels:[],maxDpi:0,supportsCut:true,supportsPrint:false}, connectedAt:now(), lastSeenAt:now() },
      { id:'mimaki-cjv150-001', name:'Mimaki CJV150-130', vendor:'Mimaki', model:'CJV150-130', type:'print-and-cut', protocol:'ethernet', address:'192.168.1.50', driverVersion:'1.0.0', state:'idle', inkLevels:[{channel:'C',color:'Cyan',percentRemaining:87},{channel:'M',color:'Magenta',percentRemaining:72},{channel:'Y',color:'Yellow',percentRemaining:91},{channel:'K',color:'Black',percentRemaining:65}], errorCodes:[], capabilities:{maxWidthMm:1371,colorChannels:['C','M','Y','K'],maxDpi:1440,supportsCut:true,supportsPrint:true}, connectedAt:now(), lastSeenAt:now() },
      { id:'hp-latex-315-001', name:'HP Latex 315', vendor:'HP', model:'Latex 315', type:'printer', protocol:'ethernet', address:'192.168.1.51', driverVersion:'1.0.0', state:'idle', inkLevels:[{channel:'C',color:'Cyan',percentRemaining:45},{channel:'M',color:'Magenta',percentRemaining:38},{channel:'Y',color:'Yellow',percentRemaining:62},{channel:'K',color:'Black',percentRemaining:29}], errorCodes:[], capabilities:{maxWidthMm:1524,colorChannels:['C','M','Y','K'],maxDpi:1200,supportsCut:false,supportsPrint:true}, connectedAt:now(), lastSeenAt:now() },
    ];
    for (const d of mocks) this.devices.set(d.id, d);
    log.info('Mock devices registered', { count: mocks.length });
  }

  list(): RegisteredDevice[] { return Array.from(this.devices.values()); }
  get(id: string): RegisteredDevice | undefined { return this.devices.get(id); }
  register(d: RegisteredDevice): void { this.devices.set(d.id, d); }
  updateStatus(id: string, patch: Partial<Pick<RegisteredDevice, 'state'|'currentJobId'|'jobProgress'|'errorCodes'>>): void {
    const d = this.devices.get(id);
    if (d) Object.assign(d, patch, { lastSeenAt: now() });
  }
}
