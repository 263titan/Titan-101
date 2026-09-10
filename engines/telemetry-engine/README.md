# Telemetry Engine

> High-throughput machine metrics aggregator — uptime, error codes, hardware wear, consumables.

## Overview

`engines/telemetry-engine` is a Rust crate providing the aggregation model for machine telemetry: events keyed by machine, typed event categories, and a thread-safe in-memory aggregator feeding higher-level analytics (Synctrace / Production Intel).

## Algorithmic Scope

- **Event model** — `TelemetryEvent { machine_id, timestamp, event_type, payload }`.
- **Event taxonomy** — `EventType::{JobStatus, Error, WearMetric, Consumable}` (job lifecycle, firmware errors/warnings, cut distance/carriage cycles, ink/media usage).
- **Aggregation** — `TelemetryAggregator` ingests events into a per-machine ring of history in an `Arc<Mutex<HashMap>>`.

## Public API Surface

- `TelemetryEvent`, `EventType` (serde serializable).
- `TelemetryAggregator::new()` / `ingest(event)` / query helpers for a machine's event history.

## Memory & Threading Safety

- Shared state is contained in the aggregator behind `Arc<Mutex<_>>`; events are immutable value types, `Send + Sync`.

## Benchmarks & Testing

```bash
cargo test -p telemetry-engine
cargo clippy -p telemetry-engine -- -D warnings
```

## Status

Implemented (aggregation core). Streams delivery (gRPC ingestion into Synctrace) and retention policy are integration-time decisions.