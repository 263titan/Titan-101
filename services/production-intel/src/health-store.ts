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

export interface StoredHealthForecast {
  id?: number;
  deviceId: string;
  component: string;
  timestamp: number;
  healthPercent: number;
  remainingHours: number;
  optimisticHours: number;
  pessimisticHours: number;
  confidence: number;
  failureProbability30d: number;
  slopePerHour: number;
  trend: string;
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
CREATE TABLE IF NOT EXISTS health_forecasts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id TEXT NOT NULL,
  component TEXT NOT NULL,
  ts INTEGER NOT NULL,
  health_percent REAL NOT NULL,
  remaining_hours REAL NOT NULL,
  optimistic_hours REAL NOT NULL,
  pessimistic_hours REAL NOT NULL,
  confidence REAL NOT NULL,
  failure_probability_30d REAL NOT NULL,
  slope_per_hour REAL NOT NULL,
  trend TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_forecasts_device_component_ts
  ON health_forecasts(device_id, component, ts);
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

  /** Persist a health forecast. Returns the row id. */
  saveForecast(forecast: StoredHealthForecast): number {
    const result = this.db
      .prepare(
        `INSERT INTO health_forecasts
           (device_id, component, ts, health_percent, remaining_hours, optimistic_hours,
            pessimistic_hours, confidence, failure_probability_30d, slope_per_hour, trend)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        forecast.deviceId,
        forecast.component,
        forecast.timestamp,
        forecast.healthPercent,
        forecast.remainingHours,
        forecast.optimisticHours,
        forecast.pessimisticHours,
        forecast.confidence,
        forecast.failureProbability30d,
        forecast.slopePerHour,
        forecast.trend,
      );
    return Number(result.lastInsertRowid);
  }

  /** Most-recent-first forecast history for a device+component, capped at `limit`. */
  getForecastHistory(deviceId: string, component: string, limit = 90): StoredHealthForecast[] {
    const rows = this.db
      .prepare(
        `SELECT id, device_id AS deviceId, component, ts AS timestamp,
                health_percent AS healthPercent, remaining_hours AS remainingHours,
                optimistic_hours AS optimisticHours, pessimistic_hours AS pessimisticHours,
                confidence, failure_probability_30d AS failureProbability30d,
                slope_per_hour AS slopePerHour, trend
         FROM health_forecasts
         WHERE device_id = ? AND component = ?
         ORDER BY ts DESC
         LIMIT ?`,
      )
      .all(deviceId, component, limit) as StoredHealthForecast[];
    return rows.reverse();
  }

  close(): void {
    if (this.owned) this.db.close();
  }
}
