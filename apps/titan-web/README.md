# Titan Web

> React renderer shell served from an Electron host.

## Overview

`apps/titan-web` (`@titan/titan-web`) is an `electron-vite` React application. It is the thin web-style renderer shell used for Titan panels delivered through an Electron window.

## Application Scope

- React renderer with Zustand state and `@titan/ui` components.
- Connects to Titan services over gRPC via `@titan/networking`.
- Currently a foundation shell — product screens are added per roadmap.

## UI Screen & Feature Matrix

| Screen / Feature | Status |
|---|---|
| Renderer shell (window, routing foundation) | Implemented |
| gRPC service connectivity | Implemented |
| Product feature panels | Early — scope defined by roadmap |

## IPC & FFI Integrations

- Electron ipc/preload via electron-vite; no direct native FFI.

## Local Development Scripts

```bash
pnpm --filter @titan/titan-web dev       # live reload
pnpm --filter @titan/titan-web build
pnpm --filter @titan/titan-web preview
```

## Dependency Boundaries

- Depends on `@titan/common`, `@titan/networking`, `@titan/ui`, `react`, `react-dom`, `zustand`.