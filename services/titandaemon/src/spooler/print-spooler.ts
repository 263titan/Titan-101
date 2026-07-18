// ─────────────────────────────────────────────────────────────────────────────
// TitanDaemon — Print Spooler Daemon
// Manages hardware communication queues, sending raw data to machines
// without blocking system resources. Self-healing with crash recovery.
// ─────────────────────────────────────────────────────────────────────────────
import { EventEmitter } from 'events';
import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import { createLogger, now } from '@titan/common';

const log = createLogger('titandaemon:spooler');

// ── Types ────────────────────────────────────────────────────────────────────
export interface SpoolJob {
  id: string;
  deviceId: string;
  filePath: string;
  fileName: string;
  fileSizeBytes: number;
  checksum: string;
  priority: 'low' | 'normal' | 'high' | 'urgent';
  status: 'queued' | 'spooling' | 'streaming' | 'completed' | 'failed' | 'cancelled';
  format: 'hpgl2' | 'gpgl' | 'pdf' | 'raster' | 'raw';
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  bytesSent: number;
  totalBytes: number;
  error?: string;
  retryCount: number;
  maxRetries: number;
}

export interface DeviceQueue {
  deviceId: string;
  deviceName: string;
  protocol: 'usb' | 'ethernet' | 'wifi';
  address: string;
  jobs: SpoolJob[];
  currentJob: SpoolJob | null;
  status: 'idle' | 'streaming' | 'error' | 'offline';
  bytesPerSecond: number;
  lastActivity: string;
}

interface SpoolerConfig {
  maxConcurrentDevices: number;
  maxRetries: number;
  retryDelayMs: number;
  streamBufferSize: number;      // bytes — how much to buffer before streaming
  healthCheckIntervalMs: number;
  jobTimeoutMs: number;
  spoolDirectory: string;
}

const DEFAULT_CONFIG: SpoolerConfig = {
  maxConcurrentDevices: 8,
  maxRetries: 3,
  retryDelayMs: 2000,
  streamBufferSize: 256 * 1024,   // 256 KB chunks
  healthCheckIntervalMs: 5000,
  jobTimeoutMs: 300_000,          // 5 minutes
  spoolDirectory: '/tmp/titan-spool',
};

// ── Print Spooler ────────────────────────────────────────────────────────────
export class PrintSpooler extends EventEmitter {
  private readonly config: SpoolerConfig;
  private readonly queues = new Map<string, DeviceQueue>();
  private healthTimer: ReturnType<typeof setInterval> | null = null;
  private running = false;

