# TruePath™ Service

> Cut-path optimization service — corner smoothing, blade compensation, and overcut control.

## Overview

TruePath is the service wrapper around the `truepath-engine` (Rust). It receives raw contour paths from PlotSync, applies a suite of optimization algorithms, and returns production-ready cut paths for DeviceSync to stream to the cutter.

## Key Features

- **Corner Smoothing:** Convert sharp vector corners to smooth blade arcs
- **Blade Offset Compensation:** Adjust paths for cutter blade offset (tangential vs drag-knife)
- **Overcut Control:** Add tiny overcuts at path ends to ensure clean separation
- **Path Sequencing:** Optimal cut order to minimize head travel distance
- **Perforation Lines:** Convert solid lines to dashed perforation sequences
- **Weeding Guides:** Auto-generate weeding frame lines
- **Multi-Pass:** Generate pass sequences for thick or laminated materials

## Tech Stack

| Layer | Technology |
|---|---|
| Core Algorithm | `engines/truepath-engine` (Rust) |
| Service Wrapper | Node.js + TypeScript |
| IPC | gRPC (port 50053) |

## Development

```bash
pnpm run build
See this package.json for supported local commands.
pnpm run test -- --testPathPatterns=services\truepath
```
