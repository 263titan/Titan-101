# TitanColor Engine

> Color math — ICC transforms, Delta-E calculations, spot color mapping (Rust).

## Overview

TitanColor is Titan's dedicated color science library. It handles ICC profile parsing and application, Delta-E color difference calculations (1976, 2000, CMC), spectral data processing, and spot color to device color mapping. It is the computational core behind ColorVision and PrintSync's color management pipeline.

## Capabilities

- ICC profile parsing (v2 and v4) and application (PCS: Lab, XYZ)
- DeviceLink profile chaining
- Delta-E 1976, Delta-E 2000, CMC 2:1, and DIN99 color difference metrics
- Spectral to tristimulus (XYZ) conversion with standard illuminants (D50, D65)
- Gamut mapping (perceptual, relative colorimetric, saturation, absolute)
- Spot color nearest-match search against Pantone, HKS, and custom libraries
- G7 NPDC curve computation

## Tech Stack

- **Language:** Rust 1.97+
- **Spectral data:** 400–700 nm @ 10 nm intervals
- **Depends on:** None (fully self-contained)

## Building

```bash
pnpm nx build titancolor
pnpm nx test titancolor
```
