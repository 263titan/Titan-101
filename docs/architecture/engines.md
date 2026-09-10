# Titan Engine Architecture — Native Computation Layer

> Integration strategy for the high-performance native engines that power Titan. The single source of truth for engine scope is each engine's own README; this document explains how the layer is built and wired.

## Engine Catalog

Rust engine crates (Cargo workspace, `engines/`):

| Crate | Responsibility | Entry point |
|---|---|---|
| [`titangeometry`](../../engines/titangeometry/README.md) | 2D vector geometry primitives | `./` |
| [`titanboolean`](../../engines/titanboolean/README.md) | Boolean path ops (clipper2-backed) | `union_d`/`difference_d`/`intersect_d`/`xor_d` |
| [`titanoffset`](../../engines/titanoffset/README.md) | Path offsetting | `./` |
| [`titancolor`](../../engines/titancolor/README.md) | ICC transforms, Delta-E, gamut mapping | `./` |
| [`truepath-engine`](../../engines/truepath-engine/README.md) | Cut-path optimization (HPGL/2, GPGL) | `./` |
| [`plotvision-engine`](../../engines/plotvision-engine/README.md) | Mark detection + contour tracing | `./` |
| [`titan-rip`](../../engines/titan-rip/README.md) | Adaptive halftoning + RIP raster pipeline | `screenBuffer*` via bridge |
| [`titankernel`](../../engines/titankernel/README.md) | GPU/zere-copy kernel core (wgpu pipeline pending) | `ComputeKernelDispatcher` |
| [`titan-imagedecode`](../../engines/titan-imagedecode/README.md) | Memory-mapped lazy image decode | `probe_artwork`/`decode_thumbnail` |
| [`nest-engine`](../../engines/nest-engine/README.md) | True-shape nesting via No-Fit Polygon | `nest_true_shape` |
| [`simulation-core`](../../engines/simulation-core/README.md) | L1 digital-twin execution simulator | `SimulationReport` |
| [`telemetry-engine`](../../engines/telemetry-engine/README.md) | Machine metrics aggregation | `TelemetryAggregator` |
| [`ai-engine`](../../engines/ai-engine/README.md) | On-device ONNX Runtime inference | `AIEngine::load_model_from_memory` |
| [`motion-hal`](../../engines/motion-hal/README.md) | Cutter motion geometry + driver encoding model | `MachineDriver` |
| [`colorvision-server`](../../engines/colorvision-server/README.md) | Native Rust gRPC color-vision service | gRPC :50055 |

Plus the **`titanrippen`** C++ rasterizer (PDF → raster, supporting `titan-rip`) in `engines/titanrippen`, and the **`titan-engine-bridge`** N-API addon that exposes Rust engines to Node.js.

## Build Model

- **Cargo workspace** — `engines/Cargo.toml` defines the workspace; `cargo build --workspace` / `cargo test --workspace` / `cargo clippy --workspace --all-targets -- -D warnings` are the engine gates (`pnpm run test:engines`).
- **`build.rs` codegen** — crates that need generated code (colorvision-server, titan-engine-bridge) generate their bindings at build time.
- **N-API artifacts** — some engines produce prebuilt `.node` binaries in `build/` (darwin-x64/arm64, win32-x64) loaded by JS consumers.
- **Contract generation** — the gRPC clients in `libs/networking/src/grpc/generated` come from `proto/*.proto` via `pnpm run codegen:proto`, keeping JS and Rust in lockstep.

## Integration Strategy

*By default, integration happens **in-process** through the N-API bridge* so sign-path/data-heavy work avoids network and serialization cost:

```
Node/TS app  ──► titan-engine-bridge (index.node)  ──► Rust engine crates
```

*Across-process or microservice-style calls* go over gRPC where the engine is itself a server (`colorvision-server`, `truepath`, `plotvision`):

```
Node/TS app  ──► gRPC  ──► service wrapper  ──► engine
```

Pick the in-process bridge for latency-sensitive geometry/RIP/paths; pick gRPC when the engine is a shared, independently deployed capability (vision, color, optimization services).

## Performance Principles

1. **Zero-copy where possible** — pass buffer handles across the N-API boundary; copy only at ownership boundaries.
2. **Lazy work** — probe/decode on demand (`titan-imagedecode` header probe <5ms; tile decode on viewport request), never full-file decode upfront.
3. **Deterministic math** — engines are pure functions over inputs; keep them free of shared mutable global state.
4. **GPU seam** — `titankernel`'s `ComputeKernelDispatcher` centralizes CPU/GPU selection; new compute kernels are added behind the dispatcher, not by spreading GPU calls through consumers.
5. **Test gates** — every engine keeps `cargo test` green in the workspace; benches live in `benches/` where a perf-sensitive algorithm ships.

## Open Items

- `titankernel` wgpu compute pipeline (network-gated `gpu = ["dep:wgpu"]` feature, `ICC_LUT_SHADER_WGSL` ready).
- Additional bridge exports for engines not yet N-API-bound on the JS side.
- Shipping model artifacts for `ai-engine`.

See [`docs/TODOS.md`](../TODOS.md) for the ledger.