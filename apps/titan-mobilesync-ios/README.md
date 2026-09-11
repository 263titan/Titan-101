# Titan MobileSync — iOS

> React Native iOS client for production monitoring.

## Overview

The iOS client renders the shared MobileSync screens (Job Queue, Job Detail, Device Status, Production Reports) against Titan services via `@titan/networking`. All UI/logic lives in `@titan/mobilesync-shared`; this package is the iOS bootstrap.

## UI Screen & Feature Matrix

| Screen / Feature | Status |
|---|---|
| Job Queue screen | Implemented (via `libs/mobilesync-shared`) |
| Job Detail screen | Implemented (via `libs/mobilesync-shared`) |
| Device Status screen | Implemented (via `libs/mobilesync-shared`) |
| Production Report screen | Implemented (via `libs/mobilesync-shared`) |
| Push notifications (APNs) | **Todo** — see `src/index.ts` marker and [`docs/TODOS.md`](../../docs/TODOS.md) |
| Multi-site switching / remote job approval | Planned |

### Core Languages & Runtime

<a href="https://nodejs.org">![Node.js](https://img.shields.io/badge/Node.js-5FA04E?style=for-the-badge&logo=node.js&logoColor=white)</a> <a href="https://pnpm.io">![pnpm](https://img.shields.io/badge/pnpm-F69220?style=for-the-badge&logo=pnpm&logoColor=white)</a> <a href="https://www.typescriptlang.org">![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)</a>

### Frameworks

<a href="https://reactnative.dev">![React Native](https://img.shields.io/badge/React_Native-61DAFB?style=for-the-badge&logo=react-native&logoColor=white)</a>

### Tools

<a href="https://nx.dev">![Nx](https://img.shields.io/badge/Nx-ACB6C2?style=for-the-badge&logo=nx&logoColor=white)</a>

## Local Development Scripts

```bash
pnpm --filter @titan/titan-mobilesync-ios start
# Requires macOS + Xcode for simulator/device. See package.json/project.json for canonical targets.
```

## Dependency Boundaries

- Depends on `@titan/mobilesync-shared`, `@titan/networking`, `@titan/common`, React Navigation, `zustand`.