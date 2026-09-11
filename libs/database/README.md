# Titan Database Library (`libs/database`)

> Drizzle ORM schema definitions and a local SQLite database factory for Titan.

## Overview

`libs/database` provides Titan's typed database layer: Drizzle ORM schemas (users, jobs, devices) plus `createLocalDb()` / `applyMigrations()`, a SQLite-backed client used by desktop apps and services for offline/local persistence.

### Core Languages & Runtime

<a href="https://nodejs.org">![Node.js](https://img.shields.io/badge/Node.js-5FA04E?style=for-the-badge&logo=node.js&logoColor=white)</a> <a href="https://pnpm.io">![pnpm](https://img.shields.io/badge/pnpm-F69220?style=for-the-badge&logo=pnpm&logoColor=white)</a> <a href="https://www.typescriptlang.org">![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)</a>

### Infrastructure

<a href="https://www.sqlite.org">![SQLite](https://img.shields.io/badge/SQLite-003B57?style=for-the-badge&logo=sqlite&logoColor=white)</a>

### Tools

<a href="https://nx.dev">![Nx](https://img.shields.io/badge/Nx-ACB6C2?style=for-the-badge&logo=nx&logoColor=white)</a>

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