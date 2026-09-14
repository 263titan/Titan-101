// ─────────────────────────────────────────────────────────────────────────────
// TitanDaemon — Consumable Lifecycle Store
// Tracks ink cartridges and other device consumables across their full
// lifecycle: installation, refills, per-observation snapshots, live levels,
// and depletion forecasts driven by observed consumption-rate regression.
// ─────────────────────────────────────────────────────────────────────────────
import Database from 'better-sqlite3';

export type ConsumableKind = 'ink' | 'printhead' | 'cutter' | 'filter' | 'maintenance';
export type ConsumableStatus = 'ok' | 'low' | 'empty' | 'replaced';

export interface StoredConsumable {
  id?: number;
  deviceId: string;
  name: string;
  kind: ConsumableKind;
  color: string;
  capacityMl: number;
  currentMl: number;
  percentRemaining: number;
  installedAt: number;
  replacedAt: number | null;
}

export interface ConsumableSnapshot {
  id?: number;
  deviceId: string;
  name: string;
  currentMl: number;
  percentRemaining: number;
  sampledAt: number;
}

export interface DepletionForecast {
  name: string;
  currentMl: number;
  percentRemaining: number;
  status: ConsumableStatus;
  rateMlPerHour: number;
  hoursToDepletion: number;
  estimatedDepletionAt: number | null;
  confidence: number;
}

const STORE_ERROR = new Error('ConsumableStore requires a database path');
const LOW_THRESHOLD_PCT = 20;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS consumables (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id TEXT NOT NULL,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'ink',
  color TEXT NOT NULL DEFAULT '',
  capacity_ml REAL NOT NULL DEFAULT 0,
  current_ml REAL NOT NULL DEFAULT 0,
  percent_remaining REAL NOT NULL DEFAULT 100,
  installed_at INTEGER NOT NULL,
  replaced_at INTEGER,
  UNIQUE (device_id, name)
);
CREATE INDEX IF NOT EXISTS idx_consumables_device ON consumables(device_id);
CREATE TABLE IF NOT EXISTS consumable_snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id TEXT NOT NULL,
  name TEXT NOT NULL,
  current_ml REAL NOT NULL,
  percent_remaining REAL NOT NULL,
  sampled_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_consumable_snaps_device_name_ts
  ON consumable_snapshots(device_id, name, sampled_at);
