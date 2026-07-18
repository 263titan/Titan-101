# Services Topology

## Service Registry

All Titan services communicate via gRPC over local Unix sockets (workstation) or mTLS-secured TCP (cloud).

| Service | Port | Protocol | Consumers |
|---|---|---|---|
| `titanflow` | 50051 | gRPC | PlotSync, PrintSync, Production Manager |
| `devicesync` | 50052 | gRPC | PlotSync, PrintSync, TitanFlow |
| `truepath` | 50053 | gRPC | PlotSync |
| `plotvision` | 50054 | gRPC | PlotSync |
| `colorvision` | 50055 | gRPC | PrintSync, Production Manager |
| `fontsrv` | 50056 | gRPC | FontSync, Import Authority |
| `production-intel` | 50057 | gRPC | Production Manager |
| `import-authority` | 50060 | gRPC | PrintSync, PlotSync |
| `@titan/cert-srv` | 50061 | gRPC | Launcher, Updater, DeviceSync |
| `synctrace` | 50070 | gRPC + WS | All services (logging sink) |
| `titan-daemon` | 50070 | IPC + WS | All apps (orchestrator) |
| `titan-cloudsync` | 8080 | REST + WS | All apps (cloud features) |
| `updater` | 50080 | REST | `titan-updater` client |

## TitanDaemon Subsystems

TitanDaemon is the main orchestrator, managing 11 subsystems in a 9-step startup sequence:

| Subsystem | Role |
|---|---|
| IPC Server | Named-pipe / Unix socket service registry |
| Process Watchdog | Auto-restart core services with exponential backoff |
| Scheduler | Cron-style task scheduling (health checks, stale detection) |
| Print Spooler | Priority queues, chunk streaming, crash recovery |
| Hot Folder Watchdog | `fs.watch`-based monitoring, debounced actions (preflight/rip-print/cut-optimize) |
| Health Monitor | CPU/memory/disk health, service status tracking, alert history |
| Kernel Bridge | TypeScript interface to `titankernel` Rust engine (GPU, memory, I/O, hardware) |
| Framework Service | In-process document model, plugin manager, script engine |
| Extended IPC | Exposes spooler/hotfolder/kernel/framework over daemon IPC |

## Service Discovery

On a local workstation, services register themselves with TitanDaemon on startup. Apps query TitanDaemon for service endpoints. In cloud/enterprise deployments, a Consul or Kubernetes DNS-based service discovery is used.

## Failure Handling

Each gRPC client in `libs/networking` implements:
- **Retry with backoff** — 3 retries with exponential backoff for transient failures
- **Circuit breaker** — Stop retrying and surface an error after 5 consecutive failures
- **Deadline propagation** — Every RPC carries a deadline; services respect it
- **Health checks** — gRPC health protocol used by TitanDaemon for watchdog monitoring
