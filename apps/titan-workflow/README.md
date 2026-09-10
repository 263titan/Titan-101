# Titan Workflow

> Electron workflow-automation shell for the Titan Production Suite.

## Overview

`apps/titan-workflow` (`@titan/titan-workflow`) is an `electron-vite` React application hosting workflow-automation screens (job pipeline visibility and orchestration) against Titan gRPC services.

## Application Scope

- Electron main + preload + React renderer (electron-vite).
- Workflow UI shell; gRPC connectivity through `@titan/networking`.
- Intended to surface TitanFlow pipeline/queue state.

## UI Screen & Feature Matrix

| Screen / Feature | Status |
|---|---|
| Application shell | Implemented |
| gRPC connectivity | Implemented |
| Workflow pipeline screens | Early — roadmap-scoped |

## IPC & FFI Integrations

- Electron ipc/preload; no direct native FFI.

## Local Development Scripts

```bash
pnpm --filter @titan/titan-workflow dev       # live reload
pnpm --filter @titan/titan-workflow build
pnpm --filter @titan/titan-workflow preview
```

## Dependency Boundaries

- Depends on `@titan/common`, `@titan/networking`, `@titan/ui`, `react`, `react-dom`, `zustand`.