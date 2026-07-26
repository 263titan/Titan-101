// @titan/database — Database client factory + schema exports
import { drizzle } from 'drizzle-orm/better-sqlite3';
import Database from 'better-sqlite3';
import * as usersSchema   from './schema/users.js';
import * as jobsSchema    from './schema/jobs.js';
import * as devicesSchema from './schema/devices.js';

export * from './schema/users.js';
export * from './schema/jobs.js';
export * from './schema/devices.js';

export const schema = { ...usersSchema, ...jobsSchema, ...devicesSchema };
export type TitanSchema = typeof schema;
type DrizzleLocalDb = ReturnType<typeof drizzle<typeof schema>>;
export type LocalDb = DrizzleLocalDb & { close(): void };

export function createLocalDb(dbPath: string): LocalDb {
  const sqlite = new Database(dbPath);
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
  sqlite.pragma('synchronous = NORMAL');
  const database = drizzle(sqlite, { schema });
  return Object.assign(database, {
    close: () => sqlite.close(),
  }) as LocalDb;
}

export function applyMigrations(sqlite: Database.Database): void {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
      avatar_url TEXT, role TEXT NOT NULL DEFAULT 'operator',
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      access_token TEXT NOT NULL, refresh_token TEXT NOT NULL,
      expires_at TEXT NOT NULL, created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS jobs (
      id TEXT PRIMARY KEY, title TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'draft',
      type TEXT NOT NULL, device_id TEXT, preset_id TEXT,
      priority TEXT NOT NULL DEFAULT 'normal', metadata TEXT NOT NULL DEFAULT '{}',
      progress_percent REAL, error_message TEXT,
      material_cost_cents INTEGER, ink_cost_cents INTEGER, labour_cost_cents INTEGER,
      currency TEXT DEFAULT 'USD', created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
      started_at TEXT, completed_at TEXT
    );
    CREATE TABLE IF NOT EXISTS job_steps (
      id TEXT PRIMARY KEY, job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
      step TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
      started_at TEXT, completed_at TEXT, error_message TEXT, metadata TEXT DEFAULT '{}'
    );
    CREATE TABLE IF NOT EXISTS job_assets (
      id TEXT PRIMARY KEY, job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
      filename TEXT NOT NULL, file_path TEXT NOT NULL, content_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL, checksum TEXT NOT NULL, created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS devices (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, vendor TEXT NOT NULL, model TEXT NOT NULL,
      type TEXT NOT NULL, protocol TEXT NOT NULL, address TEXT NOT NULL,
      driver_version TEXT, capabilities TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS device_telemetry (
      id TEXT PRIMARY KEY, device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
      state TEXT NOT NULL, ink_levels TEXT NOT NULL DEFAULT '[]',
      current_job_id TEXT, job_progress REAL, error_codes TEXT NOT NULL DEFAULT '[]',
      head_temp_c REAL, recorded_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS licenses (
      id TEXT PRIMARY KEY, type TEXT NOT NULL, seats INTEGER NOT NULL DEFAULT 1,
      activations INTEGER NOT NULL DEFAULT 0, features TEXT NOT NULL DEFAULT '[]',
      token TEXT NOT NULL UNIQUE, issued_at TEXT NOT NULL, expires_at TEXT NOT NULL, revoked_at TEXT
    );
    CREATE TABLE IF NOT EXISTS license_activations (
      id TEXT PRIMARY KEY, license_id TEXT NOT NULL REFERENCES licenses(id),
      machine_id TEXT NOT NULL, activated_at TEXT NOT NULL, revoked_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_jobs_status   ON jobs(status);
    CREATE INDEX IF NOT EXISTS idx_jobs_device   ON jobs(device_id);
    CREATE INDEX IF NOT EXISTS idx_job_steps_job ON job_steps(job_id);
    CREATE INDEX IF NOT EXISTS idx_dev_telem     ON device_telemetry(device_id, recorded_at);
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
  `);
}
