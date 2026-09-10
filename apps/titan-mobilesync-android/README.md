# Titan MobileSync — Android

> React Native Android client for production monitoring.

## Overview

The Android client renders the shared MobileSync screens (Job Queue, Device Status, Production Reports) against Titan services via `@titan/networking`. All UI/logic lives in `@titan/mobilesync-shared`; this package is the Android bootstrap.

## UI Screen & Feature Matrix

| Screen / Feature | Status |
|---|---|
| Job Queue screen | Implemented (via `libs/mobilesync-shared`) |
| Job Detail screen | Implemented (via `libs/mobilesync-shared`) |
| Device Status screen | Implemented (via `libs/mobilesync-shared`) |
| Production Report screen | Implemented (via `libs/mobilesync-shared`) |
| Push notifications (FCM) | **Todo** — see `src/index.ts` marker and [`docs/TODOS.md`](../../docs/TODOS.md) |
| Multi-site switching / remote job approval | Planned |

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | React Native |
| Navigation | React Navigation (bottom-tabs + stack) |
| State | Zustand |
| API | `@titan/networking` (gRPC) via `TitanApiClient` |
| Shared | `@titan/mobilesync-shared` |

## Local Development Scripts

```bash
pnpm --filter @titan/titan-mobilesync-android start
# From a monorepo root Metro config; see package.json/project.json for canonical targets.
```

## Dependency Boundaries

- Depends on `@titan/mobilesync-shared`, `@titan/networking`, `@titan/common`, React Navigation, `zustand`.