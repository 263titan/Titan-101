# Titan Database Library (`libs/database`)

> ORM, schema definitions, and migrations for Titan's local and cloud databases.

## Overview

`libs/database` provides shared database schema definitions, ORM model classes, and migration scripts used across all Titan services. It supports SQLite for local offline storage and PostgreSQL for cloud/enterprise deployments.

## Tech Stack

- **ORM:** Drizzle ORM (TypeScript-first, lightweight)
- **Local:** SQLite via `better-sqlite3`
- **Cloud:** PostgreSQL via `postgres.js`
- **Migrations:** Drizzle Kit

## Schema Modules

| Module | Tables |
|---|---|
| `jobs` | `jobs`, `job_steps`, `job_assets` |
| `devices` | `devices`, `device_profiles`, `device_telemetry` |
| `colors` | `color_profiles`, `spot_colors`, `calibration_records` |
| `fonts` | `fonts`, `font_activations`, `font_substitutions` |
| `users` | `users`, `sessions`, `roles`, `permissions` |
| `licenses` | `licenses`, `activations`, `usage_records` |
| `inventory` | `substrates`, `ink_cartridges`, `consumables` |

## Usage

```ts
import { db, jobs, devices } from '@titan/database';

const pendingJobs = await db
  .select()
  .from(jobs)
  .where(eq(jobs.status, 'pending'))
  .limit(20);
```

## Running Migrations

```bash
# Generate migrations from schema changes
pnpm nx run libs-database:generate

# Apply migrations (local SQLite)
pnpm nx run libs-database:migrate:local

# Apply migrations (PostgreSQL)
DATABASE_URL=postgres://... pnpm nx run libs-database:migrate:cloud
```
