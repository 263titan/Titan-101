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

## Architecture

TitanDaemon orchestrates 11 subsystems in a 9-step startup:

```
1. IPC Server (named pipe / Unix socket)
2. Process Watchdog (auto-restart core services)
3. Scheduler (cron-style tasks)
4. Print Spooler (priority queues + crash recovery)
5. Hot Folder Watchdog (fs.watch + debounced actions)
6. Health Monitor (CPU/memory/disk + service health)
7. Kernel Bridge (GPU/memory/I/O/hardware → titankernel)
8. Framework Service (documents/plugins/scripts)
9. Extended IPC Handlers (expose all subsystems)
```

## Docker

```bash
# Production build
docker build -f services/titandaemon/Dockerfile -t titan-daemon .

# Development with all services
docker compose -f services/titandaemon/docker-compose.yml up
```

## Tech Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js 22 + TypeScript |
| OS Integration | None (no `node-windows` / `node-linux`); run as a normal process or via `services/titandaemon/Dockerfile` |
| IPC | Named pipe (Windows) / Unix socket (Linux/macOS) |
| Scheduler | `node-cron` |
| Kernel | TypeScript `kernel-bridge` with N-API `titankernel` bridge when the native module is present (CPU fallback available) |
| Framework | In-process TypeScript document model, plugin API, script engine |

## Development

```bash
# Run as a normal process (not installed as service) for development
pnpm nx serve titandaemon --configuration=dev

pnpm nx test titandaemon
pnpm nx build titandaemon
```

## Installing as a System Service

Planned — the repo does **not** currently ship `node-windows`/`node-linux` service-registration targets. Run via a process manager (`pm2`, Docker, Windows Task Scheduler / NSSM) until a native target is added. See [`docs/TODOS.md`](../../docs/TODOS.md).
