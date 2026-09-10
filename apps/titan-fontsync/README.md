# Titan FontSync™

> Font library browser with cloud sync, network activation, and license validation.

## Overview

FontSync is Titan's font management application. It maintains a curated font library, syncs it across workstations, detects missing fonts in incoming jobs, and works with the FontSrv service for network-wide activation and Font Authority license validation.

## Application Scope

Implemented:
- Font library browsing (React UI, Zustand state).
- Cloud sync of the font library.
- Missing-font detection/repair flows.
- License validation integration with `services/fontsrv` + `authorities/font-authority`.
- Network font serving backend (`services/fontsrv`).

## UI Screen & Feature Matrix

| Feature | Status |
|---|---|
| Font browser (preview/filter/tag) | Implemented |
| Cloud sync | Implemented |
| Missing font repair / substitution | Implemented (flow via fontsrv) |
| Network activation | Implemented (via fontsrv) |
| Font packaging with job export | Planned |

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | Electron + React + TypeScript |
| State | Zustand |
| Design System | `@titan/ui` |
| Backend | gRPC (`@titan/fontsrv`, `@titan/networking`) |

## Local Development Scripts

```bash
pnpm --filter @titan/titan-fontsync dev
pnpm --filter @titan/titan-fontsync build
# See package.json for the canonical local commands.
```

## Dependency Boundaries

- Depends on `@titan/ui`, `@titan/common`, `@titan/networking`, React, Zustand; backends: `services/fontsrv`, `authorities/font-authority`.