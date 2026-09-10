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

## Tech Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js + TypeScript |
| Crypto | Node `crypto` (SHA-256) |
| Transport | HTTP to `services/updater` |

## Local Development Scripts

```bash
pnpm --filter @titan/titan-updater build
pnpm --filter @titan/titan-updater test
```

## Dependency Boundaries

- Manifest: only `@titan/common`.
- Tightly coupled to `services/updater` (API + artifact layout).