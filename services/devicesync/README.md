# DeviceSync™

> Hardware abstraction layer — unified API for all printers and cutters.

## Overview

DeviceSync abstracts hundreds of printer and cutter models behind a single, consistent API. Whether the device is a Roland vinyl cutter connected via USB, a Mimaki wide-format printer on Ethernet, or an HP Latex on Wi-Fi — PlotSync, PrintSync, and TitanFlow all see the same interface. DeviceSync manages driver loading, protocol translation, job streaming, and real-time device telemetry.

## Key Features

- **Universal Device API:** Same gRPC interface for all supported devices
- **Driver Registry:** Plug-in driver architecture — add new devices without recompiling core
- **Protocol Support:** USB, Ethernet, Wi-Fi, HPGL/2, GPGL, ESC/P, JDF/JMF
- **Live Telemetry:** Ink levels, head temp, job progress, error codes streamed in real time
- **Job Streaming:** Efficient chunk-by-chunk job data streaming to devices
- **Driver Authority Integration:** All drivers cryptographically verified before loading
- **Supported Brands:** Roland, Mimaki, Graphtec, HP, Epson, Canon, Mutoh, Summa, and more

## Tech Stack

| Layer | Technology |
|---|---|
| Runtime | Rust (core device loop) + Node.js TypeScript (gRPC server) |
| IPC | gRPC server (port 50052) |
| USB | `libusb` (Rust bindings) |
| Driver Format | `.ttd` (Titan Trusted Driver) — signed WASM plugins |

## gRPC API

Key RPCs:
- `ListDevices` — Enumerate all connected devices
- `GetDeviceStatus` — Get current device state and telemetry
- `WatchDevice` — Server-streaming real-time telemetry
- `SendJob` — Stream a job to a device
- `CancelJob` — Cancel an in-progress job
- `LoadDriver` — Dynamically load a verified driver plugin

## Development

```bash
pnpm nx serve devicesync
pnpm nx test devicesync
pnpm nx build devicesync
```

## Adding a New Device Driver

See [`docs/guides/adding-device-driver.md`](../../docs/guides/adding-device-driver.md).
