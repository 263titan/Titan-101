# Titan PlotSync™

> Professional vector design studio and contour-cut production tool.

## ⚙️ Tech Stack

| Tool | Version |
|------|---------|
| Node.js | 22.14.0 |
| pnpm | 11.25.0 |
| TypeScript | ~5.8.3 |
| React | ^19.x |
| Electron | ^33.x |
| Zustand | ^5.x |
| Nx | 23.1.1 |
| ESLint | ^10.x |
| Jest | ^30.x |

## Overview

PlotSync is Titan's flagship vinyl/cutting editor. It provides a vector design environment (drawing tools, layers, node editing, boolean path ops), auto-nesting and layout hints, registration marks for print-then-cut, and output to cutters through the motion-hal spooler and native engine bridge (titanboolean/titanoffset/truepath). Camera alignment is provided by the PlotVision service.

## Application Scope

Implemented:
- **Vector design tools** — 17+ tool families, 90+ tools (via `libs/motion-hal` + renderer).
- **Layer management** — named layers, lock/hide, layer-specific cut settings.
- **Boolean/offset/optimize paths** — via N-API bridge to Rust engines (titanboolean, titanoffset, truepath-engine).
- **AI layout hints** — alignment, distribution, spacing, rotation, overlap detection.
- **Registration marks** + print-then-cut alignment (PlotVision/TruePath orchestration).
- **Cut dispatch** — motion-hal spool stream generation (HPGL2/GPGL/RML1/DMPL), direct serial via `serialport`.
- **Material presets / job queue** — per-material speed/force/pass settings and queueing.

## UI Screen & Feature Matrix

| Area | Status |
|---|---|
| Canvas + viewport + tools | Implemented |
| Layers / properties panels | Implemented |
| Nesting dialog + AI layout hints | Implemented |
| Cut preview + device setup dialogs | Implemented |
| TruePath corner smoothing / blade compensation | Implemented (engine wired) |

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | Electron + React + TypeScript |
| Canvas | Renderer canvas; geometry via engines (N-API bridge) |
| Engines | `titanboolean`, `titanoffset`, `truepath-engine` (N-API), `plotvision-engine` (service) |
| Dispatch/Math | `@titan/motion-hal` |
| Hardware | `serialport` (direct cutter connection) |
| State | Zustand |
| Design System | `@titan/ui` |

## Local Development Scripts

```bash
pnpm --filter @titan/titan-plotsync dev
pnpm --filter @titan/titan-plotsync build
pnpm run test -- --testPathPatterns=apps/titan-plotsync
```

## Dependency Boundaries

- Manifests: `@titan/common`, `@titan/networking`, `@titan/motion-hal`, `@titan/ui`, `serialport`, `zustand`, React.
- Engines accessed via `titan-engine-bridge`; services via gRPC (`truepath`, `plotvision`, `devicesync`).