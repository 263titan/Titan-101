# Titan Database Library (`libs/database`)

> Drizzle ORM schema definitions and a local SQLite database factory for Titan.

## Overview

`libs/database` provides Titan's typed database layer: Drizzle ORM schemas (users, jobs, devices) plus `createLocalDb()` / `applyMigrations()`, a SQLite-backed client used by desktop apps and services for offline/local persistence.

## Tech Stack

- **ORM:** Drizzle ORM (TypeScript-first; `drizzle-orm/better-sqlite3`)
- **Driver:** SQLite via `better-sqlite3`
- **Migrations:** `applyMigrations()` executes idempotent DDL (CREATE TABLE IF NOT EXISTS) on an open SQLite connection. Drizzle Kit is **not** wired up.

## Schema Modules

| Module | Tables |
|---|---|
| `users` | `users`, `sessions` |
| `jobs` | `jobs`, `job_steps`, `job_assets` |
| `devices` | `devices`, `device_telemetry` |
| (`applyMigrations` DDL) | `licenses`, `license_activations` |

There is **no PostgreSQL** backend and no cloud DB in this package. `colors`, `fonts`, and `inventory` schemas do not exist here. See [`docs/TODOS.md`](../../docs/TODOS.md) for roadmap.

## Usage

```ts
import { createLocalDb, applyMigrations, jobs, eq } from '@titan/database';
import Database from 'better-sqlite3';

const sqlite = new Database('~/.titan/app.db');
applyMigrations(sqlite);
const db = createLocalDb('~/.titan/app.db');

const pendingJobs = await db
  .select()
  .from(jobs)
  .where(eq(jobs.status, 'pending'))
  .limit(20);
```

`createLocalDb` enables `journal_mode = WAL`, `foreign_keys = ON`, and `synchronous = NORMAL`.

## Development

```bash
# Commands are defined in libs/database/package.json (build/test).
pnpm run test -- --testPathPatterns=libs/database
```