# Titan PrintSync™

> Professional RIP workstation and print queue manager.

## Overview

PrintSync is Titan's professional RIP (Raster Image Processor) application — the production hub for wide-format and specialty printing. It decodes PDF/PDF-X files, applies ICC color management, and drives printers with advanced automation: hot folders, print-on-the-fly, printer pooling, tiling, nesting, and ink cost analytics.

## Key Features

- **TitanRIP Engine™:** PDF/PDF-X/APPE decode, transparency flattening, halftone screening
- **Color Management:** ICC/DeviceLink profiles, spot color libraries, white & varnish channels
- **Print Queue:** Drag-and-drop job management, priority queuing, parallel output
- **Hot Folders:** Watch folders for automated job ingestion
- **Tiling & Nesting:** Multi-panel tiling with bleed/overlap, and auto-nesting for job batches
- **Printer Pooling:** Route jobs to multiple printers for load balancing
- **Ink Cost Estimation:** Real-time ink coverage analysis and cost-per-job reporting
- **ColorCheck:** Baseline color verification tests (ISO/G7 compliance)
- **Substrate Presets:** Per-media color profiles and print settings
- **Production Manager Link:** Push completed jobs to Production Manager for tracking

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | Electron 30 |
| UI | React 18 + TypeScript |
| RIP Core | `titanrippen` (C++, loaded via N-API) |
| Color Engine | `titancolor` (Rust, via N-API) |
| State | Zustand |
| Design System | `libs/ui` |

## Directory Structure

```
titan-printsync/
├── src/
│   ├── main/
│   ├── renderer/
│   │   ├── queue/        # Job queue UI, drag-and-drop
│   │   ├── preview/      # Job soft-proof preview
│   │   ├── color/        # Profile picker, colorcheck panel
│   │   ├── hotfolders/   # Hot folder configuration UI
│   │   └── cost/         # Ink cost estimation panel
│   ├── preload/
│   └── shared/
├── assets/
├── package.json
└── project.json
```

## Development

```bash
pnpm --filter @titan/titan-printsync dev
pnpm --filter @titan/titan-printsync build
pnpm run test -- --testPathPatterns=apps\titan-printsync
```

## Dependencies

- `engines/titanrippen` — Core RIP engine
- `engines/titancolor` — Color math & ICC processing
- `services/devicesync` — Printer communication
- `services/colorvision` — Profile management & calibration
- `services/titanflow` — Workflow automation
- `libs/ui`, `libs/common`, `libs/networking`
