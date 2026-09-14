# Titan PrintSync™

> Professional RIP workstation and print queue manager.

## Overview

PrintSync is Titan's RIP (Raster Image Processor) application — the production hub for wide-format printing. It decodes PDF files, applies ICC color management and spot-color channels, rasterizes through the C++ `titanrippen` engine with adaptive halftone screening (`titan-rip`), and drives printers with hot folders, tiling/nesting, printer pooling, and ink-cost analytics.

## Application Scope

Implemented:
- **RIP pipeline** — PDF decode → ICC transform → `titan-rip` adaptive screening (CLASSIC / ADVANCED / TITAN AUTO-SCREEN™), exposed through the N-API bridge (`PrepressScreeningPanel`).
- **Color management** — ICC/DeviceLink profiles, spot color libraries, white & varnish channels.
- **Print queue** — drag-and-drop job management, priorities, parallel output.
- **Hot folders** — automated job ingestion.
- **Tiling & nesting** — multi-panel tiling with bleed/overlap and job-batch nesting.
- **Ink cost estimation** — per-job coverage and cost reporting.
- **ColorCheck** — baseline color verification (ISO/G7 compliance) via `services/colorvision`.
- **Substrate presets** and **Production Manager handoff**.
- **Device health dashboards** — real-time print-head health metrics and RUL forecasts streamed from TitanDaemon via the `daemon:device-health-event` / `daemon:device-rul-forecast` IPC channels (from the DeviceSync + `telemetry-engine` pipeline), materialized in renderer dashboards.
- **Device trend charts** — windowed 24h/7d/30d health + RUL + nozzle-dropout visuals (`DeviceTrendChart`, `DeviceHealthPanel`).
- **Alerts feed** — live device alerts with severity badges and acknowledgment flow.
- **Consumable lifecycle panel** — ink/consumable levels, depletion forecasts and refill status (`ConsumablePanel`).
- **Maintenance panel** — due/overdue maintenance schedule derived from health forecasts, with mark-done rescheduling (`MaintenancePanel`).

## Main-Process IPC Bridge

`src/main/daemonBridge.ts` exposes TitanDaemon/DeviceSync capabilities to the renderer:

- `daemon:submit-file`, `daemon:cancel-job`, `daemon:get-stats`, `daemon:get-active-jobs`, `daemon:get-health`
- `daemon:daemon-ping`, `daemon:daemon-status`, `daemon:daemon-subscribe`, `daemon:daemon-unsubscribe`
- `daemon:device-health-subscribe` / `daemon:device-health-unsubscribe` — subscribe to live `device:health-event`/`device:rul-forecast` streams; pushes arrive on `daemon:device-health-event` and `daemon:device-rul-forecast`.
- Digital twin RPCs — `daemon:get-device-health-history`, `daemon:get-device-alerts`, `daemon:get-consumables`, `daemon:get-maintenance`, `daemon:record-maintenance-complete`.
- Push channels — `daemon:device-nozzle-health`, `daemon:device-alert`, `daemon:consumable-state`, `daemon:maintenance-recommendation` (with matching subscribe/unsubscribe IPC).
- DeviceSync: `daemon:list-devices`, `daemon:get-device-status`, `daemon:discover-devices`, `daemon:send-job-to-device`, `daemon:cancel-device-job`.

## UI Screen & Feature Matrix

| Area | Status |
|---|---|
| Job queue + preview | Implemented |
| Color/ICC panel + ColorCheck | Implemented |
| Hot folder configuration | Implemented |
| Screening panel (native engine wiring) | Implemented |
| Ink cost panel | Implemented |
| Device health + RUL dashboard | Implemented |
| Device trend charts (24h/7d/30d) + alerts feed | Implemented |
| Consumable lifecycle panel | Implemented |
| Maintenance schedule panel | Implemented |

### Core Languages & Runtime

<a href="https://nodejs.org">![Node.js](https://img.shields.io/badge/Node.js-5FA04E?style=for-the-badge&logo=node.js&logoColor=white)</a> <a href="https://pnpm.io">![pnpm](https://img.shields.io/badge/pnpm-F69220?style=for-the-badge&logo=pnpm&logoColor=white)</a> <a href="https://www.typescriptlang.org">![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)</a>

### Frameworks & Desktop

<a href="https://electronjs.org">![Electron](https://img.shields.io/badge/Electron-47848F?style=for-the-badge&logo=electron&logoColor=white)</a> <a href="https://react.dev">![React](https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)</a>

### Tools

<a href="https://nx.dev">![Nx](https://img.shields.io/badge/Nx-ACB6C2?style=for-the-badge&logo=nx&logoColor=white)</a>

## Local Development Scripts

```bash
pnpm --filter @titan/titan-printsync dev
pnpm --filter @titan/titan-printsync build
pnpm run test -- --testPathPatterns=apps/titan-printsync
```

## Dependency Boundaries

- Manifests: `@titan/common`, `@titan/networking`, `@titan/ui`, React, Zustand.
- Engines via `titan-engine-bridge`; services via gRPC (`devicesync`, `colorvision`, `titanflow`).