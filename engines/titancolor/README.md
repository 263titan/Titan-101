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

### Languages & Build

<a href="https://www.rust-lang.org">![Rust](https://img.shields.io/badge/Rust-000000?style=for-the-badge&logo=rust&logoColor=white)</a>

### Tools

<a href="https://nx.dev">![Nx](https://img.shields.io/badge/Nx-ACB6C2?style=for-the-badge&logo=nx&logoColor=white)</a>

## Building

```bash
pnpm nx build titancolor
pnpm nx test titancolor
```
