# Production Intelligence™ Service

> Analytics, ML-style optimization, and production reporting.

### Core Languages & Runtime

<a href="https://nodejs.org">![Node.js](https://img.shields.io/badge/Node.js-5FA04E?style=for-the-badge&logo=node.js&logoColor=white)</a> <a href="https://pnpm.io">![pnpm](https://img.shields.io/badge/pnpm-F69220?style=for-the-badge&logo=pnpm&logoColor=white)</a> <a href="https://www.typescriptlang.org">![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)</a>

### Frameworks & Protocols

<a href="https://expressjs.com">![Express](https://img.shields.io/badge/Express-000000?style=for-the-badge&logo=express&logoColor=white)</a> <a href="https://gRPC.io">![gRPC](https://img.shields.io/badge/gRPC-244C5A?style=for-the-badge&logo=grpc&logoColor=white)</a>

### Tools

<a href="https://nx.dev">![Nx](https://img.shields.io/badge/Nx-ACB6C2?style=for-the-badge&logo=nx&logoColor=white)</a> <a href="https://eslint.org">![ESLint](https://img.shields.io/badge/ESLint-4B32C3?style=for-the-badge&logo=eslint&logoColor=white)</a> <a href="https://jestjs.io">![Jest](https://img.shields.io/badge/Jest-C21325?style=for-the-badge&logo=jest&logoColor=white)</a>

## Overview

Production Intelligence aggregates telemetry to deliver actionable production insight: throughput analytics, ink usage forecasts, nesting-efficiency scores, predictive-maintenance alerts, and layout recommendations. ERP integration is provided through a set of mock ERP connectors.

## Service Responsibility

- **Predictive maintenance** (`predictive-model.ts`) — Weibull degradation, exponential smoothing, confidence intervals for blade/head replacement.
- **Health forecasting / RUL** (`predictive-model.ts`, `ForecastHealth` RPC) — deterministic TS mirror of the Rust `telemetry-engine` degradation & RUL rules. `Print Head` forecasts use per-family Weibull curves (`eco-solvent` β=2.4/η=4200h, `latex` β=2.0/η=3600h, `uv` β=2.8/η=5200h) derated by temperature above 25°C and nozzle-dropout ratio; other components project a least-squares health slope to the 20% failure floor. Forecasts are persisted to `health_forecasts`.
- **Nesting efficiency scoring** (`nesting-engine.ts`) — 2D bottom-left-first bin packing, convex hull, rotation optimization.
- **Ink estimation** (`InkEstimator.ts`).
- **Analytics & ERP API** (`erp-api.ts`) — 3 mock ERP connectors (SAP, Oracle, QuickBooks-style).
- **Health history store** (`health-store.ts`) — durable SQLite persistence for device health observations (`~/.titan/production-intel/intel.db`); seeded once on first run, then appended via the `RecordHealthObservation` RPC. `ForecastHealth` persists each generated forecast to the `health_forecasts` table (queryable via `getForecastHistory`).
- Note: device/job catalogs are still **seeded synthetic data**; health observations accumulate real rows once reported.

## Transport Protocols & Interfaces

- **Protocol:** gRPC (port 50057) + REST for Production Manager (Express).
- **Contract:** [`proto/`](../../proto) service definitions; generated clients via `pnpm run codegen:proto`.

## Data Storage & State Management

- Device health observations persist in SQLite (`health_observations` table); health forecasts persist in `health_forecasts`. Predictions and trends read durable rows first with the seeded in-memory history as fallback.
- Device/job catalogs remain in-memory seeded sample data for analytics demonstrations.

## Environment Configuration

- Service ports/defaults via `@titan/common`.

## ML Model Reality

The models are **TypeScript** (deterministic PRNG-seeded where applicable) — there is **no Python/PyTorch training pipeline and no ClickHouse store** in this service today. Those are roadmap targets. See [`docs/TODOS.md`](../../docs/TODOS.md).

## Health Check & Docker Deployments

- Graceful shutdown + uncaught exception handlers; runs standalone.

## Development

```bash
pnpm run test -- --testPathPatterns=services/production-intel
# See package.json for the canonical local commands.
```

## Dependency Boundaries

- Source imports gRPC, `@titan/common`, and `better-sqlite3`; see `package.json` for declared runtime deps.