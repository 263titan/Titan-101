# TitanFlow™

> Central workflow automation engine — job pipeline routing and orchestration.

## Overview

TitanFlow is the automation brain of the Titan production floor. It accepts job submissions, routes them against registered pipelines, executes pipeline steps through a hybrid step executor (gRPC to real services, in-process fallbacks for engine steps), tracks state in a SQLite-backed queue, and streams fluid-cost telemetry.

## Key Features

- **Pipelines:** Registered multi-step pipelines. Built-ins: `print-basic` (preflight → RIP → print), `cut-basic` (preflight → optimise → cut), `print-and-cut` (… → align → optimise → cut), `preflight-only`. Registries extendable at runtime.
- **Queue:** SQLite-backed `JobQueue` (WAL) with priorities, retry/attempt counts, and status transitions (pending/running/completed/failed/cancelled).
- **Step execution:** `PipelineWorker` polls the queue and runs each step via `step-executor`:
  - gRPC: `truepath/OptimisePath` (alias `OptimizeCutPath`), `devicesync/SendJob`.
  - In-process fallbacks: `import-authority/ScanFile` (real fs validation), `titanrippen/RipJob` (in-process stand-in), `plotvision/DetectMarks` (soft `marksDetected:false`).
  - Step retry/timeout/required flags honored per pipeline definition.
- **FluidCostSync:** real-time fluid-consumption and cost telemetry service (bidi stream + snapshot queries).

## What Is NOT Included (roadmap)

The following are **not** implemented in this service and should not be relied upon: BullMQ/Redis queue, PostgreSQL, `WatchJobs`/`UpdateRule` RPCs, QuickSets, hot-folder orchestration, an event bus, or script (custom-code) actions. See [`docs/TODOS.md`](../../docs/TODOS.md).

### Core Languages & Runtime

<a href="https://nodejs.org">![Node.js](https://img.shields.io/badge/Node.js-5FA04E?style=for-the-badge&logo=node.js&logoColor=white)</a> <a href="https://pnpm.io">![pnpm](https://img.shields.io/badge/pnpm-F69220?style=for-the-badge&logo=pnpm&logoColor=white)</a> <a href="https://www.typescriptlang.org">![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)</a>

### Protocols

<a href="https://gRPC.io">![gRPC](https://img.shields.io/badge/gRPC-244C5A?style=for-the-badge&logo=grpc&logoColor=white)</a>

### Tools

<a href="https://nx.dev">![Nx](https://img.shields.io/badge/Nx-ACB6C2?style=for-the-badge&logo=nx&logoColor=white)</a>

## gRPC API

See [`docs/api/titanflow.proto`](../../docs/api/titanflow.proto) for the full service definitions. Port 50051 hosts two services:

**TitanFlow**
- `SubmitJob` — submit a job against a pipeline.
- `GetJobStatus` — poll job progress/state.
- `ListPipelines` — list registered pipelines.
- `CancelJob` — cancel a queued/running job.
- `GetQueueStats` — aggregate queue stats.

**FluidCostSync**
- `StreamFluidCosts` — bidirectional stream of fluid-cost events; server replies with snapshots.
- `GetFluidCostSnapshot` — current snapshot (optionally per job).

## Environment Configuration

| Variable | Purpose | Default |
|---|---|---|
| `TRUEPATH_HOST` / `DEVICESYNC_HOST` | gRPC service hosts for pipeline steps | `localhost` |
| `TRUEPATH_PORT` / `DEVICESYNC_PORT` | gRPC ports | 50053 / 50052 (via `@titan/common`) |
| `TITANFLOW_DATA_DIR` | SQLite queue location (via `JobQueue`) | `~/.titan/titanflow` |

## Development

```bash
pnpm --filter @titan/titanflow start   # tsx src/index.ts
pnpm --filter @titan/titanflow build   # tsc
pnpm --filter @titan/titanflow test    # jest (incl. step-executor suite)
```

## Dependencies

- `services/devicesync`, `services/truepath` — gRPC pipeline steps.
- `engines/titanrippen`, `services/plotvision`, `authorities/import-authority` — in-process fallback steps.
- `libs/common` (logging, identifiers, ports); `services/synctrace` for telemetry.