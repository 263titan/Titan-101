# Titan Production Manager™

> Production supervision API — job lifecycle, scheduling, and operations tracking.

## Overview

Production Manager is Titan's operations hub. It tracks jobs (order receipt through production), manages scheduling, and exposes a WebSocket-driven live view for supervisors. Analytics and certification integration come from the production-intel and colorvision services.

## Application Scope

Implemented:
- **Job lifecycle tracking** — order → prepress → print → finishing → QC → shipping states.
- **Inventory & material tracking** — substrate rolls, ink levels, consumables.
- **Scheduling** — device capacity planning surface.
- **Task management** — operator task assignment and completion.
- **Cost reporting foundations** — per-job material/ink/labor cost lines.
- **Analytics dashboard** — throughput, waste, revenue views.
- **Live updates** — WebSocket push to browsers.

## UI Screen & Feature Matrix

| Feature | Status |
|---|---|
| Express REST API | Implemented |
| WebSocket live updates | Implemented |
| Job lifecycle + scheduling + inventory | Implemented |
| G7 color QC integration (via colorvision) | Implemented |
| Rules-based routing (via titanflow) | Partial |
| Desktop (Electron) shell | Planned |
| PostgreSQL durable backend | Planned (state currently in-memory/seeded) |

## Tech Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js + TypeScript |
| Backend | Express 5 (REST) + `ws` (WebSocket) |
| State | In-memory (seeded) — durable store pending |
| Design System | `@titan/ui` (web views) |
| Analytics/AI | `services/production-intel` |

## Local Development Scripts

```bash
pnpm --filter @titan/titan-production-manager start
pnpm --filter @titan/titan-production-manager build
pnpm --filter @titan/titan-production-manager test
```

## Dependency Boundaries

- Manifests: `@titan/common`, `express`, `cors`, `ws`.
- Integrates with `services/production-intel`, `services/colorvision`, `services/titanflow`.