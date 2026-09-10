# Motion HAL

> Rust geometry + driver encoding model for cutter/plotter motion.

## Overview

`engines/motion-hal` is a Rust crate defining the machine-motion data model used by cutter drivers: typed path sequences, machine-boundary checking, and a `MachineDriver` contract that translates motion into driver byte encoding.

## Algorithmic Scope

- **Motion model** — `Point2D`; `PathSegment::{MoveTo, LineTo, ArcTo}` (arc by center + endpoint + winding); `PathSequence` (tool, velocity, pressure, segments).
- **Bounds validation** — `MotionError::OutOfBounds` rejects coordinates outside machine limits.
- **Driver encoding** — pluggable `MachineDriver` trait produces driver-native bytes; modules for GCode, HPGL, and driver discovery shipping alongside.

## Public API Surface

- `Point2D { x, y }`, `PathSequence`, `PathSegment` (serde serializable).
- `trait MachineDriver { fn name(&self) -> &'static str; fn translate_sequence(&self, &PathSequence) -> Result<Vec<u8>, MotionError>; }`
- Modules: `gcode`, `hpgl`, `discovery`.

## Memory & Threading Safety

- Structs are plain data (`Clone`, `Serialize`, `Deserialize`). Drivers are `Send + Sync` by requirement.

## Benchmarks & Testing

```bash
cargo test -p motion-hal
cargo clippy -p motion-hal -- -D warnings
```

## Status

Implemented core geometry/hardware-abstraction layer. Used by cutter motion paths from PlotSync spooling and future `HAL` device syncs.