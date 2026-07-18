# TitanRIP Engine™

> Core raster imaging processor — PDF decode, halftoning, transparency, and device rendering (C++).

## Overview

TitanRIP Engine is the core PDF-to-raster pipeline. It handles all aspects of converting print-ready files into device-specific raster data: PDF/PDF-X parsing, transparency group flattening, ICC color transform application, halftone screening, and multi-channel separation for CMYK + spot inks.

## Capabilities

- **PDF/PDF-X/APPE parsing:** Full PDF 2.0 spec support including PDF/X-1a, X-3, X-4
- **Transparency Flattening:** Correct rendering of blend modes and opacity masks
- **Halftone Screening:** AM (amplitude modulated) and FM (stochastic) screening
- **Color Separation:** CMYK + up to 12 additional spot channels (white, varnish, etc.)
- **ICC Transform:** Integration with `titancolor` for color space conversion
- **Multi-Core RIP:** Parallel tile rendering across available CPU cores
- **Virtual RIP Instances:** Run multiple RIP cores simultaneously for throughput

## Tech Stack

- **Language:** C++ 17
- **Build:** CMake 3.25+
- **PDF Parser:** Custom + Poppler subset
- **N-API Bridge:** Node.js N-API addon for PrintSync integration

## Building

```bash
pnpm nx build titanrippen
pnpm nx test titanrippen
```
