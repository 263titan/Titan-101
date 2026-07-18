# TitanGeometry Engine

> High-performance 2D vector geometry library (Rust).

## Overview

TitanGeometry is the foundational math library for all 2D vector operations in Titan. It provides fast, numerically stable implementations of geometric primitives, bezier curve math, path operations, and spatial queries — used by PlotSync's canvas, the boolean engine, the offset engine, and TruePath.

## Capabilities

- Point, line, segment, ray, polyline, polygon, bezier curve (quadratic + cubic)
- Bounding box computation and AABB tree spatial indexing
- Bezier subdivision, flattening, and arc-length parameterization
- Path winding number and point-in-polygon tests
- Nearest-point-on-path queries
- Affine transform (translate, rotate, scale, shear, matrix multiply)
- Robust floating-point predicates (Shewchuk-style)

## Tech Stack

- **Language:** Rust 1.75+
- **Build:** Cargo + cbindgen (C header generation for N-API bridge)
- **Bindings:** N-API (Node.js) + C FFI (C++ SDK)
- **Testing:** `cargo test` + property-based tests via `proptest`

## Building

```bash
# Build Rust library
pnpm nx build titangeometry

# Run tests
pnpm nx test titangeometry

# Build with benchmarks
cargo bench --manifest-path engines/titangeometry/Cargo.toml
```

## API

See [`docs/api/titangeometry.md`](../../docs/api/titangeometry.md) for the full public API reference.
