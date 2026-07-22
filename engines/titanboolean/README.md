# TitanBoolean Engine

> Boolean path operations — union, subtraction, intersection, XOR (Rust).

## Overview

TitanBoolean implements Sutherland-Hodgman and Greiner-Hormann polygon clipping algorithms, extended to handle bezier curves through adaptive subdivision. It powers PlotSync's Combine/Subtract/Intersect tools and the geometry authority's contour integrity checks.

## Operations

- **Union:** Merge overlapping paths into a single outline
- **Subtract:** Remove one shape from another
- **Intersect:** Keep only the overlapping area
- **XOR (Exclude):** Keep non-overlapping areas only
- **Divide:** Split all paths at their intersections

## Tech Stack

- **Language:** Rust 1.97+
- **Depends on:** `titangeometry`

## Building

```bash
pnpm nx build titanboolean
pnpm nx test titanboolean
```
