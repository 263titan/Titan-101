# TitanBoolean Engine

> Boolean path operations — Union, Subtract, Intersect, XOR (Rust, Clipper2-backed).

## Overview

TitanBoolean performs polygon boolean clearance via the **Clipper2** engine (integer-grid Clipper2 `PathsD`, `f64`→integer at 4 decimal places, fill rule `NonZero`). It powers PlotSync's Combine/Subtract/Intersect tools and the geometry authority's contour integrity checks.

## Operations

- **Union** — merge subject and clip into their combined outline (`clipper2` `union_d`).
- **Subtract** — remove the clip from the subject (`difference_d`).
- **Intersect** — keep only the overlap (`intersect_d`).
- **XOR (Exclude)** — keep non-overlapping area only (`xor_d`).

Note: there is no "Divide" operation. (Sutherland-Hodgman / Greiner-Hormann implementations were removed in the Clipper2 rewrite.)

## Public API Surface

- `Point` (`new`, `zero`, `distance_to`, `cross`, `dot`, `lerp`, `normalise`, `magnitude`).
- `Polygon` (`new`, `area`, `ensure_ccw`, `ensure_cw`, `edges`, `contains_point`, `bbox`, `len`, `is_empty`).
- `BooleanOp::{Union, Subtract, Intersect, Xor}`.
- `boolean_op(subject: &Polygon, clip: &Polygon, op: BooleanOp) -> Vec<Polygon>` (empty for degenerate inputs; disjoint results returned as separate polygons).
- `minkowski_sum(a, b)` (convex polygons, both CCW) — used by the offset engine.
- `circle_polygon(center, radius, segments)`, `rect_polygon(x, y, w, h)` — test/sample generators.

### Languages & Build

<a href="https://www.rust-lang.org">![Rust](https://img.shields.io/badge/Rust-000000?style=for-the-badge&logo=rust&logoColor=white)</a>

### Tools

<a href="https://nx.dev">![Nx](https://img.shields.io/badge/Nx-ACB6C2?style=for-the-badge&logo=nx&logoColor=white)</a>

## Building

```bash
cargo build -p titanboolean
cargo test -p titanboolean          # ~21 tests incl. boolean + geometry regressions
cargo clippy -p titanboolean --all-targets -- -D warnings

# Nx-wired equivalents:
pnpm nx run titanboolean:build
pnpm nx run titanboolean:test
```

## Status

Implemented and verified (Clipper2 rewrite committed; S-H/G-H code deleted).