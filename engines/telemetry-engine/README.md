# Telemetry Engine

> High-throughput machine metrics aggregator **plus the predictive analytics core for Digital Twin** — uptime, error codes, hardware wear, consumables, component health, RUL and printhead life.

## Overview

`engines/telemetry-engine` is a Rust crate providing:

1. **Aggregation** — the event model and thread-safe in-memory aggregator feeding higher-level analytics (Synctrace / Production Intel).
2. **Predictive analytics** (v0.2.0) — Weibull lifetime modelling, a composite health index over live sensor telemetry, per-fleet printhead degradation curves, and remaining-useful-life (RUL) forecasting.

## Algorithmic Scope

- **Event model** — `TelemetryEvent { machine_id, timestamp, event_type, payload }`.
- **Event taxonomy** — `EventType::{JobStatus, Error, WearMetric, Consumable}` (job lifecycle, firmware errors/warnings, cut distance/carriage cycles, ink/media usage).
- **Aggregation** — `TelemetryAggregator` ingests events into a per-machine ring of history in an `Arc<Mutex<HashMap>>`.
- **Weibull lifetime model** — two-parameter `WeibullParams` (`cdf`, `survival`, `hazard`, `mtbf`, `life_at_reliability`, `median_life`) backed by a Lanczos gamma; `fit_weibull_mle` recovers `(beta, eta)` via Newton–Raphson. Chosen over `burn`/`ort` to keep the engine dependency-light and fully deterministic.
- **Health index** — `score_sample` maps live sensor channels (temperature, voltage, vibration, duty cycle) to 0–100 sub-scores against nominal bands, weighted into a composite `HealthScore { overall, temperature, voltage, vibration, duty_cycle, status: Good|Warning|Critical }`; `score_series` aggregates over a telemetry window.
- **Printhead degradation** — `PrintheadModel` constants per head family (`ECO_SOLVENT`, `LATEX`, `UV`), each with base `(beta, eta_hours)` derated by temperature above reference and nozzle dropout ratio; `predict_printhead_life` returns residual health, remaining hours, service-due window (90 % reliability) and 30-day failure probability.
- **RUL forecasting** — `predict_rul` fits a least-squares slope over health history, projects to the failure floor (`HEALTH_FAILURE_FLOOR = 20`), reports trend, confidence (sample-count + fit-quality weighted) and a Weibull-anchored 30-day failure probability.
- **Piezo pulse-fatigue index** — cumulative fatigue `H = H₀·exp(−[α(N/N_max)² + β·ΣΔT + γ·P])` over total piezo pulses, accumulated thermal deltas and drive voltage (`PiezoFatigueModel` constants per family: `ECO_SOLVENT_PIEZO`, `LATEX_PIEZO`, `UV_PIEZO`); `piezo_pulse_fatigue_index` returns residual `health_index`, `fatigue_exponent` and `pulse_ratio`. EOL exhaustion at `N = N_max` drives health below the 40 % service threshold.
- **Thermal-shock accumulator** — `run_thermal_shock_accumulator` tracks warmup `dT/dt` over a temperature series (`ThermalShockSample { temperature_c, elapsed_seconds_since_previous }`); only rates above the benign profile (`DEFAULT_THERMAL_SHOCK`, 2 °C/min) accumulate stress, surfaced as `ThermalShockState { accumulator, max_rate_c_per_min, stress_index }` with the stress index clamped to 0–100.
- **Dynamic drive-voltage offset** — `drive_voltage_offset` computes the ΔV_drive (= nominal·(1/elasticity − 1) plus velocity-deficit correction) needed to hold target drop velocity as piezo elasticity degrades; elasticity is clamped to `[0.15, 1.0]` and the boost is capped at `max_offset_v` (12 V).

## Public API Surface

- `TelemetryEvent`, `EventType` (serde serializable).
- `TelemetryAggregator::new()` / `ingest(event)` / query helpers for a machine's event history.
- `weibull::{WeibullParams, fit_weibull_mle, gamma}`.
- `health::{SensorSample, NominalBands, HealthScore, HealthStatus, score_sample, score_sample_with_bands, score_series}`.
- `degradation::{PrintheadModel, PrintheadLifeForecast, predict_printhead_life, ECO_SOLVENT, LATEX, UV, PiezoFatigueModel, PiezoFatigueIndex, piezo_pulse_fatigue_index, ECO_SOLVENT_PIEZO, LATEX_PIEZO, UV_PIEZO, ThermalShockParams, DEFAULT_THERMAL_SHOCK, ThermalShockSample, ThermalShockState, run_thermal_shock_accumulator, DriveVoltageParams, DEFAULT_DRIVE_VOLTAGE, DriveVoltageCompensation, drive_voltage_offset}`.
- `rul::{HealthPoint, RulForecast, RulTrend, predict_rul, HEALTH_FAILURE_FLOOR}`.

Exposed to Node via `titan-engine-bridge` (`estimateHealthIndex`, `fitWeibullCurve`, `predictRemainingLife`, `predictPrintheadLife`, `piezoPulseFatigueIndex`, `thermalShockAccumulator`, `driveVoltageOffset`).

## Memory & Threading Safety

- Shared state is contained in the aggregator behind `Arc<Mutex<_>>`; events are immutable value types, `Send + Sync`.
- Forecasting functions are pure and deterministic — identical inputs always yield identical forecasts.

## Benchmarks & Testing

```bash
cargo test -p telemetry-engine
cargo clippy -p telemetry-engine -- -D warnings
cargo fmt -p telemetry-engine -- --check
```

## Status

- Implemented: aggregation core, Weibull MLE + gamma, health index, printhead degradation curves, RUL forecasting, piezo pulse-fatigue index, thermal-shock accumulator, drive-voltage offset (35 unit tests).
- Planned: forecast persistence policy + retention, stream/event ingestion into the forecasting pipeline.