// ─────────────────────────────────────────────────────────────────────────────
// Health history store — durable SQLite persistence for device health
// observations backing RUL predictions, depletion forecasts, and trends.
// ─────────────────────────────────────────────────────────────────────────────
import Database from 'better-sqlite3';
import type { HealthObservation } from './predictive-model.js';

export interface StoredHealthObservation extends HealthObservation {
  deviceId: string;
  trend: 'improving' | 'stable' | 'degrading';
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS health_observations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id TEXT NOT NULL,
  ts INTEGER NOT NULL,
  health REAL NOT NULL,
  trend TEXT NOT NULL DEFAULT 'stable',
  job_count INTEGER NOT NULL DEFAULT 0,
  operating_hours REAL NOT NULL DEFAULT 0,
  source TEXT NOT NULL DEFAULT 'seed'
);
CREATE INDEX IF NOT EXISTS idx_health_device_ts
  ON health_observations(device_id, ts);
`;

/** SQLite-backed append-only store for per-device health observations. */
export class HealthStore {
  private readonly db: Database.Database;
  private readonly owned: boolean;

  constructor(dbPath?: string, existing?: Database.Database) {
    if (existing) {
      this.db = existing;
      this.owned = false;
    } else {
      if (!dbPath) throw new Error('HealthStore requires a database path');
      this.db = new Database(dbPath);
      this.owned = true;
    }
    this.db.pragma('journal_mode = WAL');
    this.db.exec(SCHEMA);
  }

  /** Append one observation. Returns the row id. */
  recordObservation(entry: StoredHealthObservation & { source?: string }): number {
    const result = this.db
      .prepare(
        `INSERT INTO health_observations
           (device_id, ts, health, trend, job_count, operating_hours, source)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        entry.deviceId,
        entry.timestamp,
        entry.health,
        entry.trend,
        entry.jobCount,
        entry.operatingHours,
        entry.source ?? 'api',
      );
    return Number(result.lastInsertRowid);
  }

  /** Most-recent-first history for a device, capped at `limit` rows. */
  getHistory(deviceId: string, limit = 90): StoredHealthObservation[] {
    const rows = this.db
      .prepare(
        `SELECT device_id AS deviceId, ts AS timestamp, health, trend,
                job_count AS jobCount, operating_hours AS operatingHours
         FROM health_observations
         WHERE device_id = ?
         ORDER BY ts DESC
         LIMIT ?`,
      )
      .all(deviceId, limit) as StoredHealthObservation[];
    return rows.reverse();
  }

  /** Newest observation per known device. */
  latestByDevice(): Map<string, StoredHealthObservation> {
    const rows = this.db
      .prepare(
        `SELECT device_id AS deviceId, ts AS timestamp, health, trend,
                job_count AS jobCount, operating_hours AS operatingHours
         FROM health_observations AS o
         WHERE ts = (
           SELECT MAX(ts) FROM health_observations WHERE device_id = o.device_id
         )`,
      )
      .all() as StoredHealthObservation[];
    return new Map(rows.map((row) => [row.deviceId, row]));
  }

  /** Row count for a device (used to detect first-run seeding). */
  count(deviceId?: string): number {
    const row = (
      deviceId
        ? this.db.prepare('SELECT COUNT(*) AS n FROM health_observations WHERE device_id = ?').get(deviceId)
        : this.db.prepare('SELECT COUNT(*) AS n FROM health_observations').get()
    ) as { n: number };
    return row.n;
  }

  /** Delete observations older than `retentionDays`. Returns rows removed. */
  prune(retentionDays = 180): number {
    const cutoff = Date.now() - retentionDays * 86400000;
    const result = this.db.prepare('DELETE FROM health_observations WHERE ts < ?').run(cutoff);
    return Number(result.changes);
  }

  close(): void {
    if (this.owned) this.db.close();
  }
}
