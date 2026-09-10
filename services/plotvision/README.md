# PlotVision™ Service

> gRPC camera vision service — registration mark detection and contour alignment.

## Overview

PlotVision bridges a camera to the `plotvision-engine` (Rust) vision core. It detects registration marks and printed contours, computes coordinate corrections (DLT homography, Moore tracing), and streams camera data for operator verification.

## Service Responsibility

- **Mark detection** — registration marks (cross/circle/QR) and contours via `plotvision-engine`.
- **Correction math** — DLT homography and multi-mark affine correction.
- **Camera stream** — gRPC streaming to PlotSync for live preview.

## Transport Protocols & Interfaces

- **Protocol:** gRPC (grpc-js). **Port:** 50054.
- **Contract:** gRPC service definition is defined inline in `src/index.ts` (no dedicated `.proto`). RPCs: `DetectMarks`, `AlignJob` (≥4 point correspondences).
- Generation: `pnpm run codegen:proto` for shared protos where applicable.

## Data Storage & State Management

- Stateless per-request processing; calibration parameters passed per call.

## Camera Reality

Vision computation is implemented in Rust (`plotvision-engine`). **Not wired in this service yet:** OpenCV bindings or OS camera layers (`v4l2`, AVFoundation) — the camera input abstraction is a roadmap item. See [`docs/TODOS.md`](../../docs/TODOS.md).

## Environment Configuration

| Variable | Purpose | Default |
|---|---|---|
| Port | gRPC listener | 50054 (`@titan/common`) |

## Health Check & Docker Deployments

- Graceful shutdown + uncaught exception handlers.

## Development

```bash
pnpm --filter @titan/plotvision start
pnpm --filter @titan/plotvision test
# See package.json for the canonical local commands.
```

## Dependency Boundaries

- Manifests: `@grpc/grpc-js`, `@titan/common`. Vision core: `engines/plotvision-engine`. Consumers: PlotSync, TitanFlow.