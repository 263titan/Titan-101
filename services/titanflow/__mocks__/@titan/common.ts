export function createLogger(_name: string) {
  return {
    info: () => {},
    warn: () => {},
    error: () => {},
    debug: () => {},
  };
}

export const SERVICE_PORTS = {
  TITANFLOW: 50060,
  DEVICESYNC: 50050,
  COLORVISION: 50070,
  PRODUCTION_INTEL: 50080,
  TITANSTUDIO: 50090,
  TITANLINK: 50100,
};

export type JobPriority = 'low' | 'normal' | 'high' | 'urgent';
