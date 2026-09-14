# Networking Library (`libs/networking`)

> Typed gRPC clients, REST/HTTP + WebSocket helpers, and JWT auth utilities for Titan.

### Core Languages & Runtime

<a href="https://nodejs.org">![Node.js](https://img.shields.io/badge/Node.js-5FA04E?style=for-the-badge&logo=node.js&logoColor=white)</a> <a href="https://pnpm.io">![pnpm](https://img.shields.io/badge/pnpm-F69220?style=for-the-badge&logo=pnpm&logoColor=white)</a> <a href="https://www.typescriptlang.org">![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)</a>

### Protocols

<a href="https://gRPC.io">![gRPC](https://img.shields.io/badge/gRPC-244C5A?style=for-the-badge&logo=grpc&logoColor=white)</a>

### Tools

<a href="https://nx.dev">![Nx](https://img.shields.io/badge/Nx-ACB6C2?style=for-the-badge&logo=nx&logoColor=white)</a> <a href="https://eslint.org">![ESLint](https://img.shields.io/badge/ESLint-4B32C3?style=for-the-badge&logo=eslint&logoColor=white)</a> <a href="https://jestjs.io">![Jest](https://img.shields.io/badge/Jest-C21325?style=for-the-badge&logo=jest&logoColor=white)</a>

## Overview

`libs/networking` centralizes network plumbing for Titan apps/services: generated gRPC clients for the service set, REST/FormData helpers, a WebSocket client, and JWT auth helpers. It is a plain TypeScript package with no runtime Node-only coupling beyond the documented deps.

## Contents

### gRPC Clients

Generated (ts-proto) typed clients for Titan services:

- `TitanFlowClient` — submit/get/queue + fluid-cost streaming.
- `DeviceSyncClient` — device registry, status, jobs.
- `ColorVisionClient` — calibration + color workflows.
- `TruePathClient` — path optimization.
- `CertSrvClient` — license/introspection (protocols re-exported under namespaces: `truepath`, `certSrv`, `titanflow`, `colorvision`).
- Shared `grpc/client.ts` connection helpers (creds, `getClient`).

### Daemon Lifecycle Client

`grpc/daemon-client.ts` — `DaemonLifecycleClient` wraps the TitanDaemon NDJSON IPC pipe (discovery / readiness probes) and the JSON-codec telemetry gRPC service (`titan.telemetry.v1.Telemetry`).

- `ping()` / `getServicePort(name)` — IPC discovery + readiness.
- `getSystemStats()` / `getRecentEvents()` / `getJobTimeline()` — unary telemetry queries.
- `getDeviceHealthHistory({ deviceId, sinceMs, limit })` — windowed health observations + RUL forecasts + nozzle history for trend charts.
- `getDeviceAlerts({ deviceId, sinceMs, limit })` / `getConsumableState({ deviceId })` / `getMaintenanceSchedule({ deviceId })` / `recordMaintenanceCompletion({ deviceId, component, taskType, title, intervalHours, note })` — digital-twin unary RPCs.
- `subscribeEvents(handlers)` — live bidirectional `/StreamEvents` subscription; returns an unsubscribe function.
- `subscribeDeviceHealth(handlers)` / `subscribeDeviceRulForecasts(handlers)` / `subscribeDeviceNozzleHealth(handlers)` / `subscribeDeviceAlerts(handlers)` / `subscribeDeviceConsumables(handlers)` / `subscribeMaintenanceRecommendations(handlers)` — filtered live channels for `device:health-event`, `device:rul-forecast`, `device:nozzle-health`, `device:alert`, `device:consumable-state` and `device:maintenance-recommendation`, carrying the corresponding `Daemon*Event` payloads.
- `dispose()` — closes the gRPC channel and IPC pipe.

```ts
import { TitanFlowClient } from '@titan/networking/grpc';
const flow = new TitanFlowClient({ host: 'localhost', port: 50051 });
const job = await flow.submitJob({ pipelineId: 'print-basic', ... });
```

### REST/CloudSync API Client

- `rest/client.ts` — REST calls via `axios` (multipart via `form-data`), used by CloudSync and updater paths.
- There is **no GraphQL** in this package.

### WebSocket Client

- `ws/client.ts` — `WsClient` over the `ws` package (used by SyncTrace live tail and apps).

### Auth Helpers

- `auth/index.ts` — JWT signing/verifying with `jose` (used for service auth/dev tokens).

## Development

```bash
# Regenerate gRPC TypeScript types from .proto files (root workspace script).
pnpm run codegen:proto

pnpm run test -- --testPathPatterns=libs/networking
```