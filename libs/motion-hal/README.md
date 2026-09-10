# Titan Motion HAL (TypeScript)

> Cutter/print math, driver profiles, spooling, calibration, nesting, separation, weeding, and export utilities.

## Overview

`libs/motion-hal` (`@titan/motion-hal`) is the TypeScript motion and production-math library used by the print/cut product line. It spans driver metadata and dispatch encoding through spool stream generation, blade-offset kinematics, roll nesting, color separation, weeding geometry, calibration, and PDF/vector export.

## Package Purpose

| Export group | Purpose |
|---|---|
| `drivers/cutter-registry`, `cutter-catalog`, `cutter-profiles`, `printer-profiles` | Brand/model catalog, capability profiles, USB pinning, wire protocol specs. |
| `drivers/arms-marks` | ARMS registration mark specs + layout to HPGL2/GPGL/GCode. |
| `kinematics/blade-offset` | Blade-offset compensation path math. |
| `spooler/spooler` | Spool stream building (`HPGL2`, `GPGL`, `RML1`, `DMPL`, canvas→machine transforms). |
| `nesting/roll-efficiency`, `matrix-array`, `job-tiling` | Roll efficiency scoring, matrix placement + weed lines, tile planning. |
| `separation/color-separation` | Color strategy stage planning. |
| `weeding/weeding` | Weed border/split-line geometry. |
| `calibration/calibration` | Scale correction, axis calibration reports, blade-offset test patterns. |
| `export/*` | BMP/TIFF encoders, high-res stream export, PDF assembly (raster + vector + shape conversion). |
| `typography/*` | Vector curve generation from fonts (`opentype.js`) + script welding. |
| `contour/*` | Polyline offset (`polygon-clipping`) + raster contour tracing/RDP simplification. |
| `registration/registration-marks` | Registration mark layout generation. |

## API Usage Examples

```ts
import { toDispatchProtocol, buildSpoolStream, computeTilePlan } from '@titan/motion-hal';

const protocol = toDispatchProtocol(model, language);       // driver byte stream
const stream = buildSpoolStream(job, settings);             // spool stream object
const plan = computeTilePlan({ ... });                      // per-tile assignments
```

## Consumer Map

- PlotSync (dispatch, spool, blade offset, calibration)
- PrintSync (separation, tiling, export, registration)
- Test/sim tooling with print-cut math dependence

## Development

```bash
# No package.json scripts; consumed via tsconfig paths.
# Run the workspace test suite that exercises this package:
pnpm run test -- motion-hal
```

## Status

Implemented and widely consumed. Script-weld/halftone-adjacent features track engine-side equivalents.