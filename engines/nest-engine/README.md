# Nest Engine

> Titan true-shape nesting engine with No-Fit Polygon computation.

## Overview

`engines/nest-engine` is a Rust crate for true-shape (non-bounding-box) 2D nesting. Instead of legacy bounding-box nesters it reasons about actual contour geometry via **No-Fit Polygons (NFP)**, enabling interlocking layouts of complex shapes with grain-direction awareness.

## Algorithmic Scope

- **NFP construction** — `nfp`, `minkowski_difference`, `minkowski_sum`.
- **Nesting placement** — `nest_true_shape` over `NestShape` inputs (rotation allowed, spacing, grain lock, priority), sliding candidates along the NFP via `slide_along_nfp`.
- **Parametric fit** — `parametric` module for parameterized shapes.
- **GPU acceleration (future)** — described in the crate docs; CPU implementation is current.

## Public API Surface

- `NestShape`, `PlacedShape`, `TrueShapeNestResult`, `nest_true_shape(shapes, width_mm, spacing, ...)`.
- `Polygon`, `Pt`, `minkowski_difference`, `minkowski_sum`.
- `Nfp`, `slide_along_nfp`.
- `version()` — crate version string.

## Memory & Threading Safety

- Pure CPU algorithms over owned geometry; no unsafe code or global state. Ready for parallel placement when `rayon` is introduced.

## Benchmarks & Testing

```bash
cargo test -p nest-engine        # includes end-to-end nesting tests
cargo bench -p nest-engine       # benches/ — placement performance
cargo clippy -p nest-engine -- -D warnings
```

Prebuilt N-API artifacts in `build/*.node` (darwin-x64/arm64, win32-x64) enable JS-side packing/placement.

## Status

Implemented (CPU). GPU-accelerated NFP is a roadmap item — see [`docs/TODOS.md`](../../docs/TODOS.md).