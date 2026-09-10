# Simulation Core

> L1 Digital Twin execution simulator — predicts machine behavior before jobs run.

## Overview

`engines/simulation-core` is a Rust crate implementing an L1 digital-twin simulator: it runs a kinematic simulation of the blade/head travel over a job, applies material physical properties, and produces a job "Confidence Score" used to sanity-check whether a job will succeed on a machine.

## Algorithmic Scope

- **Kinematics** — simulate head/blade state (`MachineState`: position, velocity, acceleration, active tool).
- **Material modeling** — `MaterialProperties` (friction, stretch factor, thickness) affecting travel behavior.
- **Job outcomes** — `SimulationReport` with estimated time, total travel distance, optional ink consumption, and the **Confidence Score** of job success.

## Public API Surface

- `MaterialProperties { friction, stretch_factor, thickness }` (with `Default` = standard vinyl).
- `MachineState { x, y, velocity, acceleration, active_tool }`.
- `SimulationReport { estimated_time_seconds, total_travel_distance_mm, ink_consumption_ml, ... }`.

## Memory & Threading Safety

- Deterministic pure computation over owned data; `serde` serializable; no shared mutable state.

## Benchmarks & Testing

```bash
cargo test -p simulation-core
cargo clippy -p simulation-core -- -D warnings
```

## Status

Implemented (L1 core). Higher-fidelity L2/L3 models are roadmap items.