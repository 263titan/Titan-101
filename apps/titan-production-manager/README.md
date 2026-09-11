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

### Core Languages & Runtime

<a href="https://nodejs.org">![Node.js](https://img.shields.io/badge/Node.js-5FA04E?style=for-the-badge&logo=node.js&logoColor=white)</a> <a href="https://pnpm.io">![pnpm](https://img.shields.io/badge/pnpm-F69220?style=for-the-badge&logo=pnpm&logoColor=white)</a> <a href="https://www.typescriptlang.org">![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)</a>

### Frameworks

<a href="https://expressjs.com">![Express](https://img.shields.io/badge/Express-000000?style=for-the-badge&logo=express&logoColor=white)</a>

### Tools

<a href="https://nx.dev">![Nx](https://img.shields.io/badge/Nx-ACB6C2?style=for-the-badge&logo=nx&logoColor=white)</a>

## Local Development Scripts

```bash
pnpm --filter @titan/titan-production-manager start
pnpm --filter @titan/titan-production-manager build
pnpm --filter @titan/titan-production-manager test
```

## Dependency Boundaries

- Manifests: `@titan/common`, `express`, `cors`, `ws`.
- Integrates with `services/production-intel`, `services/colorvision`, `services/titanflow`.