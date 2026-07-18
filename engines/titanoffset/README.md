# TitanOffset Engine

> Path offsetting and stroke expansion engine (Rust).

## Overview

TitanOffset computes parallel offset paths (inset and outset) for arbitrary bezier paths, and expands strokes into filled outlines. It is used for blade compensation in TruePath, shadow and glow effects in PlotSync, and kerf adjustment in cut workflows.

## Capabilities

- Variable-width stroke expansion (constant and tapered)
- Inset and outset offset (Minkowski sum / signed distance)
- Miter, round, and bevel join styles
- Flat, round, and square cap styles
- Numerically stable handling of cusp nodes and very short segments

## Building

```bash
pnpm nx build titanoffset
pnpm nx test titanoffset
```
