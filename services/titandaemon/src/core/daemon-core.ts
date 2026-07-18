// ─────────────────────────────────────────────────────────────────────────────
// TitanDaemon — DaemonCore: Central File Pipeline Orchestrator
// Receives files from HotFolders, runs them through the two-gate Authority
// validation pipeline, allocates SharedArrayBuffer memory regions, dispatches
// calculations to Rust/C++ engines, and pipelines results to DeviceSync.
// Non-blocking background event loop with configurable concurrency.
// ─────────────────────────────────────────────────────────────────────────────
import { promises as fsPromises } from 'fs';
import { EventEmitter } from 'events';
import path from 'path';
import crypto from 'crypto';
import { createLogger, now } from '@titan/common';
import {
  validateImportAuthority,
  validateGeometryAuthority,
  type AuthorityReport,
  type FullAuthorityResult,
  type FileFormat,
} from './authority-gate.js';

const log = createLogger('titandaemon:core');

// ── Types ────────────────────────────────────────────────────────────────────

export type PipelineStage =
  | 'queued'
  | 'ingesting'
  | 'authority-import'
  | 'authority-geometry'
  | 'memory-alloc'
  | 'engine-dispatch'
  | 'engine-processing'
  | 'result-pipeline'
  | 'completed'
  | 'failed'
  | 'quarantined';

export interface PipelineJob {
  id: string;
  filePath: string;
  fileName: string;
  fileSizeBytes: number;
  stage: PipelineStage;
  format: FileFormat;
  securityHash: string;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  importReport?: AuthorityReport;
  geometryReport?: AuthorityReport;
  overallVerdict?: 'pass' | 'reject' | 'quarantine';
  allocatedMemoryBytes: number;
  vectorsCount: number;
  error?: string;
  metadata: Record<string, string>;
}

export interface DaemonCoreConfig {
  maxConcurrentJobs: number;
  maxMemoryBytes: number;
  jobTimeoutMs: number;
  spoolDirectory: string;
  quarantineDirectory: string;
  enableEngineDispatch: boolean;
  enableTelemetry: boolean;
}

const DEFAULT_CORE_CONFIG: DaemonCoreConfig = {
  maxConcurrentJobs: 4,
  maxMemoryBytes: 2 * 1024 * 1024 * 1024, // 2 GB
  jobTimeoutMs: 600_000, // 10 minutes
  spoolDirectory: '/tmp/titan-spool',
  quarantineDirectory: '/tmp/titan-quarantine',
  enableEngineDispatch: true,
  enableTelemetry: true,
};

// ── DaemonCore ───────────────────────────────────────────────────────────────

export class DaemonCore extends EventEmitter {
  private readonly config: DaemonCoreConfig;
  private readonly backgroundQueue: string[] = [];
  private readonly activeJobs = new Map<string, PipelineJob>();
  private readonly completedJobs: PipelineJob[] = [];
  private isProcessing = false;
  private allocatedMemoryBytes = 0;
  private totalJobsProcessed = 0;
  private totalJobsFailed = 0;
  private startedAt: string;

  constructor(config: Partial<DaemonCoreConfig> = {}) {
    super();
    this.config = { ...DEFAULT_CORE_CONFIG, ...config };
    this.startedAt = now();
  }

  // ── Job Submission ───────────────────────────────────────────────────────

