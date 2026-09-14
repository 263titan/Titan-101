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

export interface StoredNozzleHealth {
  id?: number;
  deviceId: string;
  component: string;
  dropoutRatio: number;
  missingNozzles: number;
  cloggedNozzles: number;
  totalNozzles: number;
  sampledAt: number;
}

export type AlertSeverity = 'info' | 'warning' | 'critical';

export interface StoredDeviceAlert {
  id?: number;
  deviceId: string;
  severity: AlertSeverity;
  category: string;
  code: string;
  message: string;
  payload: string;
  occurredAt: number;
  acknowledgedAt: number | null;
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
CREATE TABLE IF NOT EXISTS nozzle_health (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id TEXT NOT NULL,
  component TEXT NOT NULL DEFAULT 'Print Head',
  dropout_ratio REAL NOT NULL,
  missing_nozzles INTEGER NOT NULL DEFAULT 0,
  clogged_nozzles INTEGER NOT NULL DEFAULT 0,
  total_nozzles INTEGER NOT NULL DEFAULT 0,
  sampled_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_nozzle_device_ts
  ON nozzle_health(device_id, sampled_at);
CREATE TABLE IF NOT EXISTS device_alerts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info',
  category TEXT NOT NULL,
  code TEXT NOT NULL,
  message TEXT NOT NULL,
  payload TEXT NOT NULL DEFAULT '{}',
  occurred_at INTEGER NOT NULL,
  acknowledged_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_alerts_device_ts
  ON device_alerts(device_id, occurred_at);
CREATE INDEX IF NOT EXISTS idx_alerts_ts
  ON device_alerts(occurred_at);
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

  // ── Windowed queries (trend charts / history feeds) ─────────────────────

  getHistorySince(deviceId: string, sinceMs: number, limit = 5000): StoredHealthObservation[] {
    const rows = this.db
      .prepare(
        `SELECT id, device_id AS deviceId, component, health_index AS healthIndex,
                piezo_fatigue AS piezoFatigue, thermal_shock AS thermalShock,
                drive_voltage_offset AS driveVoltageOffset, sampled_at AS sampledAt
         FROM health_observations
         WHERE device_id = ? AND sampled_at >= ?
         ORDER BY sampled_at ASC
         LIMIT ?`,
      )
      .all(deviceId, sinceMs, limit) as StoredHealthObservation[];
    return rows;
  }

  getForecastSince(deviceId: string, component: string, sinceMs: number, limit = 5000): StoredRulForecast[] {
    const rows = this.db
      .prepare(
        `SELECT id, device_id AS deviceId, component, rul_hours AS rulHours,
                confidence, calculated_at AS calculatedAt
         FROM rul_forecasts
         WHERE device_id = ? AND component = ? AND calculated_at >= ?
         ORDER BY calculated_at ASC
         LIMIT ?`,
      )
      .all(deviceId, component, sinceMs, limit) as StoredRulForecast[];
    return rows;
  }

  countObservationsSince(sinceMs: number): number {
    const row = this.db
      .prepare('SELECT COUNT(*) AS n FROM health_observations WHERE sampled_at >= ?')
      .get(sinceMs) as { n: number };
    return row.n;
  }

  // ── Nozzle health ────────────────────────────────────────────────────────

  recordNozzleHealth(entry: StoredNozzleHealth): number {
    const result = this.db
      .prepare(
        `INSERT INTO nozzle_health
           (device_id, component, dropout_ratio, missing_nozzles, clogged_nozzles, total_nozzles, sampled_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        entry.deviceId,
        entry.component,
        entry.dropoutRatio,
        entry.missingNozzles,
        entry.cloggedNozzles,
        entry.totalNozzles,
        entry.sampledAt,
      );
    return Number(result.lastInsertRowid);
  }

  getNozzleHistory(deviceId: string, limit = 90): StoredNozzleHealth[] {
    const rows = this.db
      .prepare(
        `SELECT id, device_id AS deviceId, component, dropout_ratio AS dropoutRatio,
                missing_nozzles AS missingNozzles, clogged_nozzles AS cloggedNozzles,
                total_nozzles AS totalNozzles, sampled_at AS sampledAt
         FROM nozzle_health
         WHERE device_id = ?
         ORDER BY sampled_at ASC
         LIMIT ?`,
      )
      .all(deviceId, limit) as StoredNozzleHealth[];
    return rows;
  }

  latestNozzleByDevice(): Map<string, StoredNozzleHealth> {
    const rows = this.db
      .prepare(
        `SELECT id, device_id AS deviceId, component, dropout_ratio AS dropoutRatio,
                missing_nozzles AS missingNozzles, clogged_nozzles AS cloggedNozzles,
                total_nozzles AS totalNozzles, sampled_at AS sampledAt
         FROM nozzle_health AS n
         WHERE sampled_at = (
           SELECT MAX(sampled_at) FROM nozzle_health WHERE device_id = n.device_id
         )`,
      )
      .all() as StoredNozzleHealth[];
    return new Map(rows.map((row) => [row.deviceId, row]));
  }

  // ── Device alerts feed ───────────────────────────────────────────────────

  recordAlert(entry: StoredDeviceAlert): number {
    const result = this.db
      .prepare(
        `INSERT INTO device_alerts
           (device_id, severity, category, code, message, payload, occurred_at, acknowledged_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        entry.deviceId,
        entry.severity,
        entry.category,
        entry.code,
        entry.message,
        entry.payload,
        entry.occurredAt,
        entry.acknowledgedAt,
      );
    return Number(result.lastInsertRowid);
  }

  acknowledgeAlert(id: number): boolean {
    const result = this.db
      .prepare(`UPDATE device_alerts SET acknowledged_at = ? WHERE id = ? AND acknowledged_at IS NULL`)
      .run(Date.now(), id);
    return result.changes > 0;
  }

  getAlerts(opts: { deviceId?: string; sinceMs?: number; limit?: number } = {}): StoredDeviceAlert[] {
    const { deviceId, sinceMs, limit } = opts;
    let sql =
      `SELECT id, device_id AS deviceId, severity, category, code, message, payload,
              occurred_at AS occurredAt, acknowledged_at AS acknowledgedAt
       FROM device_alerts`;
    const where: string[] = [];
    const params: Array<string | number> = [];
    if (deviceId) {
      where.push('device_id = ?');
      params.push(deviceId);
    }
    if (sinceMs !== undefined) {
      where.push('occurred_at >= ?');
      params.push(sinceMs);
    }
    if (where.length) sql += ` WHERE ${where.join(' AND ')}`;
    sql += ' ORDER BY occurred_at DESC LIMIT ?';
    params.push(limit ?? 100);
    return this.db.prepare(sql).all(...params) as StoredDeviceAlert[];
  }

  countAlertsSince(sinceMs: number): number {
    const row = this.db
      .prepare('SELECT COUNT(*) AS n FROM device_alerts WHERE occurred_at >= ?')
      .get(sinceMs) as { n: number };
    return row.n;
  }

  pruneAlerts(retentionDays = 90): number {
    const cutoff = Date.now() - retentionDays * 86400000;
    const result = this.db.prepare('DELETE FROM device_alerts WHERE occurred_at < ?').run(cutoff);
    return Number(result.changes);
  }

  close(): void {
    if (this.owned) this.db.close();
  }
}