# Titan System Architecture Overview

## Vision

Titan Production Suite is a **modular, cloud-friendly, all-in-one platform** for professional print-and-cut production. It competes with — and surpasses — ONYX Thrive and SAi Flexi by unifying design, RIP, color management, device control, cloud collaboration, and enterprise workflow automation in a single coherent system.

## Architecture Principles

1. **Monorepo First** — One repository, shared libraries, atomic changes across all apps.
2. **Modular Services** — Each capability is an independently deployable service with a defined gRPC API.
3. **Engine Isolation** — High-performance computation in Rust/C++ engines, connected to services via N-API or FFI.
4. **Authority-Gated Processing** — All data passes through a validation authority before processing.
5. **Cloud-Optional** — Full offline operation on local workstations; cloud extends — never requires — capabilities.
6. **Device Agnostic** — DeviceSync abstracts all hardware; apps never talk to devices directly.

## System Layers

```
┌─────────────────────────────────────────────────────────────────┐
│                     USER INTERFACES                             │
│  PlotSync  │  PrintSync  │  ProductionMgr  │  MobileSync       │
│  FontSync  │  Launcher   │  Installer      │  Web Portal       │
└──────────────────────────┬──────────────────────────────────────┘
                           │ Electron IPC / REST / WebSocket
┌──────────────────────────▼──────────────────────────────────────┐
│                     SERVICES (gRPC)                             │
│  TitanFlow  │  TitanDaemon  │  DeviceSync  │  SyncTrace        │
│  TruePath   │  PlotVision   │  ColorVision │  FontSrv          │
│  Production Intelligence   │  Updater      │  CloudSync        │
└──────────────────────────┬──────────────────────────────────────┘
                           │ titan-engine-bridge (N-API bridge)
┌──────────────────────────▼──────────────────────────────────────┐
│                  FRAMEWORK (libs/framework)                     │
│  Graphics Engine  │  Document Model  │  Plugin API  │ Scripting │
└──────────────────────────┬──────────────────────────────────────┘
                           │
┌──────────────────────────▼──────────────────────────────────────┐
│                   TITAN DAEMON (orchestrator)                   │
│  IPC  │  Watchdog  │  Scheduler  │  Spooler  │  HotFolder      │
│  HealthMonitor  │  KernelBridge  │  FrameworkService            │
└──────────────────────────┬──────────────────────────────────────┘
                           │ N-API / FFI
┌──────────────────────────▼──────────────────────────────────────┐
│                    ENGINES (Rust / C++)                         │
│  TitanGeometry  │  TitanBoolean  │  TitanOffset                │
│  TitanRIPpen    │  TitanColor    │  TruePath Engine             │
│  PlotVision Engine                                              │
├─────────────────────────────────────────────────────────────────┤
│  TitanKernel — GPU Acceleration  │  Zero-Copy Memory            │
│  Real-Time I/O Scheduler         │  Hardware Communication      │
└──────────────────────────┬──────────────────────────────────────┘
                           │
┌──────────────────────────▼──────────────────────────────────────┐
│                   AUTHORITIES                                   │
│  Import  │  Appearance  │  Geometry  │  Font  │  Cert  │ Driver │
└─────────────────────────────────────────────────────────────────┘
```

## Key Data Flows

### Print Job Flow
```
User drops PDF → Import Authority validates
→ PrintSync previews → TitanColor applies ICC profile
→ TitanRIPpen rasterizes → TitanFlow routes
→ DeviceSync streams to printer
→ SyncTrace records telemetry → Production Manager updates status
```

### Contour Cut Flow
```
User imports artwork → Geometry Authority validates
→ PlotSync renders (TitanGeometry) → TruePath optimizes cut paths
→ PlotVision aligns to registration marks
→ DeviceSync streams HPGL to cutter
```

## Communication Protocols

| Boundary | Protocol |
|---|---|
| App ↔ Service (local) | gRPC over Unix socket / named pipe |
| App ↔ Cloud | REST + WebSocket over TLS |
| Service ↔ Engine | N-API (in-process, Node.js) or C FFI |
| Device ↔ DeviceSync | USB (libusb), Ethernet (TCP), Wi-Fi |
| External integrations | REST / GraphQL / Webhooks over HTTPS |