  /**
   * Submit a file for automated pipeline processing.
   * Enqueues the job and triggers the background processing loop.
   */
  async submitFile(filePath: string, metadata: Record<string, string> = {}): Promise<PipelineJob> {
    const stat = await fsPromises.stat(filePath);
    const data = await fsPromises.readFile(filePath);
    const securityHash = crypto.createHash('sha256').update(data).digest('hex');
    const format = detectFormatFromPath(filePath);

    const job: PipelineJob = {
      id: `daemon-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
      filePath,
      fileName: path.basename(filePath),
      fileSizeBytes: stat.size,
      stage: 'queued',
      format,
      securityHash,
      createdAt: now(),
      allocatedMemoryBytes: 0,
      vectorsCount: 0,
      metadata,
    };

    this.activeJobs.set(job.id, job);
    this.backgroundQueue.push(job.id);

    log.info('Job submitted', { id: job.id, file: job.fileName, size: stat.size, format });
    this.emit('job:submitted', job);

    // Trigger processing if pool isn't saturated
    if (!this.isProcessing) {
      void this.processNextJob();
    }

    return job;
  }

  /**
   * Submit a buffer directly (for in-memory pipeline from HotFolder detection).
   */
  async submitBuffer(
    buffer: Buffer,
    fileName: string,
    metadata: Record<string, string> = {},
  ): Promise<PipelineJob> {
    const format = detectFormatFromPath(fileName);
    const securityHash = crypto.createHash('sha256').update(buffer).digest('hex');

    const job: PipelineJob = {
      id: `daemon-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
      filePath: `memory://${fileName}`,
      fileName,
      fileSizeBytes: buffer.byteLength,
      stage: 'queued',
      format,
      securityHash,
      createdAt: now(),
      allocatedMemoryBytes: 0,
      vectorsCount: 0,
      metadata,
    };

    this.activeJobs.set(job.id, job);

    // Process immediately for in-memory submissions
    void this.processBufferJob(job, buffer);

    return job;
  }

  // ── Background Processing Loop ───────────────────────────────────────────

  private async processNextJob(): Promise<void> {
    if (this.backgroundQueue.length === 0) {
      this.isProcessing = false;
      return;
    }

    // Check concurrency limit
    if (this.activeJobs.size >= this.config.maxConcurrentJobs) {
      this.isProcessing = false;
      return;
    }

    this.isProcessing = true;
    const jobId = this.backgroundQueue.shift()!;
    const job = this.activeJobs.get(jobId);
    if (!job) {
      await this.processNextJob();
      return;
    }

    try {
      await this.runPipeline(job);
    } catch (err) {
      this.handleJobFailure(job, err instanceof Error ? err : new Error(String(err)));
    }

    // Recurse to drain remaining queue
    await this.processNextJob();
  }

  // ── Core Pipeline ─────────────────────────────────────────────────────────

  private async runPipeline(job: PipelineJob): Promise<void> {
    job.startedAt = now();
    this.emit('job:started', job);

    // ── Stage 1: File Ingestion ────────────────────────────────────────────
    this.setStage(job, 'ingesting');
    const buffer = await fsPromises.readFile(job.filePath);
    if (buffer.byteLength === 0) {
      throw new Error('File is empty after ingestion');
    }

    // ── Stage 2: Import Authority Gate ─────────────────────────────────────
    this.setStage(job, 'authority-import');
    const importReport = validateImportAuthority({
      buffer,
      filePath: job.filePath,
      expectedFormat: job.format,
    });
    job.importReport = importReport;

    if (importReport.verdict === 'reject') {
      this.quarantineJob(job, `Import authority rejected: ${importReport.reason}`);
      return;
    }

    // ── Stage 3: Geometry Authority Gate ───────────────────────────────────
    this.setStage(job, 'authority-geometry');
    const vectors = extractVectorsFromBuffer(buffer, job.format);
    job.vectorsCount = vectors.length;

    const geometryReport = validateGeometryAuthority({
      vectors,
      widthMm: 610, // Default 24" roll width — would come from metadata
      heightMm: Math.max(1, Math.ceil(buffer.byteLength / 610)),
      sourceHash: job.securityHash,
    });
    job.geometryReport = geometryReport;

    if (geometryReport.verdict === 'reject') {
      this.quarantineJob(job, `Geometry authority rejected: ${geometryReport.reason}`);
      return;
    }

    // ── Stage 4: Memory Allocation ─────────────────────────────────────────
    this.setStage(job, 'memory-alloc');
    const requiredBytes = importReport.inferredMemoryBytes + geometryReport.inferredMemoryBytes;
    if (this.allocatedMemoryBytes + requiredBytes > this.config.maxMemoryBytes) {
      throw new Error(`Insufficient memory: need ${(requiredBytes / 1024 / 1024).toFixed(0)} MB, `
        + `available ${((this.config.maxMemoryBytes - this.allocatedMemoryBytes) / 1024 / 1024).toFixed(0)} MB`);
    }
    this.allocatedMemoryBytes += requiredBytes;
    job.allocatedMemoryBytes = requiredBytes;

    // ── Stage 5: Engine Dispatch ───────────────────────────────────────────
    if (this.config.enableEngineDispatch) {
      this.setStage(job, 'engine-dispatch');
      this.emit('engine:dispatch', { jobId: job.id, vectors, format: job.format });
      this.setStage(job, 'engine-processing');

      // Simulate engine processing (real implementation calls Rust via N-API)
      await this.simulateEngineProcessing(job);
    }

    // ── Stage 6: Result Pipeline ───────────────────────────────────────────
    this.setStage(job, 'result-pipeline');
    this.emit('pipeline:result', {
      jobId: job.id,
      vectorsCount: job.vectorsCount,
      memoryBytes: job.allocatedMemoryBytes,
      verdict: importReport.verdict === 'pass' && geometryReport.verdict === 'pass'
        ? 'pass' : 'quarantine',
    });

    // ── Stage 7: Complete ──────────────────────────────────────────────────
    this.setStage(job, 'completed');
    job.completedAt = now();

    // Release memory
    this.allocatedMemoryBytes -= requiredBytes;
    this.totalJobsProcessed++;

    this.activeJobs.delete(job.id);
    this.completedJobs.push(job);
    if (this.completedJobs.length > 1000) this.completedJobs.shift();

    this.emit('job:completed', job);
    log.info('Job completed', {
      id: job.id,
      file: job.fileName,
      vectors: job.vectorsCount,
      memoryMB: (requiredBytes / 1024 / 1024).toFixed(1),
      durationMs: new Date(job.completedAt).getTime() - new Date(job.startedAt!).getTime(),
    });
  }

