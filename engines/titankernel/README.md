# Titan Kernel

> GPU acceleration, zero-copy memory, real-time I/O, hardware communication core.

## Overview

`engines/titankernel` is the Titan performance kernel: real-time I/O paths, zero-copy memory handling, GPU compute abstraction, and hardware communication primitives. It is the substrate for compute-heavy stages (color LUTs, raster kernels) and for fast hardware data movement.

## Algorithmic Scope

- **Compute kernels** — e.g. the 3-D ICC LUT compute kernel with a CPU (ndarray) fallback path and a WGSL shader (`ICC_LUT_SHADER_WGSL`) behind the `ComputeKernelDispatcher` seam.
- **GPU pipeline (status)** — the `wgpu` compute pipeline is **network-gated**: `wgpu`/`naga` are not in the offline cargo registry, so the feature `gpu = ["dep:wgpu"]` will activate it; the dispatcher seam and shader source are ready.
- **Zero-copy / real-time I/O** — fast-path data movement for hardware buffers.

## Public API Surface

- `ComputeKernelDispatcher` — selects CPU vs GPU execution path.
- `ICC_LUT_SHADER_WGSL` — WGSL compute shader for the 3-D LUT.
- CPU ndarray LUT compute fallback.

## Memory & Threading Safety

- CPU kernels are data-layout-safe over owned arrays; GPU path will require explicit buffers + synchronization (`wgpu` model).
- Seam is designed so the dispatcher owns execution policy; callers never touch GPU state directly.

## Benchmarks & Testing

```bash
cargo test -p titankernel        # 42 tests incl. 3-D ICC LUT compute kernel
cargo clippy -p titankernel -- -D warnings
```

## Status

**Partial.** Compute kernel CPU path + WGSL stub complete; `wgpu` pipeline pending on network-enabled registry. See [`docs/TODOS.md`](../../docs/TODOS.md) for the gating light.