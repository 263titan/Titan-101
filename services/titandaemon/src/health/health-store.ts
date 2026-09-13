import Database from 'better-sqlite3';

export interface StoredHealthObservation {
  id?: number;
  deviceId: string;
  component: string;
  healthIndex: number;
  piezoFatigue: number;
  thermalShock: number;
  driveVoltageOffset: number;
  sampledAt: number;
}

export interface StoredRulForecast {
  id?: number;
  deviceId: string;
  component: string;
  rulHours: number;
  confidence: number;
  calculatedAt: number;
}

const COMPONENT_ERROR = new Error('HealthStore requires a database path');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS health_observations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id TEXT NOT NULL,
  component TEXT NOT NULL DEFAULT 'Print Head',
  health_index REAL NOT NULL,
  piezo_fatigue REAL NOT NULL DEFAULT 0,
  thermal_shock REAL NOT NULL DEFAULT 0,
  drive_voltage_offset REAL NOT NULL DEFAULT 0,
  sampled_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_health_obs_device_ts
  ON health_observations(device_id, sampled_at);
CREATE TABLE IF NOT EXISTS rul_forecasts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id TEXT NOT NULL,
  component TEXT NOT NULL DEFAULT 'Print Head',
  rul_hours REAL NOT NULL,
  confidence REAL NOT NULL,
  calculated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_rul_device_component_ts
  ON rul_forecasts(device_id, component, calculated_at);
`;

export class HealthStore {
  private readonly db: Database.Database;
  private readonly owned: boolean;

  constructor(dbPath?: string, existing?: Database.Database) {
    if (existing) {
      this.db = existing;
      this.owned = false;
    } else {
      if (!dbPath) throw COMPONENT_ERROR;
      this.db = new Database(dbPath);
      this.owned = true;
    }
    this.db.pragma('journal_mode = WAL');
    this.db.exec(SCHEMA);
  }

  recordObservation(entry: StoredHealthObservation): number {
    const result = this.db
      .prepare(
        `INSERT INTO health_observations
           (device_id, component, health_index, piezo_fatigue, thermal_shock, drive_voltage_offset, sampled_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        entry.deviceId,
        entry.component,
        entry.healthIndex,
        entry.piezoFatigue,
        entry.thermalShock,
        entry.driveVoltageOffset,
        entry.sampledAt,
      );
    return Number(result.lastInsertRowid);
  }

  getHistory(deviceId: string, limit = 90): StoredHealthObservation[] {
    const rows = this.db
      .prepare(
        `SELECT id, device_id AS deviceId, component, health_index AS healthIndex,
                piezo_fatigue AS piezoFatigue, thermal_shock AS thermalShock,
                drive_voltage_offset AS driveVoltageOffset, sampled_at AS sampledAt
         FROM health_observations
         WHERE device_id = ?
         ORDER BY sampled_at ASC
         LIMIT ?`,
      )
      .all(deviceId, limit) as StoredHealthObservation[];
    return rows;
  }

  latestByDevice(): Map<string, StoredHealthObservation> {
    const rows = this.db
      .prepare(
        `SELECT id, device_id AS deviceId, component, health_index AS healthIndex,
                piezo_fatigue AS piezoFatigue, thermal_shock AS thermalShock,
                drive_voltage_offset AS driveVoltageOffset, sampled_at AS sampledAt
         FROM health_observations AS o
         WHERE sampled_at = (
           SELECT MAX(sampled_at) FROM health_observations WHERE device_id = o.device_id
         )`,
      )
      .all() as StoredHealthObservation[];
    return new Map(rows.map((row) => [row.deviceId, row]));
  }

  count(deviceId?: string): number {
    const row = (
      deviceId
        ? this.db.prepare('SELECT COUNT(*) AS n FROM health_observations WHERE device_id = ?').get(deviceId)
        : this.db.prepare('SELECT COUNT(*) AS n FROM health_observations').get()
    ) as { n: number };
    return row.n;
  }

  prune(retentionDays = 180): number {
    const cutoff = Date.now() - retentionDays * 86400000;
    const obs = this.db.prepare('DELETE FROM health_observations WHERE sampled_at < ?').run(cutoff);
    const rul = this.db.prepare('DELETE FROM rul_forecasts WHERE calculated_at < ?').run(cutoff);
    return Number(obs.changes) + Number(rul.changes);
  }

  recordRulForecast(forecast: StoredRulForecast): number {
    const result = this.db
      .prepare(
        `INSERT INTO rul_forecasts
           (device_id, component, rul_hours, confidence, calculated_at)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(
        forecast.deviceId,
        forecast.component,
        forecast.rulHours,
        forecast.confidence,
        forecast.calculatedAt,
      );
    return Number(result.lastInsertRowid);
  }

  getForecastHistory(deviceId: string, component: string, limit = 30): StoredRulForecast[] {
    const rows = this.db
      .prepare(
        `SELECT id, device_id AS deviceId, component, rul_hours AS rulHours,
                confidence, calculated_at AS calculatedAt
         FROM rul_forecasts
         WHERE device_id = ? AND component = ?
         ORDER BY calculated_at ASC
         LIMIT ?`,
      )
      .all(deviceId, component, limit) as StoredRulForecast[];
    return rows;
  }

  close(): void {
    if (this.owned) this.db.close();
  }
}