# DeviceSync™

> Hardware abstraction layer — unified gRPC API for supported printers and cutters.

## Overview

DeviceSync is the type-safe TypeScript gRPC service (port **50052**) that abstracts supported printer/cutter models behind a consistent API. It maintains a device registry, resolves cutter/printer capability profiles via `@titan/motion-hal`, streams device telemetry, and accepts chunked job delivery for spooling.

## Service Responsibility

- **Device registry / driver resolution** — `driver-registry` (10 drivers) plus motion-hal CUTTER/PRINTER profiles (brand catalog, capability profiles, USB pinning).
- **Protocol translation** — HPGL/2, GPGL, RML1, DMPL command sets via `libs/motion-hal` spooler.
- **Telemetry** — real-time device status streaming.
- **Job streaming** — chunked job data delivery to devices.
- **Driver trust** — load/verify driver packages (`LoadDriver`) with `authorities/driver-authority` integrity checks.

## Transport Protocols & Interfaces

- **Protocol:** gRPC (grpc-js). **Port:** 50052.
- **Contract:** [`proto/devicesync.proto`](../../proto/devicesync.proto). RPCs:
  - `StreamConnectedDevices` (server stream), `GetDeviceStatus`, `WatchDevice` (server stream), `ListDevices`
  - `GetCutterProfile`, `SendJob`, `CancelJob`, `LoadDriver`, `StreamRasterTiles`
- **Sensor telemetry:** `DeviceStatusResponse.sensor_telemetry` carries live readings (temperature, voltage, vibration, duty cycle, motor load, carriage velocity). It is only present when the driver reports real sensors — never synthesized.

## Data Storage & State Management

- Device/status persistence via `better-sqlite3` (device table). Telemetry is streamed/transient.

## Environment Configuration

| Variable | Purpose | Default |
|---|---|---|
| Port | DeviceSync gRPC listener | 50052 (`@titan/common`) |

## Driver Model — Current vs Planned

- **Current:** drivers are TypeScript profiles + motion-hal command encoders; `LoadDriver` verifies a driver package manifest/signature via Driver Authority.
- **Planned:** `.ttd` signed **WASM** driver plugins loaded at runtime and a Rust core device loop with `libusb`. These are roadmap targets — do not assume the Rust/WASM runtime exists today. See [`docs/TODOS.md`](../../docs/TODOS.md).

## Health Check & Docker Deployments

- Graceful shutdown hooks and uncaughtException/unhandledRejection handlers; standalone or alongside titandaemon.

## Development

```bash
pnpm --filter @titan/devicesync start
pnpm --filter @titan/devicesync test
pnpm --filter @titan/devicesync build
```

## Dependency Boundaries

- Manifests: `@grpc/grpc-js`, `@titan/common`, `@titan/motion-hal`, `@titan/networking`, `better-sqlite3`.
- Consumers: PlotSync, PrintSync, TitanFlow, titandaemon.