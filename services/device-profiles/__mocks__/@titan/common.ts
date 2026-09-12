export function createLogger(_name: string) {
  return {
    info: () => {},
    warn: () => {},
    error: () => {},
    debug: () => {},
    trace: () => {},
  };
}

export function generateId(): string {
  return `mock-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function now(): string {
  return new Date().toISOString();
}

export function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export const SERVICE_PORTS = { DEVICESYNC: 50051 };
export function getHealthCheckPort(port: number): number { return port + 1000; }

export const TITAN_VERSION = '0.1.0';