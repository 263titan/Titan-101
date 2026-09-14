// ─────────────────────────────────────────────────────────────────────────────
// TitanDaemon — Maintenance Schedule Store
// Tracks recurring maintenance tasks per device/component, their due windows
// (driven by RUL forecasts and interval cadence), and a full completion
// history for audit and scheduling.
// ─────────────────────────────────────────────────────────────────────────────
import Database from 'better-sqlite3';

export type MaintenanceStatus = 'scheduled' | 'due' | 'overdue' | 'completed';

export interface StoredMaintenanceTask {
  id?: number;
  deviceId: string;
  component: string;
  taskType: string;
  title: string;
  intervalHours: number;
  nextDueAt: number;
  lastCompletedAt: number | null;
  status: MaintenanceStatus;
  createdAt: number;
  updatedAt: number;
}

export interface MaintenanceHistoryEntry {
  id?: number;
  deviceId: string;
  component: string;
  taskType: string;
  title: string;
  completedAt: number;
  note: string;
  createdAt: number;
}

const STORE_ERROR = new Error('MaintenanceStore requires a database path');
const DUE_SOON_WINDOW_HOURS = 24 * 7;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS maintenance_tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id TEXT NOT NULL,
  component TEXT NOT NULL DEFAULT 'Print Head',
  task_type TEXT NOT NULL,
  title TEXT NOT NULL,
  interval_hours REAL NOT NULL DEFAULT 0,
  next_due_at INTEGER NOT NULL,
  last_completed_at INTEGER,
  status TEXT NOT NULL DEFAULT 'scheduled',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (device_id, component, task_type)
);
CREATE INDEX IF NOT EXISTS idx_maint_device_due ON maintenance_tasks(device_id, next_due_at);
CREATE TABLE IF NOT EXISTS maintenance_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id TEXT NOT NULL,
  component TEXT NOT NULL DEFAULT 'Print Head',
  task_type TEXT NOT NULL,
  title TEXT NOT NULL,
  completed_at INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_maint_history_device_ts
  ON maintenance_history(device_id, completed_at);
`;

function inferStatus(nextDueAt: number): MaintenanceStatus {
  if (nextDueAt - Date.now() < 0) return 'overdue';
  if (nextDueAt - Date.now() <= DUE_SOON_WINDOW_HOURS * 3600000) return 'due';
  return 'scheduled';
}

export class MaintenanceStore {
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

  upsertTask(task: Omit<StoredMaintenanceTask, 'id' | 'status' | 'createdAt' | 'updatedAt'>): number {
    const now = Date.now();
    const existing = this.db
      .prepare('SELECT id FROM maintenance_tasks WHERE device_id = ? AND component = ? AND task_type = ?')
      .get(task.deviceId, task.component, task.taskType) as { id: number } | undefined;
    if (existing) {
      this.db
        .prepare(
          `UPDATE maintenance_tasks
           SET title = ?, interval_hours = ?, next_due_at = ?, last_completed_at = ?,
               status = ?, updated_at = ?
           WHERE id = ?`,
        )
        .run(
          task.title,
          task.intervalHours,
          task.nextDueAt,
          task.lastCompletedAt,
          inferStatus(task.nextDueAt),
          now,
          existing.id,
        );
      return existing.id;
    }
    const result = this.db
      .prepare(
        `INSERT INTO maintenance_tasks
           (device_id, component, task_type, title, interval_hours, next_due_at, last_completed_at,
            status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        task.deviceId,
        task.component,
        task.taskType,
        task.title,
        task.intervalHours,
        task.nextDueAt,
        task.lastCompletedAt,
        inferStatus(task.nextDueAt),
        now,
        now,
      );
    return Number(result.lastInsertRowid);
  }

  listTasks(deviceId?: string): StoredMaintenanceTask[] {
    const rows = (
      deviceId
        ? this.db
            .prepare(
              `SELECT id, device_id AS deviceId, component, task_type AS taskType, title,
                      interval_hours AS intervalHours, next_due_at AS nextDueAt,
                      last_completed_at AS lastCompletedAt, status, created_at AS createdAt,
                      updated_at AS updatedAt
               FROM maintenance_tasks WHERE device_id = ?
               ORDER BY next_due_at ASC`,
            )
            .all(deviceId)
        : this.db
            .prepare(
              `SELECT id, device_id AS deviceId, component, task_type AS taskType, title,
                      interval_hours AS intervalHours, next_due_at AS nextDueAt,
                      last_completed_at AS lastCompletedAt, status, created_at AS createdAt,
                      updated_at AS updatedAt
               FROM maintenance_tasks
               ORDER BY next_due_at ASC`,
            )
            .all()
    ) as StoredMaintenanceTask[];
    return rows.map((row) => ({ ...row, status: inferStatus(row.nextDueAt) }));
  }

  listHistory(deviceId?: string, limit = 50): MaintenanceHistoryEntry[] {
    const rows = (
      deviceId
        ? this.db
            .prepare(
              `SELECT id, device_id AS deviceId, component, task_type AS taskType, title,
                      completed_at AS completedAt, note, created_at AS createdAt
               FROM maintenance_history WHERE device_id = ?
               ORDER BY completed_at DESC LIMIT ?`,
            )
            .all(deviceId, limit)
        : this.db
            .prepare(
              `SELECT id, device_id AS deviceId, component, task_type AS taskType, title,
                      completed_at AS completedAt, note, created_at AS createdAt
               FROM maintenance_history
               ORDER BY completed_at DESC LIMIT ?`,
            )
            .all(limit)
    ) as MaintenanceHistoryEntry[];
    return rows;
  }

  /**
   * Mark a maintenance task complete and reschedule its next due window.
   * Accepts either a persisted taskId or a (deviceId, component, taskType)
   * key so the scheduler can complete tasks created on the fly.
   */
  recordCompletion(
    task: { deviceId: string; component: string; taskType: string; title: string; intervalHours: number },
    note = '',
  ): { taskId: number; nextDueAt: number } {
    const now = Date.now();
    const nextDueAt = now + task.intervalHours * 3600000;
    this.upsertTask({
      ...task,
      nextDueAt,
      lastCompletedAt: null,
    });
    const persisted = this.db
      .prepare(
        `SELECT id, device_id AS deviceId, component, task_type AS taskType, title,
                interval_hours AS intervalHours, next_due_at AS nextDueAt,
                last_completed_at AS lastCompletedAt, status, created_at AS createdAt,
                updated_at AS updatedAt
         FROM maintenance_tasks WHERE device_id = ? AND component = ? AND task_type = ?`,
      )
      .get(task.deviceId, task.component, task.taskType) as StoredMaintenanceTask;
    const taskId = persisted.id!;
    this.db
      .prepare(
        `UPDATE maintenance_tasks
         SET next_due_at = ?, last_completed_at = ?, status = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(nextDueAt, now, 'completed', now, taskId);
    this.db
      .prepare(
        `INSERT INTO maintenance_history
           (device_id, component, task_type, title, completed_at, note, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(task.deviceId, task.component, task.taskType, task.title, now, note, now);
    return { taskId, nextDueAt };
  }

  close(): void {
    if (this.owned) this.db.close();
  }
}