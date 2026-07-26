# Titan FontSync™

> Font library management, cloud sync, and network font activation.

## Overview

FontSync is Titan's dedicated font management application. It maintains a curated font library with cloud sync, detects missing fonts in incoming jobs, repairs broken font references, and activates fonts network-wide for team environments.

## Key Features

- **Font Library Browser:** Preview, filter, tag, and organize fonts
- **Cloud Sync:** Sync font libraries across workstations in the team
- **Duplicate Detection:** Identify and resolve duplicate or conflicting font files
- **Missing Font Repair:** Automatically match and substitute missing fonts in imported jobs
- **Network Activation:** Activate fonts on remote workstations without manual file copying
- **License Validation:** Integrates with Font Authority to flag unlicensed fonts
- **Font Packaging:** Bundle required fonts with exported job files

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | Electron 30 |
| UI | React 18 + TypeScript |
| Font Rendering | HarfBuzz / FreeType (via Titan Font Engine) |
| State | Zustand |
| Design System | `libs/ui` |

## Development

```bash
pnpm --filter @titan/titan-fontsync start
pnpm --filter @titan/titan-fontsync build
pnpm run test -- --testPathPatterns=apps\titan-fontsync
```

## Dependencies

- `services/fontsrv` — Font scanning & activation backend
- `authorities/font-authority` — License validation
- `libs/ui`, `libs/common`, `libs/networking`
