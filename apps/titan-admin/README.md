# Titan Admin Console

> Electron admin console for the Titan Production Suite.

## Overview

`apps/titan-admin` (`@titan/titan-admin`) is an Electron application built with `electron-vite`. It provides an operator/admin front-end shell wired to Titan services.

## Application Scope

- Electron main + preload + React renderer (electron-vite).
- Renders the admin UI shell and connects gRPC clients through `@titan/networking`.
- State via Zustand; UI from `@titan/ui` design system.

## UI Screen & Feature Matrix

| Screen / Feature | Status |
|---|---|
| Application shell (window, menu, wiring) | Implemented |
| Service connectivity (gRPC via `@titan/networking`) | Implemented |
| Feature panels / admin workflows | Early — placeholder scope until productized |

## IPC & FFI Integrations

- ipcMain/preload bridge generated per shell (electron-vite).
- Native engines are reached via gRPC services, not direct FFI.

## Local Development Scripts

```bash
pnpm --filter @titan/titan-admin dev       # electron-vite live reload
pnpm --filter @titan/titan-admin build     # production bundle
pnpm --filter @titan/titan-admin preview   # preview production build
```

## Dependency Boundaries

- Depends on `@titan/common`, `@titan/networking`, `@titan/ui`, `react`, `react-dom`, `zustand`.
- Should not import other applications' internals.