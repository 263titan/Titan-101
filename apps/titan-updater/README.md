# Titan Updater (client)

> Update client logic — manifest polling, checksum verification, delta/artifact selection.

## Overview

`apps/titan-updater` is the client-side update library of the Titan auto-update system. It evaluates update availability (channel config such as `autoDownload`), selects between delta patches and full artifacts, and prepares downloads for the central updater service.

## Application Scope

- **Update polling** — query the update manifest from the updater service.
- **Delta vs full artifact selection** — prefer `delta` patches when present, fall back to full `artifact`.
- **Channel config** — `autoDownload` and related settings.
- Designed to run embedded (e.g. inside TitanDaemon orchestration) rather than standalone.

## UI Screen & Feature Matrix

| Feature | Status |
|---|---|
| Manifest evaluation + delta/artifact selection | Implemented |
| Checksum/SHA-256 verification of downloads | Implemented |
| bsdiff/bspatch binary diff patching | Planned |
| Staged canary/beta/stable channels | Service-side (`services/updater`) |
| Rollback snapshot | Planned |

### Core Languages & Runtime

<a href="https://nodejs.org">![Node.js](https://img.shields.io/badge/Node.js-5FA04E?style=for-the-badge&logo=node.js&logoColor=white)</a> <a href="https://pnpm.io">![pnpm](https://img.shields.io/badge/pnpm-F69220?style=for-the-badge&logo=pnpm&logoColor=white)</a> <a href="https://www.typescriptlang.org">![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)</a>

### Frameworks & Desktop

<a href="https://electronjs.org">![Electron](https://img.shields.io/badge/Electron-47848F?style=for-the-badge&logo=electron&logoColor=white)</a>

### Tools

<a href="https://nx.dev">![Nx](https://img.shields.io/badge/Nx-ACB6C2?style=for-the-badge&logo=nx&logoColor=white)</a>

## Local Development Scripts

```bash
pnpm --filter @titan/titan-updater build
pnpm --filter @titan/titan-updater test
```

## Dependency Boundaries

- Manifest: only `@titan/common`.
- Tightly coupled to `services/updater` (API + artifact layout).