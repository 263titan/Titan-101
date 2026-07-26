# Titan PlotSync™

> Professional vector design studio and contour-cut production tool.

## Overview

PlotSync is Titan's answer to SAi Flexi's cutting interface. It provides a full vector design environment with drawing tools, layer management, auto-nesting, and seamless output to thousands of cutter models via DeviceSync. It integrates the TruePath™ engine for optimized cut paths and PlotVision™ for camera-based contour alignment.

## Key Features

- **Vector Design Tools:** Bezier curves, shapes, text, node editing, boolean operations
- **Layer Management:** Named layers, lock/hide, layer-specific cut settings
- **Auto-Nesting:** Intelligent shape packing to minimize material waste
- **Contour Cutting:** Automatic contour detection around printed graphics
- **Registration Marks:** Automatic placement for print-then-cut workflows
- **TruePath™ Integration:** Corner smoothing, blade compensation, overcut minimization
- **PlotVision™ Integration:** Camera-based alignment for precise multi-layer cutting
- **Device Support:** Thousands of cutter models via DeviceSync (Roland, Mimaki, Graphtec, etc.)
- **Material Presets:** Per-material speed, force, and pass settings
- **Job Queue:** Queue and schedule multiple cut jobs

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | Electron 30 |
| UI | React 18 + TypeScript |
| Canvas | Custom WebGL canvas via `titangeometry` bindings |
| Engines | `titangeometry`, `titanboolean`, `titanoffset`, `truepath-engine` (via N-API) |
| State | Zustand + Immer |
| Design System | `libs/ui` |

## Directory Structure

```
titan-plotsync/
├── src/
│   ├── main/
│   ├── renderer/
│   │   ├── canvas/       # WebGL render loop, viewport, tools
│   │   ├── panels/       # Tool panels, layer panel, properties
│   │   ├── dialogs/      # Nesting dialog, device setup, cut preview
│   │   └── store/        # Zustand state slices
│   ├── preload/
│   └── shared/
├── assets/
├── package.json
└── project.json
```

## Development

```bash
pnpm --filter @titan/titan-plotsync dev
pnpm --filter @titan/titan-plotsync build
pnpm run test -- --testPathPatterns=apps\titan-plotsync
```

## Dependencies

- `engines/titangeometry` — Vector math
- `engines/titanboolean` — Boolean path ops
- `engines/titanoffset` — Path offsetting
- `engines/truepath-engine` — Cut optimization
- `engines/plotvision-engine` — Vision alignment
- `services/devicesync` — Cutter communication
- `services/truepath` — Cut path service
- `services/plotvision` — Vision alignment service
- `libs/ui`, `libs/common`, `libs/networking`
