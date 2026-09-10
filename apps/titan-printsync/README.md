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

## UI Screen & Feature Matrix

| Area | Status |
|---|---|
| Job queue + preview | Implemented |
| Color/ICC panel + ColorCheck | Implemented |
| Hot folder configuration | Implemented |
| Screening panel (native engine wiring) | Implemented |
| Ink cost panel | Implemented |

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | Electron + React + TypeScript |
| RIP Core | `titanrippen` (C++) + `titan-rip` (Rust) via N-API bridge |
| Color Engine | `titancolor` (Rust) + `services/colorvision` |
| State | Zustand |
| Design System | `@titan/ui` |

Note: the RIP is Titan's own C++/Rust pipeline — Adobe APPE is not used.

## Local Development Scripts

```bash
pnpm --filter @titan/titan-printsync dev
pnpm --filter @titan/titan-printsync build
pnpm run test -- --testPathPatterns=apps/titan-printsync
```

## Dependency Boundaries

- Manifests: `@titan/common`, `@titan/networking`, `@titan/ui`, React, Zustand.
- Engines via `titan-engine-bridge`; services via gRPC (`devicesync`, `colorvision`, `titanflow`).