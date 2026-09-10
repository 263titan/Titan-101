# SyncTrace™

> Local logging, diagnostics, and telemetry sink.

## Overview

SyncTrace is Titan's local observability service. Apps and services push structured log/telemetry events to SyncTrace, which stores them locally (SQLite), tails them in real time over WebSocket, and compresses older records.

## Service Responsibility

- **Structured log ingestion** — gRPC log/telemetry sink (port **50070**).
- **Real-time log streaming** — WebSocket (`ws`) live tail for dashboards/support.
- **Local storage** — SQLite (`better-sqlite3`) event store.
- **Compression** — `zstd.ts` for archival.

## Transport Protocols & Interfaces

- **Protocol:** gRPC (grpc-js) for ingestion; WebSocket for streaming. **Port:** 50070.
- **Contract:** [`proto/synctrace.proto`](../../docs/api/synctrace.proto).
- Generated clients via `pnpm run codegen:proto`.

## Data Storage & State Management

- SQLite event store (local only). Cloud sinks (ClickHouse) are planned.

## Environment Configuration

| Variable | Purpose | Default |
|---|---|---|
| Port | gRPC listener | 50070 (`@titan/common`) |

## Health Check & Docker Deployments

- Graceful shutdown + uncaught exception handlers; standalone or alongside titandaemon.

## Cloud vs Local

Implemented: **local** (SQLite + WebSocket + zstd). Planned: cloud upload of diagnostic bundles, OpenTelemetry metrics export, alert rules (`push/email`). See [`docs/TODOS.md`](../../docs/TODOS.md).

## Development

```bash
pnpm --filter @titan/synctrace start
pnpm --filter @titan/synctrace test
```

## Dependency Boundaries

- Manifests: `@grpc/grpc-js`, `@grpc/proto-loader`, `@titan/common`, `better-sqlite3`, `ws`, `zstd.ts`.