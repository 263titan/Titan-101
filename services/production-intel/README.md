# Production Intelligence™ Service

> Analytics, ML-style optimization, and production reporting.

## ⚙️ Tech Stack

| Tool | Version |
|------|---------|
| Node.js | 22.14.0 |
| pnpm | 11.25.0 |
| TypeScript | ~5.8.3 |
| Express | ^5.2.x |
| gRPC | ^1.14.x |
| Nx | 23.1.1 |
| ESLint | ^10.x |
| Jest | ^30.x |

## Overview

Production Intelligence aggregates telemetry to deliver actionable production insight: throughput analytics, ink usage forecasts, nesting-efficiency scores, predictive-maintenance alerts, and layout recommendations. ERP integration is provided through a set of mock ERP connectors.

## Service Responsibility

- **Predictive maintenance** (`predictive-model.ts`) — Weibull degradation, exponential smoothing, confidence intervals for blade/head replacement.
- **Nesting efficiency scoring** (`nesting-engine.ts`) — 2D bottom-left-first bin packing, convex hull, rotation optimization.
- **Ink estimation** (`InkEstimator.ts`).
- **Analytics & ERP API** (`erp-api.ts`) — 3 mock ERP connectors (SAP, Oracle, QuickBooks-style).
- Note: analytics currently run against **seeded synthetic data**.

## Transport Protocols & Interfaces

- **Protocol:** gRPC (port 50057) + REST for Production Manager (Express).
- **Contract:** [`proto/`](../../proto) service definitions; generated clients via `pnpm run codegen:proto`.

## Data Storage & State Management

- In-memory/seeded sample data for analytics demonstrations. A durable time-series store is not yet wired.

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

- Source imports gRPC and `@titan/common`; no additional runtime deps are declared in `package.json`.