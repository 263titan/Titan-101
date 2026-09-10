# Titan MobileSync (desktop)

> Electron desktop client for job/device monitoring, sharing the MobileSync screen model.

## Overview

`apps/titan-mobilesync` (`@titan/titan-mobilesync`) is an `electron-vite` desktop shell presenting MobileSync job/device monitoring screens with live gRPC connectivity.

## Application Scope

- Electron main + preload + React renderer.
- Monitor jobs and devices through Titan gRPC services.
- Screen logic shared with the mobile apps via `@titan/mobilesync-shared`.

## UI Screen & Feature Matrix

| Screen / Feature | Status |
|---|---|
| Application shell | Implemented |
| gRPC connectivity (`@titan/networking`) | Implemented |
| Job/device monitoring screens (shared store) | Implemented via `libs/mobilesync-shared` |

## IPC & FFI Integrations

- Standard electron-vite ipc/preload bridge; no direct native FFI in this app.

## Local Development Scripts

```bash
pnpm --filter @titan/titan-mobilesync dev       # live reload
pnpm --filter @titan/titan-mobilesync build
pnpm --filter @titan/titan-mobilesync start     # electron-vite preview
```

## Dependency Boundaries

- Depends on `@titan/common`, `@titan/networking`, `@titan/ui`, `@titan/mobilesync-shared`, `react`, `zustand`.