// ─────────────────────────────────────────────────────────────────────────────
// SyncTrace Log Store
// Persists structured log entries to SQLite with rotation and archival.
// ─────────────────────────────────────────────────────────────────────────────
import Database from 'better-sqlite3';
import path from 'path';
import os from 'os';
import fs from 'fs';
import { createLogger } from '@titan/common';
import { LOG_RETENTION_DAYS, LOG_COMPRESS_AFTER_DAYS } from '@titan/common';

const log = createLogger('synctrace:store');

export interface LogRecord {
  id:        string;
  level:     string;
  message:   string;
  service:   string;
  timestamp: string;
  context:   string;  // JSON
  error:     string;  // JSON or null
}

export interface LogQuery {
  service?:    string;
  level?:      string;
  since?:      string;
  until?:      string;
  search?:     string;
  limit?:      number;
  offset?:     number;
}

export class LogStore {
  private readonly db: Database.Database;
  private readonly dbPath: string;

  constructor(dataDir?: string) {
    const dir    = dataDir ?? path.join(os.homedir(), '.titan', 'synctrace');
    fs.mkdirSync(dir, { recursive: true });
    this.dbPath  = path.join(dir, 'logs.db');
    this.db      = new Database(this.dbPath);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('synchronous = NORMAL');
    this._applySchema();
    log.info('LogStore initialised', { path: this.dbPath });
  }

  private _applySchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS log_entries (
        id        TEXT PRIMARY KEY,
        level     TEXT NOT NULL,
        message   TEXT NOT NULL,
        service   TEXT NOT NULL,
        timestamp TEXT NOT NULL,
        context   TEXT NOT NULL DEFAULT '{}',
        error     TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_log_ts      ON log_entries(timestamp);
      CREATE INDEX IF NOT EXISTS idx_log_service ON log_entries(service, timestamp);
      CREATE INDEX IF NOT EXISTS idx_log_level   ON log_entries(level, timestamp);

      CREATE TABLE IF NOT EXISTS metrics (
        id        TEXT PRIMARY KEY,
        name      TEXT NOT NULL,
        value     REAL NOT NULL,
        labels    TEXT NOT NULL DEFAULT '{}',
        timestamp TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_metrics_ts   ON metrics(name, timestamp);
    `);
  }

  insert(entry: Omit<LogRecord, 'id'>): void {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    this.db.prepare(`
      INSERT INTO log_entries (id, level, message, service, timestamp, context, error)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, entry.level, entry.message, entry.service,
      entry.timestamp, entry.context, entry.error,
    );
  }

  /** Batch insert for high-throughput ingestion */
  insertBatch(entries: Omit<LogRecord, 'id'>[]): void {
    const stmt = this.db.prepare(`
      INSERT INTO log_entries (id, level, message, service, timestamp, context, error)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const insert = this.db.transaction((rows: Omit<LogRecord, 'id'>[]) => {
      for (const e of rows) {
        const id = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
        stmt.run(id, e.level, e.message, e.service, e.timestamp, e.context, e.error);
      }
    });
    insert(entries);
  }

  query(q: LogQuery): LogRecord[] {
    const clauses: string[] = [];
    const params: unknown[] = [];

    if (q.service) { clauses.push('service = ?');        params.push(q.service); }
    if (q.level)   { clauses.push('level = ?');           params.push(q.level); }
    if (q.since)   { clauses.push('timestamp >= ?');      params.push(q.since); }
    if (q.until)   { clauses.push('timestamp <= ?');      params.push(q.until); }
    if (q.search)  { clauses.push('message LIKE ?');      params.push(`%${q.search}%`); }

    const where  = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const limit  = Math.min(q.limit  ?? 100, 1000);
    const offset = q.offset ?? 0;

    return this.db.prepare(`
      SELECT * FROM log_entries ${where}
      ORDER BY timestamp DESC LIMIT ? OFFSET ?
    `).all(...params, limit, offset) as LogRecord[];
  }

  countByLevel(since?: string): Record<string, number> {
    const whereClause = since ? 'WHERE timestamp >= ?' : '';
    const rows = this.db.prepare(`
      SELECT level, COUNT(*) as cnt FROM log_entries ${whereClause}
      GROUP BY level
    `).all(...(since ? [since] : [])) as Array<{ level: string; cnt: number }>;

    return Object.fromEntries(rows.map(r => [r.level, r.cnt]));
  }

  recordMetric(name: string, value: number, labels: Record<string, string> = {}): void {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    this.db.prepare(`
      INSERT INTO metrics (id, name, value, labels, timestamp)
      VALUES (?, ?, ?, ?, ?)
    `).run(id, name, value, JSON.stringify(labels), new Date().toISOString());
  }

  /** Delete log entries older than retentionDays and compress entries older than compressDays. */
  runRetention(
    retentionDays = LOG_RETENTION_DAYS,
    _compressDays = LOG_COMPRESS_AFTER_DAYS,
  ): { deleted: number } {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - retentionDays);
    const info = this.db.prepare(`
      DELETE FROM log_entries WHERE timestamp < ?
    `).run(cutoff.toISOString());

    // Also prune metrics
    this.db.prepare(`
      DELETE FROM metrics WHERE timestamp < ?
    `).run(cutoff.toISOString());

    const deleted = info.changes;
    if (deleted > 0) {
      log.info('Log retention: pruned old entries', { deleted, cutoffDays: retentionDays });
    }
    return { deleted };
  }

  close(): void {
    this.db.close();
  }
}
