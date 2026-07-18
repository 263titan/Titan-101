import * as fs from 'fs/promises';
import * as path from 'path';
import * as os from 'os';
import { createLogger, generateId, now } from '@titan/common';

const log = createLogger('fontsrv:activator');

export interface ActivationRecord {
  activationId: string;
  fontPath: string;
  activatedAt: string;
}

export class FontActivator {
  private activations = new Map<string, ActivationRecord>();
  private activationDir: string;

  constructor() {
    this.activationDir = path.join(os.tmpdir(), 'titan-font-activations');
  }

  async activate(fontPath: string): Promise<ActivationRecord> {
    const activationId = generateId();
    const record: ActivationRecord = {
      activationId,
      fontPath,
      activatedAt: now(),
    };
    this.activations.set(activationId, record);

    const dir = this.getActivationDir();
    await fs.mkdir(dir, { recursive: true });
    const dest = path.join(dir, `${activationId}${path.extname(fontPath)}`);
    try {
      await fs.access(fontPath);
      await fs.copyFile(fontPath, dest);
    } catch {
      log.warn('Font file not found for activation', { fontPath });
    }

    log.info('Font activated', { activationId, fontPath });
    return record;
  }

  async deactivate(activationId: string): Promise<boolean> {
    const record = this.activations.get(activationId);
    if (!record) return false;

    const dir = this.getActivationDir();
    const dest = path.join(dir, `${activationId}${path.extname(record.fontPath)}`);
    try {
      await fs.unlink(dest);
    } catch {
      // file may not exist
    }

    this.activations.delete(activationId);
    log.info('Font deactivated', { activationId });
    return true;
  }

  isActive(fontPath: string): boolean {
    for (const record of this.activations.values()) {
      if (record.fontPath === fontPath) return true;
    }
    return false;
  }

  listActive(): ActivationRecord[] {
    return Array.from(this.activations.values());
  }

  getActivationDir(): string {
    return this.activationDir;
  }
}
