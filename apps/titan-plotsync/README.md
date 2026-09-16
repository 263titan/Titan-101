# Titan PlotSync™

> Professional vector design studio and contour-cut production tool.

### Core Languages & Runtime

<a href="https://nodejs.org">![Node.js](https://img.shields.io/badge/Node.js-5FA04E?style=for-the-badge&logo=node.js&logoColor=white)</a> <a href="https://pnpm.io">![pnpm](https://img.shields.io/badge/pnpm-F69220?style=for-the-badge&logo=pnpm&logoColor=white)</a> <a href="https://www.typescriptlang.org">![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)</a> <a href="https://www.rust-lang.org">![Rust](https://img.shields.io/badge/Rust-000000?style=for-the-badge&logo=rust&logoColor=white)</a>

### Frameworks & Desktop

<a href="https://electronjs.org">![Electron](https://img.shields.io/badge/Electron-47848F?style=for-the-badge&logo=electron&logoColor=white)</a> <a href="https://react.dev">![React](https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)</a> <a href="https://zustand.com">![Zustand](https://img.shields.io/badge/Zustand-E84B6C?style=for-the-badge&logo=zustand&logoColor=white)</a>

### Design System & Tools

<a href="https://nx.dev">![Nx](https://img.shields.io/badge/Nx-ACB6C2?style=for-the-badge&logo=nx&logoColor=white)</a> <a href="https://eslint.org">![ESLint](https://img.shields.io/badge/ESLint-4B32C3?style=for-the-badge&logo=eslint&logoColor=white)</a> <a href="https://jestjs.io">![Jest](https://img.shields.io/badge/Jest-C21325?style=for-the-badge&logo=jest&logoColor=white)</a>

### Hardware

<a href="https://github.com/noble/zigbee-serialport">![serialport](https://img.shields.io/badge/serialport-A84E2E?style=for-the-badge&logo=serialport&logoColor=white)</a>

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
| Perf gates (benchmark / memory / HPGL2+G-code+GPGL validation) | Implemented (`scripts/`, wired into public CI pipeline) |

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
pnpm --filter @titan/titan-plotsync benchmark:run
pnpm --filter @titan/titan-plotsync memory:leak-test
pnpm --filter @titan/titan-plotsync protocol:validate-hpgl2
pnpm --filter @titan/titan-plotsync protocol:validate-gcode
pnpm --filter @titan/titan-plotsync protocol:validate-gpgl
```

## Dependency Boundaries

- Manifests: `@titan/common`, `@titan/networking`, `@titan/motion-hal`, `@titan/ui`, `serialport`, `zustand`, React.
- Engines accessed via `titan-engine-bridge`; services via gRPC (`truepath`, `plotvision`, `devicesync`).