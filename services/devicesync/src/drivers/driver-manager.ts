import { createLogger } from '@titan/common';
import type { DeviceDriver } from './device-driver.js';

const log = createLogger('devicesync:driver-manager');

export class DriverManager {
  private readonly drivers = new Map<string, DeviceDriver>();

  register(vendor: string, driver: DeviceDriver): void {
    this.drivers.set(vendor, driver);
    log.info('Driver registered', { vendor, model: driver.model });
  }

  get(vendor: string): DeviceDriver | undefined {
    return this.drivers.get(vendor);
  }

  list(): string[] {
    return Array.from(this.drivers.keys());
  }
}
