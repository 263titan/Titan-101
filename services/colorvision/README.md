# ColorVision™ Service

> gRPC color management service — G7 calibration workflow and ColorCheck.

## Overview

ColorVision is Titan's color science service. It drives G7 grayscale calibration workflows and ColorCheck baseline verification (ISO/G7 pass-fail reporting) and manages ICC/spot color data used by PrintSync.

## Service Responsibility

- **G7 calibration workflow** — step-through calibration automation.
- **ColorCheck** — baseline color verification tests.
- **Spot/ICC asset management** — profile and spot-color library data for downstream users.
- Color math itself lives in the `titancolor` engine; a native Rust gRPC implementation (`colorvision-server` crate) shares this contract.

## Transport Protocols & Interfaces

- **Protocol:** gRPC (grpc-js). **Port:** 50055.
- **Contract:** [`proto/colorvision.proto`](../../proto/colorvision.proto); native variant: `engines/colorvision-server`.
- Generated clients via `pnpm run codegen:proto`.

## Data Storage & State Management

- Service state per-workflow (in-memory); persistent profile stores are delegated to backend/cloud components.

## Environment Configuration

| Variable | Purpose | Default |
|---|---|---|
| Port | gRPC listener | 50055 (`@titan/common`) |

## Instrument & LCMS Reality

Implemented: G7 workflow, ColorCheck, profile/spot data handling in TypeScript + Rust (`colorvision-server`). **Not implemented here:** LittleCMS2 (LCMS2) profile engine and vendor spectrophotometer SDK bindings (X-Rite/Barbieri/Konica Minolta) — those are roadmap targets. See [`docs/TODOS.md`](../../docs/TODOS.md).

## Health Check & Docker Deployments

- Graceful shutdown + uncaught exception handlers.

## Development

```bash
pnpm --filter @titan/colorvision start
pnpm --filter @titan/colorvision test
pnpm --filter @titan/colorvision build
```

## Dependency Boundaries

- Manifests: `@grpc/grpc-js`, `@titan/common`. Consumers: PrintSync, Production Manager.