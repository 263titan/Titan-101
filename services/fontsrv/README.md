# FontSrv

> gRPC font service — scanning, activation, and network font serving.

## Overview

FontSrv backs FontSync. It scans local and custom font directories, indexes fonts (with duplicate detection), activates fonts for Titan usage, validates license state through Font Authority, and serves fonts to network workstations.

## Service Responsibility

- **Font scanning/indexing** — build the font library index.
- **Font activation** — activate fonts for use without permanent OS install.
- **Duplicate detection** — SHA-256-based file identity.
- **License validation** — via `authorities/font-authority`.
- **Network font server** — serve fonts over LAN.

## Transport Protocols & Interfaces

- **Protocol:** gRPC (grpc-js). **Port:** 50056.
- **Contract:** gRPC service definition is defined inline in `src/index.ts` (no dedicated `.proto`). RPCs: `ScanFonts`, `ActivateFont`, plus network `FontServer` methods (e.g. listing served hosts) and Font Authority calls.

## Data Storage & State Management

- Font index persisted locally (SQLite via `@titan/common`/database utilities as needed).

## Environment Configuration

| Variable | Purpose | Default |
|---|---|---|
| Port | gRPC listener | 50056 (`@titan/common`) |

## Rendering Reality

**Not implemented in this service:** HarfBuzz/FreeType native bindings (a "Titan Font Engine"). Fonts are scanned/activated/served as files; rendering happens client-side. See [`docs/TODOS.md`](../../docs/TODOS.md).

## Health Check & Docker Deployments

- Graceful shutdown + uncaught exception handlers.

## Development

```bash
pnpm --filter @titan/fontsrv start
pnpm --filter @titan/fontsrv test
```

## Dependency Boundaries

- Manifests: `@grpc/grpc-js`, `@titan/common`. Consumer: `apps/titan-fontsync`.