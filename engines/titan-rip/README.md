# Titan RIP

> Adaptive halftoning and RIP raster pipeline engine.

### Languages & Build

<a href="https://www.rust-lang.org">![Rust](https://img.shields.io/badge/Rust-000000?style=for-the-badge&logo=rust&logoColor=white)</a>

### Tools

<a href="https://nx.dev">![Nx](https://img.shields.io/badge/Nx-ACB6C2?style=for-the-badge&logo=nx&logoColor=white)</a>

## Overview

`engines/titan-rip` is the rasterization "brain" of the Titan Production Suite. It converts continuous-tone CMYK data into binary dot masks while actively routing around hardware defects (dead/deflected nozzles), sitting between the color-management module and the final spooler.

## Algorithmic Scope

```text
Contone CMYK → Linearization LUT → Adaptive Halftoner → Pass Mask → Spooler
                                       ↑                     ↑
                          Spectrophotometer         Printhead Health Map
```

- **Halftoning** — adaptive screening: `CLASSIC`, `ADVANCED`, and `TITAN AUTO-SCREEN™` modes.
- **Nozzle routing** — `router`/`interlacer` mask passes around dead/deflected nozzles from a printhead health map.
- **Pipeline** — `pipeline` orchestration with `profile` (linearization), `simulator`, and `drivers` + `spooler` output.

## Public API Surface

- Modules: `drivers`, `halftone`, `interlacer`, `pipeline`, `profile`, `router`, `screening`, `simulator`, `spooler`.
- `version()` — crate version (VERSION 0.1.0).
- N-API surface exposed through `titan-engine-bridge` (`screenBufferInPlace`, `screenBufferTitanAuto`, `autoScreenDecision`).

## Memory & Threading Safety

- Pure data transforms; screens and health maps are immutable reference data during a render.
- Buffer mutation happens in-place on caller-owned buffers (see bridge API).

## Benchmarks & Testing

```bash
cargo test -p titan-rip          # 122 tests — screening modes + pipeline
cargo bench -p titan-rip         # benches/
cargo clippy -p titan-rip --all-targets -- -D warnings
```

## Status

Implemented and wired into PrintSync processing plus N-API bridge (122 tests green; synthetic-gradient placeholders removed).