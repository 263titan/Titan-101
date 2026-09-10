# ColorVision Server (Rust)

> High-performance Rust gRPC color vision microservice — the native implementation of the colorvision contract.

## Overview

`engines/colorvision-server` is a Rust crate implementing the `titan.colorvision.v1` color vision gRPC service. It is the native counterpart to the Node `services/colorvision` and shares the [`proto/colorvision.proto`](../../proto/colorvision.proto) contract.

## Algorithmic Scope

- G7-style calibration workflows and ColorCheck procedures.
- Spectral/colorimetric data tables and transforms (see `tables.rs`).

## Public API Surface

- gRPC service registered from build-time generated code (`build.rs` + `OUT_DIR` generated `titan.colorvision.v1` modules):
  - `main.rs` — server bootstrap + listener.
  - `rpc.rs` — RPC handler implementations.
  - `tables.rs` — reference color/spectral tables.

## Transport Protocols & Interfaces

- **Protocol:** gRPC (tonic), port `COLORVISION` 50055.
- **Contract:** `proto/colorvision.proto` (generated client via `pnpm run codegen:proto`).

## Memory & Threading Safety

- Tonic/async runtime; handlers are `Send`-safe. Color tables are immutable reference data.

## Benchmarks & Testing

```bash
cargo test -p colorvision-server
cargo clippy -p colorvision-server -- -D warnings
```

## Status

Implemented (native service). The Node `services/colorvision` may be re-pointed to this server for production — deployment ownership is a roadmap decision.