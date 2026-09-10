# Titan WebPortal

> Express web portal serving mock-data dashboards, jobs, devices and reports.

## Overview

`apps/titan-webportal` (`@titan/titan-webportal`) is an Express + CORS backend that serves a supervisor web portal. It exposes a REST API built on **generated mock data** (jobs, devices, dashboards, reports) — no database, no live service integration yet.

## Application Scope

- REST API under `/api/v1`:
  - `/api/v1/dashboard` — dashboard aggregations.
  - `/api/v1/jobs` — job list/detail.
  - `/api/v1/devices` — device list/detail.
  - `/api/v1/reports` — report endpoints.
- Serves `public/` static assets.
- Job/Device types from `@titan/common`.

## UI Screen & Feature Matrix

| Feature | Status |
|---|---|
| Dashboard API | Implemented (mock data) |
| Jobs API | Implemented (mock data) |
| Devices API | Implemented (mock data) |
| Reports API | Implemented (mock data) |
| Live data via Production Manager / gRPC | Planned |

## Local Development Scripts

```bash
pnpm --filter @titan/titan-webportal start   # tsx src/index.ts   (PORT env, default 3000)
pnpm --filter @titan/titan-webportal build   # tsc
```

## Dependency Boundaries

- Depends on `express`, `cors`, `@titan/common`.
- Does not talk to gRPC services yet.