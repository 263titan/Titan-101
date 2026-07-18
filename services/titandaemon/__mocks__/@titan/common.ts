export function createLogger(_name: string) {
  return {
    info: () => {},
    warn: () => {},
    error: () => {},
    debug: () => {},
    trace: () => {},
  };
}

export function now(): string {
  return new Date().toISOString();
}

export function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export const TITAN_VERSION = '0.1.0';

export const SERVICE_PORTS = {
  TITANFLOW: 50060,
  DEVICESYNC: 50050,
  COLORVISION: 50070,
  PRODUCTION_INTEL: 50080,
  TITANSTUDIO: 50090,
  TITANLINK: 50100,
  TITANDAEMON: 50070,
};

export type JobPriority = 'low' | 'normal' | 'high' | 'urgent';