  private async processBufferJob(job: PipelineJob, buffer: Buffer): Promise<void> {
    job.startedAt = now();
    this.emit('job:started', job);

    try {
      // Import gate
      this.setStage(job, 'authority-import');
      const importReport = validateImportAuthority({ buffer, filePath: job.filePath });
      job.importReport = importReport;

      if (importReport.verdict === 'reject') {
        this.quarantineJob(job, `Import authority rejected: ${importReport.reason}`);
        return;
      }

      // Geometry gate
      this.setStage(job, 'authority-geometry');
      const vectors = extractVectorsFromBuffer(buffer, job.format);
      job.vectorsCount = vectors.length;

      const geometryReport = validateGeometryAuthority({
        vectors,
        widthMm: 610,
        heightMm: Math.max(1, Math.ceil(buffer.byteLength / 610)),
        sourceHash: job.securityHash,
      });
      job.geometryReport = geometryReport;

      if (geometryReport.verdict === 'reject') {
        this.quarantineJob(job, `Geometry authority rejected: ${geometryReport.reason}`);
        return;
      }

      // Memory alloc
      this.setStage(job, 'memory-alloc');
      const requiredBytes = importReport.inferredMemoryBytes + geometryReport.inferredMemoryBytes;
      this.allocatedMemoryBytes += requiredBytes;
      job.allocatedMemoryBytes = requiredBytes;

      // Engine dispatch
      if (this.config.enableEngineDispatch) {
        this.setStage(job, 'engine-dispatch');
        this.emit('engine:dispatch', { jobId: job.id, vectors, format: job.format });
        this.setStage(job, 'engine-processing');
        await this.simulateEngineProcessing(job);
      }

      // Complete
      this.setStage(job, 'completed');
      job.completedAt = now();
      this.allocatedMemoryBytes -= requiredBytes;
      this.totalJobsProcessed++;
      this.activeJobs.delete(job.id);
      this.completedJobs.push(job);
      this.emit('job:completed', job);
    } catch (err) {
      this.handleJobFailure(job, err instanceof Error ? err : new Error(String(err)));
    }
  }

  // ── Helpers ───────────────────────────────────────────────────────────────

  private setStage(job: PipelineJob, stage: PipelineStage): void {
    job.stage = stage;
    this.emit('job:stage', { jobId: job.id, stage });
  }

  private quarantineJob(job: PipelineJob, reason: string): void {
    job.stage = 'quarantined';
    job.overallVerdict = 'quarantine';
    job.error = reason;
    job.completedAt = now();
    this.totalJobsFailed++;

    this.activeJobs.delete(job.id);
    this.emit('job:quarantined', { jobId: job.id, reason, file: job.fileName });
    log.warn('Job quarantined', { id: job.id, file: job.fileName, reason });
  }