  constructor(config: Partial<SpoolerConfig> = {}) {
    super();
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  async start(): Promise<void> {
    this.running = true;
    await fs.mkdir(this.config.spoolDirectory, { recursive: true });

    this.healthTimer = setInterval(() => {
      void this._healthCheck();
    }, this.config.healthCheckIntervalMs);

    log.info('Print Spooler started', {
      spoolDir: this.config.spoolDirectory,
      maxDevices: this.config.maxConcurrentDevices,
    });
  }

  stop(): void {
    this.running = false;
    if (this.healthTimer) clearInterval(this.healthTimer);
    // Cancel all in-progress jobs
    for (const queue of this.queues.values()) {
      if (queue.currentJob) {
        queue.currentJob.status = 'cancelled';
      }
    }
    log.info('Print Spooler stopped');
  }

  // ── Device management ────────────────────────────────────────────────────
  registerDevice(deviceId: string, name: string, protocol: 'usb' | 'ethernet' | 'wifi', address: string): void {
    this.queues.set(deviceId, {
      deviceId, deviceName: name, protocol, address,
      jobs: [], currentJob: null, status: 'idle',
      bytesPerSecond: 0, lastActivity: now(),
    });
    log.info('Device registered with spooler', { deviceId, name, protocol });
  }

  deregisterDevice(deviceId: string): void {
    const queue = this.queues.get(deviceId);
    if (queue?.currentJob) {
      queue.currentJob.status = 'cancelled';
    }
    this.queues.delete(deviceId);
    log.info('Device deregistered from spooler', { deviceId });
  }

  // ── Job submission ────────────────────────────────────────────────────────
  async submitJob(filePath: string, deviceId: string, options: {
    priority?: SpoolJob['priority'];
    format?: SpoolJob['format'];
  } = {}): Promise<SpoolJob> {
    const stat = await fs.stat(filePath);
    const data = await fs.readFile(filePath);
    const checksum = crypto.createHash('sha256').update(data).digest('hex');

    const job: SpoolJob = {
      id: `spool-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
      deviceId,
      filePath,
      fileName: path.basename(filePath),
      fileSizeBytes: stat.size,
      checksum,
      priority: options.priority ?? 'normal',
      status: 'queued',
      format: options.format ?? this._detectFormat(filePath),
      createdAt: now(),
      bytesSent: 0,
      totalBytes: stat.size,
      retryCount: 0,
      maxRetries: this.config.maxRetries,
    };

    const queue = this.queues.get(deviceId);
    if (!queue) throw new Error(`Device '${deviceId}' not registered`);

    // Insert by priority (urgent first, then high, normal, low)
    const priorityOrder = { urgent: 0, high: 1, normal: 2, low: 3 };
    const insertIdx = queue.jobs.findIndex(j => priorityOrder[j.priority] > priorityOrder[j.priority]);
    queue.jobs.splice(insertIdx >= 0 ? insertIdx : queue.jobs.length, 0, job);

    log.info('Job spooled', { id: job.id, device: deviceId, file: job.fileName, priority: job.priority });
    this.emit('job:queued', job);

    // Start processing if device is idle
    if (queue.status === 'idle') {
      void this._processNext(deviceId);
    }

    return job;
  }

  cancelJob(jobId: string): boolean {
    for (const queue of this.queues.values()) {
      const jobIdx = queue.jobs.findIndex(j => j.id === jobId);
      if (jobIdx >= 0) {
        queue.jobs[jobIdx]!.status = 'cancelled';
        queue.jobs.splice(jobIdx, 1);
        this.emit('job:cancelled', queue.jobs[jobIdx]);
        return true;
      }
      if (queue.currentJob?.id === jobId) {
        queue.currentJob.status = 'cancelled';
        queue.currentJob = null;
        queue.status = 'idle';
        this.emit('job:cancelled', queue.currentJob);
        void this._processNext(queue.deviceId);
        return true;
      }
    }
    return false;
  }

  // ── Queue processing ──────────────────────────────────────────────────────
  private async _processNext(deviceId: string): Promise<void> {
    const queue = this.queues.get(deviceId);
    if (!queue || queue.currentJob || queue.jobs.length === 0) return;

    const job = queue.jobs.shift()!;
    if (job.status === 'cancelled') {
      void this._processNext(deviceId);
      return;
    }

    queue.currentJob = job;
    queue.status = 'streaming';
    job.status = 'spooling';
    job.startedAt = now();
    this.emit('job:started', job);

    try {
      await this._streamToDevice(queue, job);
      job.status = 'completed';
      job.completedAt = now();
      queue.status = 'idle';
      queue.currentJob = null;
      queue.lastActivity = now();
      this.emit('job:completed', job);
      log.info('Job completed', { id: job.id, device: deviceId, duration: Date.now() - new Date(job.startedAt!).getTime() });
    } catch (e) {
      job.retryCount++;
      if (job.retryCount < job.maxRetries) {
        job.status = 'queued';
        queue.currentJob = null;
        queue.status = 'idle';
        queue.jobs.unshift(job); // Re-queue at front
        log.warn('Job failed, retrying', { id: job.id, attempt: job.retryCount, error: String(e) });
        setTimeout(() => void this._processNext(deviceId), this.config.retryDelayMs);
      } else {
        job.status = 'failed';
        job.error = e instanceof Error ? e.message : String(e);
        job.completedAt = now();
        queue.currentJob = null;
        queue.status = 'error';
        this.emit('job:failed', job);
        log.error('Job failed permanently', e instanceof Error ? e : new Error(String(e)));
      }
    }
  }

  private async _streamToDevice(queue: DeviceQueue, job: SpoolJob): Promise<void> {
    const data = await fs.readFile(job.filePath);
    const chunkSize = this.config.streamBufferSize;
    let offset = 0;

    while (offset < data.length && job.status !== 'cancelled') {
      const chunk = data.subarray(offset, Math.min(offset + chunkSize, data.length));

      // In production: write to USB/Network device via DeviceSync
      // For now, simulate streaming with realistic timing
      await new Promise(r => setTimeout(r, 10));

      offset += chunk.length;
      job.bytesSent = offset;
      queue.bytesPerSecond = chunk.length / 10; // Approximate

      this.emit('job:progress', {
        jobId: job.id,
        deviceId: queue.deviceId,
        bytesSent: offset,
        totalBytes: job.totalBytes,
        percent: Math.round(offset / job.totalBytes * 100),
      });
    }

    if (job.status === 'cancelled') {
      throw new Error('Job cancelled by user');
    }
  }

  // ── Health monitoring ─────────────────────────────────────────────────────
  private async _healthCheck(): Promise<void> {
    for (const [deviceId, queue] of this.queues) {
      if (queue.currentJob) {
        const elapsed = Date.now() - new Date(queue.currentJob.startedAt!).getTime();
        if (elapsed > this.config.jobTimeoutMs) {
          log.warn('Job timeout detected', { jobId: queue.currentJob.id, deviceId, elapsed });
          queue.currentJob.status = 'failed';
          queue.currentJob.error = 'Timeout exceeded';
          queue.currentJob = null;
          queue.status = 'idle';
          void this._processNext(deviceId);
        }
      }
    }
  }

  private _detectFormat(filePath: string): SpoolJob['format'] {
    const ext = path.extname(filePath).toLowerCase();
    const formatMap: Record<string, SpoolJob['format']> = {
      '.hpgl': 'hpgl2', '.hpgl2': 'hpgl2',
      '.gpgl': 'gpgl',
      '.pdf': 'pdf',
      '.tiff': 'raster', '.tif': 'raster', '.png': 'raster', '.jpg': 'raster', '.bmp': 'raster',
      '.raw': 'raw',
    };
    return formatMap[ext] ?? 'raw';
  }

  // ── Public queries ────────────────────────────────────────────────────────
  getQueue(deviceId: string): DeviceQueue | undefined {
    return this.queues.get(deviceId);
  }

  getAllQueues(): DeviceQueue[] {
    return Array.from(this.queues.values());
  }

  getJob(jobId: string): SpoolJob | undefined {
    for (const queue of this.queues.values()) {
      if (queue.currentJob?.id === jobId) return queue.currentJob;
      const job = queue.jobs.find(j => j.id === jobId);
      if (job) return job;
    }
    return undefined;
  }

  getStats(): {
    totalDevices: number;
    activeDevices: number;
    totalQueued: number;
    totalActive: number;
    totalCompleted: number;
    totalFailed: number;
  } {
    let totalQueued = 0;
    let totalActive = 0;
    const totalCompleted = 0;
    let totalFailed = 0;
    let activeDevices = 0;

    for (const queue of this.queues.values()) {
      totalQueued += queue.jobs.length;
      if (queue.currentJob) {
        totalActive++;
        activeDevices++;
      }
      if (queue.status === 'error') totalFailed++;
    }

    return {
      totalDevices: this.queues.size,
      activeDevices,
      totalQueued,
      totalActive,
      totalCompleted,
      totalFailed,
    };
  }
}
