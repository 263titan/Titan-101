# TitanFlow™

> Central workflow automation engine — job routing, rules, and pipeline orchestration.

## Overview

TitanFlow is the brain of Titan's automation layer. It defines job routing rules, executes workflow pipelines, applies material presets, manages priority queues, and ties together PlotSync, PrintSync, and Production Manager into a coherent automated production floor.

## Key Features

- **Rule Engine:** User-defined rules (e.g. "jobs over 10m² → Printer 2")
- **Job Pipelines:** Multi-step pipelines: preflight → color → RIP → print → cut
- **QuickSets:** One-click job configurations combining substrate, profile, and device settings
- **Hot Folder Orchestration:** Watch folders with per-folder pipeline assignments
- **Priority Queuing:** Dynamic priority reassignment based on deadlines or rules
- **Event Bus:** Publishes job lifecycle events to subscribed services
- **Script Actions:** Execute custom automation scripts at pipeline steps
- **Production Manager Integration:** Push completed pipeline results for tracking

## Tech Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js 20 + TypeScript |
| Rule Engine | Custom DSL + JSON Schema |
| IPC | gRPC server (port 50051) |
| Queue Backend | BullMQ + Redis |
| Database | SQLite (local) / PostgreSQL (enterprise) |

## gRPC API

See [`docs/api/titanflow.proto`](../../docs/api/titanflow.proto) for the full service definition.

Key RPCs:
- `SubmitJob` — Submit a new job to a pipeline
- `GetJobStatus` — Poll job progress
- `WatchJobs` — Server-streaming job status updates
- `UpdateRule` — Create or update a routing rule
- `ListPipelines` — List available workflow pipelines

## Development

```bash
pnpm nx serve titanflow
pnpm nx test titanflow
pnpm nx build titanflow
```

## Dependencies

- `services/devicesync` — Device availability queries
- `services/synctrace` — Logging & telemetry
- `libs/database`, `libs/common`, `libs/networking`
