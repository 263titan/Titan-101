import Database from 'better-sqlite3';
import path from 'path';
import os from 'os';
import fs from 'fs';
import { createLogger, generateId, now } from '@titan/common';
import type { JobPriority } from '@titan/common';
const log = createLogger('titanflow:queue');

export interface QueuedJob {
  id: string; pipelineId: string; assetPaths: string[];
  metadata: Record<string, string>; priority: JobPriority;
  status: 'pending'|'running'|'completed'|'failed'|'cancelled';
  attempt: number; maxAttempts: number; enqueuedAt: string;
  startedAt?: string; completedAt?: string; errorMessage?: string;
  progress: number; currentStep: string; deviceId?: string;
}

export class JobQueue {
  private readonly db: Database.Database;

  constructor(dataDir?: string) {
    const dir = dataDir ?? path.join(os.homedir(), '.titan', 'titanflow');
    fs.mkdirSync(dir, { recursive: true });
    this.db = new Database(path.join(dir, 'queue.db'));
    this.db.pragma('journal_mode = WAL');
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS jobs (
        id TEXT PRIMARY KEY, pipeline_id TEXT NOT NULL,
        asset_paths TEXT NOT NULL DEFAULT '[]', metadata TEXT NOT NULL DEFAULT '{}',
        priority TEXT NOT NULL DEFAULT 'normal', status TEXT NOT NULL DEFAULT 'pending',
        attempt INTEGER NOT NULL DEFAULT 0, max_attempts INTEGER NOT NULL DEFAULT 3,
        enqueued_at TEXT NOT NULL, started_at TEXT, completed_at TEXT, error_message TEXT,
        progress REAL NOT NULL DEFAULT 0, current_step TEXT NOT NULL DEFAULT '', device_id TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_q_status   ON jobs(status, priority);
      CREATE INDEX IF NOT EXISTS idx_q_pipeline ON jobs(pipeline_id, status);
    `);
  }

  enqueue(params: { pipelineId: string; assetPaths: string[]; metadata?: Record<string,string>; priority?: JobPriority; maxAttempts?: number }): QueuedJob {
    const id = generateId();
    const enqueuedAt = now();
    this.db.prepare(`INSERT INTO jobs (id,pipeline_id,asset_paths,metadata,priority,status,attempt,max_attempts,enqueued_at,progress,current_step) VALUES (?,?,?,?,?,'pending',0,?,?,0,'queued')`)
      .run(id, params.pipelineId, JSON.stringify(params.assetPaths ?? []), JSON.stringify(params.metadata ?? {}), params.priority ?? 'normal', params.maxAttempts ?? 3, enqueuedAt);
    log.info('Job enqueued', { jobId: id, pipeline: params.pipelineId, priority: params.priority ?? 'normal' });
    return this.getById(id)!;
  }

  getNext(): QueuedJob | null {
    const row = this.db.prepare(`SELECT * FROM jobs WHERE status='pending' ORDER BY CASE priority WHEN 'urgent' THEN 4 WHEN 'high' THEN 3 WHEN 'normal' THEN 2 ELSE 1 END DESC, enqueued_at ASC LIMIT 1`).get() as Record<string,unknown>|undefined;
    return row ? this._row(row) : null;
  }

  getById(id: string): QueuedJob | null {
    const row = this.db.prepare('SELECT * FROM jobs WHERE id=?').get(id) as Record<string,unknown>|undefined;
    return row ? this._row(row) : null;
  }

  updateProgress(id: string, progress: number, step: string): void {
    this.db.prepare('UPDATE jobs SET progress=?,current_step=? WHERE id=?').run(progress, step, id);
  }

  markRunning(id: string): void { this.db.prepare(`UPDATE jobs SET status='running',started_at=?,attempt=attempt+1 WHERE id=?`).run(now(), id); }

  markCompleted(id: string): void {
    this.db.prepare(`UPDATE jobs SET status='completed',completed_at=?,progress=100,current_step='done' WHERE id=?`).run(now(), id);
    log.info('Job completed', { jobId: id });
  }

  markFailed(id: string, error: string): void {
    const job = this.getById(id);
    if (!job) return;
    const retry = job.attempt < job.maxAttempts;
    this.db.prepare(`UPDATE jobs SET status=?,error_message=?,current_step='failed' WHERE id=?`).run(retry ? 'pending' : 'failed', error, id);
    if (retry) log.warn('Job will retry', { jobId: id }); else log.error('Job failed permanently', undefined, { jobId: id });
  }

  cancel(id: string): boolean {
    return this.db.prepare(`UPDATE jobs SET status='cancelled',current_step='cancelled' WHERE id=? AND status IN ('pending','running')`).run(id).changes > 0;
  }

  list(filter: { status?: string; limit?: number } = {}): QueuedJob[] {
    const where = filter.status ? 'WHERE status=?' : '';
    const params: unknown[] = filter.status ? [filter.status, filter.limit ?? 50] : [filter.limit ?? 50];
    return (this.db.prepare(`SELECT * FROM jobs ${where} ORDER BY enqueued_at DESC LIMIT ?`).all(...params) as Record<string,unknown>[]).map(r => this._row(r));
  }

  stats(): { pending: number; running: number; completed: number; failed: number } {
    const rows = this.db.prepare(`SELECT status, COUNT(*) as cnt FROM jobs GROUP BY status`).all() as { status: string; cnt: number }[];
    const m: Record<string,number> = {};
    rows.forEach(r => { m[r.status] = r.cnt; });
    return { pending: m['pending']??0, running: m['running']??0, completed: m['completed']??0, failed: m['failed']??0 };
  }

  private _row(r: Record<string,unknown>): QueuedJob {
    return {
      id: r['id'] as string, pipelineId: r['pipeline_id'] as string,
      assetPaths: JSON.parse(r['asset_paths'] as string ?? '[]') as string[],
      metadata: JSON.parse(r['metadata'] as string ?? '{}') as Record<string,string>,
      priority: r['priority'] as JobPriority, status: r['status'] as QueuedJob['status'],
      attempt: r['attempt'] as number, maxAttempts: r['max_attempts'] as number,
      enqueuedAt: r['enqueued_at'] as string, startedAt: r['started_at'] as string|undefined,
      completedAt: r['completed_at'] as string|undefined, errorMessage: r['error_message'] as string|undefined,
      progress: r['progress'] as number, currentStep: r['current_step'] as string,
      deviceId: r['device_id'] as string|undefined,
    };
  }

  close(): void { this.db.close(); }
}