  private handleJobFailure(job: PipelineJob, error: Error): void {
    job.stage = 'failed';
    job.error = error.message;
    job.completedAt = now();
    this.totalJobsFailed++;

    this.activeJobs.delete(job.id);
    this.emit('job:failed', { jobId: job.id, error: error.message, file: job.fileName });
    log.error('Job failed', error, { id: job.id, file: job.fileName, stage: job.stage });
  }

  private async simulateEngineProcessing(job: PipelineJob): Promise<void> {
    // In production: call Rust titangeometry / truepath via N-API bridge
    // For now, simulate processing time proportional to vector count
    const processingMs = Math.min(job.vectorsCount * 0.001, 5000);
    await new Promise(r => setTimeout(r, Math.max(processingMs, 10)));
  }

  // ── Public API ────────────────────────────────────────────────────────────

  cancelJob(jobId: string): boolean {
    const job = this.activeJobs.get(jobId);
    if (!job) return false;
    job.stage = 'failed';
    job.error = 'Cancelled by user';
    job.completedAt = now();
    this.activeJobs.delete(jobId);
    this.emit('job:cancelled', { jobId });
    return true;
  }

  getJob(jobId: string): PipelineJob | undefined {
    return this.activeJobs.get(jobId) ?? this.completedJobs.find(j => j.id === jobId);
  }

  getActiveJobs(): PipelineJob[] {
    return [...this.activeJobs.values()];
  }

  getCompletedJobs(): PipelineJob[] {
    return [...this.completedJobs];
  }

  getStats() {
    return {
      activeJobs: this.activeJobs.size,
      queuedJobs: this.backgroundQueue.length,
      totalProcessed: this.totalJobsProcessed,
      totalFailed: this.totalJobsFailed,
      allocatedMemoryBytes: this.allocatedMemoryBytes,
      maxMemoryBytes: this.config.maxMemoryBytes,
      memoryUtilizationPercent: Math.round(this.allocatedMemoryBytes / this.config.maxMemoryBytes * 1000) / 10,
      uptimeMs: Math.round(process.uptime() * 1000),
      startedAt: this.startedAt,
    };
  }

  reset(): void {
    this.backgroundQueue.length = 0;
    this.activeJobs.clear();
    this.completedJobs.length = 0;
    this.allocatedMemoryBytes = 0;
    this.totalJobsProcessed = 0;
    this.totalJobsFailed = 0;
  }
}

// ── Format Detection ─────────────────────────────────────────────────────────

function detectFormatFromPath(filePath: string): FileFormat {
  const ext = path.extname(filePath).toLowerCase();
  const map: Record<string, FileFormat> = {
    '.pdf': 'pdf', '.ai': 'ai', '.eps': 'eps', '.svg': 'svg', '.dxf': 'dxf',
    '.tiff': 'tiff', '.tif': 'tiff', '.png': 'png', '.jpg': 'jpg', '.jpeg': 'jpg', '.bmp': 'bmp',
  };
  return map[ext] ?? 'unknown';
}

// ── Vector Extraction (simplified — real impl uses Rust engine) ─────────────

function extractVectorsFromBuffer(
  buffer: Buffer,
  format: FileFormat,
): Array<{ x: number; y: number; command: string }> {
  const vectors: Array<{ x: number; y: number; command: string }> = [];

  if (format === 'svg' || format === 'dxf') {
    // Simplified path extraction from text-based formats
    const text = buffer.toString('utf-8', 0, Math.min(buffer.byteLength, 10_000_000));
    const pathRegex = /[-+]?\d*\.?\d+[,\s][-+]?\d*\.?\d+/g;
    let match: RegExpExecArray | null;
    let idx = 0;
    while ((match = pathRegex.exec(text)) !== null && idx < 100_000) {
      const parts = match[0].split(/[,\s]+/);
      if (parts.length >= 2) {
        const x = parseFloat(parts[0]!);
        const y = parseFloat(parts[1]!);
        if (Number.isFinite(x) && Number.isFinite(y)) {
          vectors.push({ x, y, command: idx === 0 ? 'M' : 'L' });
          idx++;
        }
      }
    }
  }

  return vectors;
}
