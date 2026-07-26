# Titan Updater

> Auto-update client — delta patch downloads and staged rollouts.

## Overview

Titan Updater is the client-side component of Titan's auto-update system. It runs as part of TitanDaemon, polls the central update server, downloads delta patches (binary diffs rather than full installers), verifies signatures, and applies updates with minimal disruption.

## Key Features

- **Delta Updates:** Download only changed file segments, not full installers
- **Signature Verification:** All packages verified against Titan's code-signing certificate
- **Staged Rollouts:** Support for canary/beta/stable update channels
- **Rollback:** Keep one previous version snapshot for emergency rollback
- **Background Download:** Downloads during idle time, applies on next launch
- **Update Notifications:** Notifies users via Launcher when updates are ready

## Tech Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js 20 + TypeScript |
| HTTP | `got` with retry and checksum verification |
| Delta Patching | `bsdiff`/`bspatch` bindings |
| Crypto | Node.js `crypto` — SHA-256 verification |

## Development

```bash
pnpm --filter @titan/titan-updater build
pnpm --filter @titan/titan-updater test
```
