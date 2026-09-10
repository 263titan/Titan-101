# Titan Engine Bridge

> N-API bindings for Titan Rust engines — the Node.js ↔ Rust FFI bridge.

## Overview

`engines/titan-engine-bridge` is the C/C++ Node N-API addon (`index.node`) exposing Titan's Rust engine capabilities to JavaScript/TypeScript callers in-process (no gRPC hop). Built with `napi-rs`/nrx (`build.rs` codegen) and consuming the engine crates.

## Algorithmic Scope

- **Exposed today:**
  - Screening (RIP `titan-rip`): `screenBufferInPlace`, `screenBufferTitanAuto`, `autoScreenDecision`.
  - Boolean path ops (`titanboolean`), plus the geometry/offset surface used by PlotSync path handlers (11 path handlers wired via the bridge).
- Additional engine bindings are added per consumer needs.

## Public API Surface

- N-API exports consumed by Node/TypeScript (e.g. PlotSync `engines/bridge*`) — the exact export list follows the N-API module; keep in sync with the wrapper TS types.
- Binary artifact: `index.node` at the crate root after build.

## Memory & Threading Safety

- Rust side is `#[no_mangle]`-route to safe N-API; buffers passed by handle and copied where ownership demands zero-copy are marked explicitly.
- N-API calls are synchronized on the JS thread; do not hold Rust locks across the boundary.
- Maintains **clippy-clean (0 warnings)** and workspace `cargo test --workspace` green.

## Benchmarks & Testing

```bash
cargo build -p titan-engine-bridge          # produces index.node
cargo clippy -p titan-engine-bridge --all-targets -- -D warnings
cargo test -p titan-engine-bridge
pnpm run build:engines                       # nx run titan-engine-bridge:build
```

## Status

Implemented and wired (screening + path handlers real engine execution). Unbound engines (e.g. titankernel GPU kernels) are future bridge work — see [`docs/TODOS.md`](../../docs/TODOS.md).