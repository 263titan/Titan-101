# TitanDaemon™

> System background service — device monitoring, scheduling, and maintenance automation.

## Overview

TitanDaemon is the always-on guardian that monitors connected devices, starts Titan apps on login, manages software updates via `titan-updater`, and enforces scheduled maintenance (nightly backups, log rotation, calibration reminders). It runs as a normal Node.js process (a native Windows service / systemd unit is a planned OS-integration goal).

## Key Features

- **Device Monitoring:** Continuously polls DeviceSync for printer/cutter status changes
- **App Lifecycle:** Starts Titan apps on system boot; restarts crashed apps
- **Scheduled Tasks:** Nightly backup triggers, calibration reminders, log archival
- **Update Orchestration:** Coordinates with `titan-updater` for background patch downloads
- **Health Reporting:** Reports workstation health metrics to SyncTrace
- **IPC Server:** Local named-pipe / Unix socket IPC for Launcher and other apps
- **Print Spooler:** Priority job queues, chunk streaming to hardware, crash recovery
- **Hot Folder Watchdog:** `fs.watch`-based monitoring with debounced actions (preflight, rip-and-print, cut-optimize, copy, move, webhook)
- **Health Monitor:** CPU/memory/disk system health, service status tracking, alert history, auto-escalation
- **Kernel Bridge:** TypeScript interface to `titankernel` Rust engine — GPU acceleration, zero-copy memory, real-time I/O scheduling, hardware communication
- **Framework Service:** In-process document model (undo/redo, layers, serialization), plugin manager (lifecycle, permissions), script engine (sandboxed VM execution)
- **Device Health Pipeline:** consumes `devicesync` live sensor telemetry (`StreamConnectedDevices`), evaluates the `telemetry-engine` N-API physics models (piezo pulse-fatigue `H(t)`, thermal-shock accumulator, dynamic drive-voltage offset, RUL via `predictRemainingLife`), and persists observations + RUL forecasts to a SQLite `HealthStore` (`~/.titan/titandaemon/health.db`).

## Architecture

TitanDaemon orchestrates 12 subsystems in a 10-step startup:

```
1. IPC Server (named pipe / Unix socket)
2. Process Watchdog (auto-restart core services)
3. Scheduler (cron-style tasks)
4. Print Spooler (priority queues + crash recovery)
5. Hot Folder Watchdog (fs.watch + debounced actions)
6. Health Monitor (CPU/memory/disk + service health)
7. Kernel Bridge (GPU/memory/I/O/hardware → titankernel)
8. Framework Service (documents/plugins/scripts)
9. Telemetry Bridge (gRPC event streaming) + Device Health Pipeline (sensor → physics → SQLite)
10. Extended IPC Handlers (expose all subsystems)
```

## Public API & Persistence

- `DeviceHealthPipeline` — stream ingest, `health-event` / `rul-forecast` event channels, `getLatest()` / `getObservationHistory(deviceId)` / `getForecast(deviceId)` accessors. Events are forwarded to the gRPC TelemetryBridge as `device:health-event` and `device:rul-forecast`, so dashboard clients can subscribe.
- `DaemonLifecycleClient` subscription channels — `subscribeDeviceHealth()` / `subscribeDeviceRulForecasts()` filter the `/StreamEvents` stream for the two device telemetry event types.
- `HealthStore` (SQLite, WAL) — `health_observations(device_id, component, health_index, piezo_fatigue, thermal_shock, drive_voltage_offset, sampled_at)` and `rul_forecasts(device_id, component, rul_hours, confidence, calculated_at)`.

## Docker

```bash
# Production build
docker build -f services/titandaemon/Dockerfile -t titan-daemon .

# Development with all services
docker compose -f services/titandaemon/docker-compose.yml up
```

### Core Languages & Runtime

<a href="https://nodejs.org">![Node.js](https://img.shields.io/badge/Node.js-5FA04E?style=for-the-badge&logo=node.js&logoColor=white)</a> <a href="https://pnpm.io">![pnpm](https://img.shields.io/badge/pnpm-F69220?style=for-the-badge&logo=pnpm&logoColor=white)</a> <a href="https://www.typescriptlang.org">![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)</a>

### Protocols

<a href="https://gRPC.io">![gRPC](https://img.shields.io/badge/gRPC-244C5A?style=for-the-badge&logo=grpc&logoColor=white)</a>

### Tools

<a href="https://nx.dev">![Nx](https://img.shields.io/badge/Nx-ACB6C2?style=for-the-badge&logo=nx&logoColor=white)</a>

## Development

```bash
# Run as a normal process (not installed as service) for development
pnpm nx serve titandaemon --configuration=dev

pnpm nx test titandaemon
pnpm nx build titandaemon
```

## Installing as a System Service

Planned — the repo does **not** currently ship `node-windows`/`node-linux` service-registration targets. Run via a process manager (`pm2`, Docker, Windows Task Scheduler / NSSM) until a native target is added. See [`docs/TODOS.md`](../../docs/TODOS.md).
