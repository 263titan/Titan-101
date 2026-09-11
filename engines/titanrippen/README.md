# TitanRIP Engine™

> Core raster imaging processor — PDF decode, halftoning, transparency, and device rendering (C++).

### Languages & Build

<a href="https://isocpp.org">![C++](https://img.shields.io/badge/C%2B%2B-00599C?style=for-the-badge&logo=cplusplus&logoColor=white)</a> <a href="https://cmake.org">![CMake](https://img.shields.io/badge/CMake-DA3402?style=for-the-badge&logo=cmake&logoColor=white)</a> <a href="https://www.rust-lang.org">![Rust](https://img.shields.io/badge/Rust-000000?style=for-the-badge&logo=rust&logoColor=white)</a>

### Tools

<a href="https://nx.dev">![Nx](https://img.shields.io/badge/Nx-ACB6C2?style=for-the-badge&logo=nx&logoColor=white)</a>

## Overview

TitanRIP Engine is the core PDF-to-raster pipeline. It handles all aspects of converting print-ready files into device-specific raster data: PDF/PDF-X parsing, transparency group flattening, ICC color transform application, halftone screening, and multi-channel separation for CMYK + spot inks.

## Capabilities

- **PDF/PDF-X/APPE parsing:** Full PDF 2.0 spec support including PDF/X-1a, X-3, X-4
- **Transparency Flattening:** Correct rendering of blend modes and opacity masks
- **Color Separation:** CMYK + up to 12 additional spot channels (white, varnish, etc.)
- **ICC Transform:** Integration with `titancolor` for color space conversion
- **Multi-Core RIP:** Parallel tile rendering across available CPU cores
- **Virtual RIP Instances:** Run multiple RIP cores simultaneously for throughput

## Next-Gen Production Screening (`screening.hpp`)

Physics-aware, multi-level droplet placement for industrial printheads. Six
technologies differentiate `titanrippen` from legacy 1-bit single-drop engines:

1. **VSDT — Variable Droplet Multi-Density Screening.** Multi-bit threshold maps
   produce 2–4-bit droplet levels (e.g. 4.5 / 9 / 20 pL, Epson XP600 VSDT) instead of binary on/off,
   eliminating grain in highlights while preserving optical density in shadows.
2. **Blue-Noise / Green-Noise Stochastic (2nd-gen FM).** Void-and-cluster threshold
   arrays give an isotropic, high-spatial-frequency dot distribution that removes
   Moiré and film grain. Green-noise variant pairs dots for high-ink-absorbent media.
3. **XM Hybrid (Cross-Modulated AM/FM).** AM supercells rule midtones for smooth
   tone; FM dot frequency takes over in extreme highlights (<5%) and shadows (>95%)
   to prevent dot loss and dot bridging.
4. **Ring / Concentric Micro-Dot (Direct Ink Optimization).** Hollow ring dot
   geometry lets surface tension + capillary action fill the core, cutting TAC and
   raw ink 15–25% without observable gamut or density loss.
5. **Dynamic GCR & Ink Limiting.** Gray component replacement extracts neutral CMY
   into K plus global TAC clamping, preventing pooling/bleeding and cutting ink use.
6. **Pass-Overlap Interweaving (Gradient Feathering).** Triangular pass-interleave
   masks are woven into the drop matrix, eliminating horizontal micro-pass banding.

**Production-calibration extras:**
- **Linearization LUT.** 1D per-channel LUTs applied immediately before screening
  compensate for density/dot-gain shifts under VSDT and GCR, preserving gamut and
  tonal accuracy across vinyl, banner, canvas, and rigid boards.
- **Real-time Spot Channel Generation.** Concurrent White / Varnish / Primer masks
  (underprint flood, overprint choke, or spot-fill) are generated in-plane so spot
  rasterization does not multiply RIP compute time.

Each routine is stateless and thread-safe. `ScreeningEngine::screenProduction`
runs the full pipeline (GCR → screen → pass weave) and returns a real-time
`InkEstimate` (picoliter cost / % saved) before the first printhead command is
spooled.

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