`;

function statusFor(pct: number): ConsumableStatus {
  if (pct <= 0) return 'empty';
  if (pct <= LOW_THRESHOLD_PCT) return 'low';
  return 'ok';
}

export class ConsumableStore {
  private readonly db: Database.Database;
  private readonly owned: boolean;

  constructor(dbPath?: string, existing?: Database.Database) {
    if (existing) {
      this.db = existing;
      this.owned = false;
    } else {
      if (!dbPath) throw STORE_ERROR;
      this.db = new Database(dbPath);
      this.owned = true;
    }
    this.db.pragma('journal_mode = WAL');
    this.db.exec(SCHEMA);
  }

  /**
   * Register or update a consumable. A rising level (refill/replacement)
   * resets `installedAt` and stamps `replacedAt` for lifecycle tracking.
   */
  upsertConsumable(entry: Omit<StoredConsumable, 'id'>): number {
    const existing = this.db
      .prepare('SELECT id, current_ml FROM consumables WHERE device_id = ? AND name = ?')
      .get(entry.deviceId, entry.name) as { id: number; current_ml: number } | undefined;
    if (existing) {
      const refilled = entry.currentMl > existing.current_ml;
      this.db
        .prepare(
          `UPDATE consumables
           SET kind = ?, color = ?, capacity_ml = ?, current_ml = ?, percent_remaining = ?,
               installed_at = CASE WHEN ? THEN ? ELSE installed_at END,
               replaced_at = CASE WHEN ? THEN ? ELSE replaced_at END
           WHERE id = ?`,
        )
        .run(
          entry.kind,
          entry.color,
          entry.capacityMl,
          entry.currentMl,
          entry.percentRemaining,
          refilled ? 1 : 0,
          entry.installedAt,
          refilled ? 1 : 0,
          entry.installedAt,
          existing.id,
        );
      return existing.id;
    }
    const result = this.db
      .prepare(
        `INSERT INTO consumables
           (device_id, name, kind, color, capacity_ml, current_ml, percent_remaining, installed_at, replaced_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        entry.deviceId,
        entry.name,
        entry.kind,
        entry.color,
        entry.capacityMl,
        entry.currentMl,
        entry.percentRemaining,
        entry.installedAt,
        entry.replacedAt,
      );
    return Number(result.lastInsertRowid);
  }

  recordSnapshot(snap: ConsumableSnapshot): number {
    const result = this.db
      .prepare(
        `INSERT INTO consumable_snapshots (device_id, name, current_ml, percent_remaining, sampled_at)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(snap.deviceId, snap.name, snap.currentMl, snap.percentRemaining, snap.sampledAt);
    return Number(result.lastInsertRowid);
  }

  listConsumables(deviceId?: string): StoredConsumable[] {
    const sql = deviceId
      ? `SELECT id, device_id AS deviceId, name, kind, color, capacity_ml AS capacityMl,
                current_ml AS currentMl, percent_remaining AS percentRemaining,
                installed_at AS installedAt, replaced_at AS replacedAt
         FROM consumables WHERE device_id = ? ORDER BY kind, name`
      : `SELECT id, device_id AS deviceId, name, kind, color, capacity_ml AS capacityMl,
                current_ml AS currentMl, percent_remaining AS percentRemaining,
                installed_at AS installedAt, replaced_at AS replacedAt
         FROM consumables ORDER BY device_id, kind, name`;
    return (deviceId ? this.db.prepare(sql).all(deviceId) : this.db.prepare(sql).all()) as StoredConsumable[];
  }

  getSnapshots(deviceId: string, name: string, sinceMs?: number, limit = 500): ConsumableSnapshot[] {
    const params: Array<string | number> = [deviceId, name];
    let sql =
      `SELECT id, device_id AS deviceId, name, current_ml AS currentMl,
              percent_remaining AS percentRemaining, sampled_at AS sampledAt
       FROM consumable_snapshots WHERE device_id = ? AND name = ?`;
    if (sinceMs !== undefined) {
      sql += ' AND sampled_at >= ?';
      params.push(sinceMs);
    }
    sql += ' ORDER BY sampled_at ASC LIMIT ?';
    params.push(limit);
    return this.db.prepare(sql).all(...params) as ConsumableSnapshot[];
  }

  /**
   * Depletion forecast for a consumable via least-squares linear regression
   * over observed snapshots. `rateMlPerHour` is negative while draining.
   */
  computeDepletion(deviceId: string, name: string): DepletionForecast | null {
    const consumable = this.listConsumables(deviceId).find((c) => c.name === name);
    if (!consumable) return null;
    const snaps = this.getSnapshots(deviceId, name);
    const rate = regressionRate(snaps);
    const status = statusFor(consumable.percentRemaining);
    if (!rate || rate.slopeMlPerHour >= 0) {
      return {
        name,
        currentMl: consumable.currentMl,
        percentRemaining: consumable.percentRemaining,
        status,
        rateMlPerHour: rate?.slopeMlPerHour ?? 0,
        hoursToDepletion: status === 'empty' ? 0 : Number.POSITIVE_INFINITY,
        estimatedDepletionAt: null,
        confidence: rate?.r2 ?? 0,
      };
    }
    const hoursToDepletion = consumable.currentMl / Math.abs(rate.slopeMlPerHour);
    return {
      name,
      currentMl: consumable.currentMl,
      percentRemaining: consumable.percentRemaining,
      status,
      rateMlPerHour: rate.slopeMlPerHour,
      hoursToDepletion,
      estimatedDepletionAt: Date.now() + hoursToDepletion * 3600000,
      confidence: rate.r2,
    };
  }

  /** Full lifecycle view for a device: consumables + depletion forecasts. */
  summary(deviceId?: string): { consumables: StoredConsumable[]; forecasts: DepletionForecast[] } {
    const consumables = this.listConsumables(deviceId);
    const forecasts = consumables
      .map((c) => this.computeDepletion(c.deviceId, c.name))
      .filter((f): f is DepletionForecast => f !== null);
    return { consumables, forecasts };
  }

  close(): void {
    if (this.owned) this.db.close();
  }
}

interface RegressionResult {
  slopeMlPerHour: number;
  r2: number;
  samples: number;
}

/** Least-squares slope (ml/hour) over (sampledAt hours, currentMl) points. */
function regressionRate(snaps: ConsumableSnapshot[]): RegressionResult | null {
  const points = snaps
    .filter((s) => s.sampledAt > 0)
    .map((s) => ({ x: s.sampledAt / 3600000, y: s.currentMl }));
  if (points.length < 2) return null;
  const n = points.length;
  const meanX = points.reduce((sum, p) => sum + p.x, 0) / n;
  const meanY = points.reduce((sum, p) => sum + p.y, 0) / n;
  let num = 0;
  let den = 0;
  for (const p of points) {
    num += (p.x - meanX) * (p.y - meanY);
    den += (p.x - meanX) * (p.x - meanX);
  }
  const slope = den === 0 ? 0 : num / den;
  const intercept = meanY - slope * meanX;
  const meanTotalSse = points.reduce((sum, p) => sum + (p.y - meanY) * (p.y - meanY), 0);
  const resSse = points.reduce((sum, p) => sum + (p.y - (slope * p.x + intercept)) ** 2, 0);
  const r2 = meanTotalSse === 0 ? 1 : 1 - resSse / meanTotalSse;
  return { slopeMlPerHour: slope, r2: Math.max(0, Math.min(1, r2)), samples: n };
}