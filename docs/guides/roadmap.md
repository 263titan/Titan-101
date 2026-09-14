# Titan Production Suite — Development Roadmap

## Phase 1 — Foundation ✅
**Goal:** Establish the monorepo, shared libraries, CI/CD, and the Launcher shell.

### Milestones
- [x] Nx monorepo scaffold with pnpm workspaces
- [x] `libs/ui` — Titan Design System v0.1 (tokens + 20 core components)
- [x] `libs/common` — logging, types, utilities
- [x] `libs/networking` — gRPC client scaffold + auth helpers
- [x] `libs/database` — Drizzle ORM setup + SQLite schema (users, jobs, devices)
- [x] `apps/titan-launcher` — Login UI + SSO (OAuth2 PKCE) + app grid shell
- [x] `services/titandaemon` — Service skeleton + device poll loop
- [x] `services/synctrace` — Local log sink
- [x] `services/@titan/cert-srv` — Dev certificate issuance
- [x] GitHub Actions CI — affected build + test pipeline
- [x] Architecture Decision Records: ADR-001, ADR-002, ADR-003

**Estimated Duration:** 8 weeks
**Completed:** 2025-07-14

---

## Phase 2 — Core Applications ✅
**Goal:** Functional PlotSync and PrintSync with basic device support.

### Milestones
- [x] `engines/titangeometry` — Core vector math (Rust, 100% tested)
- [x] `engines/titanboolean` — Boolean path operations
- [x] `engines/titanoffset` — Path offsetting
- [x] `apps/titan-plotsync` — Canvas, drawing tools, layers, basic cut output
- [x] `engines/titanrippen` — Basic PDF → raster pipeline (C++)
- [x] `apps/titan-printsync` — Job queue, hot folder, basic RIP + print
- [x] `services/devicesync` — USB + Ethernet device support (Roland, Mimaki initial)
- [x] `services/titanflow` — Simple queue + routing rules
- [x] `authorities/import-authority` — PDF security scan
- [x] `authorities/geometry-authority` — Path integrity checks

**Estimated Duration:** 12 weeks
**Completed:** 2025-07-14

---

## Phase 3 — Cloud & Mobile ✅
**Goal:** Full cloud sync and mobile job monitoring.

### Milestones
- [x] `apps/titan-cloudsync` — Bi-directional cloud sync (jobs, presets, licenses)
- [x] `apps/titan-mobilesync-ios` — Job queue, push notifications, device status
- [x] `apps/titan-mobilesync-android` — Feature parity with iOS
- [x] `apps/titan-fontsync` — Font browser, cloud sync, missing font repair
- [x] `services/fontsrv` — Font scanning, activation, network server
- [x] `authorities/font-authority` — License validation
- [x] Web portal for Production Manager (read-only supervisor view)
- [x] Shopify + WooCommerce webhook integration

**Estimated Duration:** 10 weeks
**Completed:** 2025-07-14

---

## Phase 4 — Advanced Engines ✅
**Goal:** TruePath, PlotVision, and full color management.

### Milestones
- [x] `engines/truepath-engine` — Full cut path optimisation suite (Rust, 81 tests)
- [x] `services/truepath` — gRPC service wrapper (228 lines, HPGL/2 & GPGL export)
- [x] `engines/plotvision-engine` — Mark detection + contour tracing (Rust, 33 tests)
- [x] `services/plotvision` — Camera service (423 lines, DLT homography, Moore tracing)
- [x] `engines/titancolor` — ICC transforms, Delta-E, gamut mapping (Rust, 81 tests)
- [x] `services/colorvision` — G7 calibration workflow + ColorCheck (483 lines)
- [x] `authorities/appearance-authority` — ICC profile validation (345 lines)
- [x] `authorities/driver-authority` — Driver signing + vendor trust (263 lines)
- [x] `engines/titanrippen` — PDF parser, rasterizer, halftone, compositing (C++17, 17 tests)
- [x] ICC/DeviceLink profile management in PrintSync
- [x] Spot color + white/varnish channel support
- [x] G7/Fogra compliance certification workflow

**Estimated Duration:** 14 weeks
**Completed:** 2025-07-14

---

## Phase 5 — Enterprise & AI
**Goal:** Full Production Manager and AI-driven optimization.

### Milestones
- [x] `apps/titan-production-manager` — Job lifecycle, inventory, scheduling (1372 lines, Express + WebSocket)
- [x] `services/production-intel` — Analytics dashboard, throughput reports (1049 lines, gRPC + ERP API)
- [x] ML model: Predictive maintenance (Weibull degradation, exponential smoothing, confidence intervals)
- [x] ML model: Nesting efficiency scoring (2D BLF bin-packing, convex hull, rotation optimization)
- [x] AI layout optimization hints in PlotSync (alignment, distribution, spacing, rotation, overlap detection)
- [x] ERP integration API (1169 lines, 3 mock connectors: SAP, Oracle, QuickBooks)
- [x] `apps/titan-installer` — Custom installer wizard (Electron, 8-step wizard, silent mode, device discovery)
- [x] `apps/titan-updater` + `services/updater` — Full auto-update system (delta patches, staged rollouts, rollback)
- [x] `engines/titankernel` — GPU acceleration, zero-copy memory, real-time I/O, hardware communication (Rust, 42 tests incl. 3-D ICC LUT compute kernel: CPU fallback + WGSL stub)
- [ ] `engines/titankernel` — wgpu compute pipeline (network-gated: `wgpu`/`naga` not in the offline cargo registry; the `ComputeKernelDispatcher` seam and `ICC_LUT_SHADER_WGSL` are ready, behind the future `gpu = ["dep:wgpu"]` feature)
- [x] `libs/framework` — Shared graphics engine, document model, plugin API, script engine
- [x] `services/titandaemon` — Kernel bridge + Framework service integrated (9-step startup, 11 subsystems)
- [x] TitanDaemon Docker containerization (production + dev Dockerfiles, docker-compose)
- [x] `apps/titan-launcher` — Electron build pipeline fixed (electron-vite workspace bundling, 416 modules, window launches)
- [x] `libs/common` + `libs/networking` — CJS build output for Electron main process compatibility

**Estimated Duration:** 12 weeks

---

## Phase 6 — Certification & Expansion
**Goal:** Titan Certified™ program, expanded device support, market launch.

### Milestones
- [x] Titan Print Certified™ program — G7 / Fogra compliance criteria (libs/certification/src/print-cert.ts)
- [x] Titan Cut Certified™ program — cutting precision test suite (libs/certification/src/cut-cert.ts)
- [x] Titan Device Certified™ — hardware partner certification process (libs/certification/src/device-cert.ts)
- [x] C++ SDK public release + developer documentation (sdk/cpp/include/titan_device_sdk.h)
- [x] JS SDK npm publish + API documentation (sdk/js/src/index.ts)
- [x] Certified device driver registry (DeviceSync) (services/devicesync/src/driver-registry.ts, 10 drivers)
- [x] Security audit + penetration test — path traversal, auth bypass, sandbox, QR token fixed
- [x] Production hardening — Error boundaries (13 apps), graceful shutdown (all services + apps), health check endpoints (9 gRPC services), uncaught exception handlers (all services + server apps)
- [x] Developer onboarding — setup script (scripts/setup-dev.ps1), .env.example, SDK usage docs (C++ & JS)
- [ ] Public launch

**Estimated Duration:** 8 weeks

---

## Phase 7 — Digital Twin & Predictive Maintenance (v0.2.0) 🚧
**Goal:** Device health forecasting, printhead degradation modeling, real-time telemetry dashboard, consumable lifecycle, proactive maintenance.

### Milestones
- [x] `engines/telemetry-engine` — Physics degradation models: piezo pulse-fatigue index, thermal-shock accumulator, drive-voltage offset, RUL prediction (N-API exports + TS wrappers) (`234fd10`)
- [x] `services/production-intel` — `ForecastHealth` RUL layer (3 head families: eco-solvent / latex / uv; dynamic 90/10 % confidence band) + `health_forecasts` SQLite persistence (`b9fa14e`)
- [x] `services/titandaemon` — `DeviceHealthPipeline` consuming the device sync stream + `HealthStore` SQLite persistence (`health_observations` + `rul_forecasts`, WAL) (`9a862f7`)
- [x] `libs/networking` — Telemetry bridge streams `device:health-event` / `device:rul-forecast`; `DaemonLifecycleClient.subscribeDeviceHealth` / `subscribeDeviceRulForecasts` + main-process IPC channels (`948b7f7`)
- [x] `apps/titan-printsync` — Live `DeviceHealthPanel` dashboard (composite H(t) gauge, piezo fatigue, thermal shock, drive delta-V, RUL + confidence band + 30-day risk) in the RIP workspace Health tab (`1942d4c`)
- [ ] `engines/plotvision-engine` — Nozzle detection / missing-jet wiring into printhead degradation curves (pipeline consumes driver-reported nozzle diagnostics as an override)
- [x] Dashboard alert feed with severity levels + 24h / 7d / 30d historical trend charts — rule-based `device_alerts` feed with ack flow, windowed `GetDeviceHealthHistory` RPC, `DeviceTrendChart` + alerts feed in `DeviceHealthPanel` + `daemon:get-device-alerts` / `daemon:device-alert` channels
- [x] Consumable lifecycle management (#9) — installation/refill tracking, depletion prediction (least-squares regression), ok/low/empty/replaced status, `ConsumablePanel` + `daemon:get-consumables` / `daemon:consumable-state`
- [x] Proactive maintenance scheduling (#11) — maintenance scheduler + due/overdue windows + history tracking, `MaintenancePanel` mark-done rescheduling + `daemon:get-maintenance` / `daemon:record-maintenance-complete` / `daemon:maintenance-recommendation`

**Estimated Duration:** 4 months
**Started:** 2026-09-13

---

## Build Status Summary

| Layer | Components | Status |
|---|---|---|
| **Engines** | titangeometry, titanboolean, titanoffset, titancolor, truepath-engine, plotvision-engine, titanrippen, titankernel, titan-rip | titan-rip screening (CLASSIC / ADVANCED / TITAN AUTO-SCREEN™, 122 tests); `cargo test --workspace` green |
| **N-API Bridge** | titan-engine-bridge (encodes screening + engine bindings) | Builds clippy-clean (0 warnings); `screenBufferInPlace` / `screenBufferTitanAuto` / `autoScreenDecision` wired to real engine execution |
| **Services** | titandaemon, truepath, plotvision, colorvision, fontsrv, production-intel (ML predictive + nesting engine), updater, synctrace, devicesync (driver registry), titanflow, @titan/cert-srv | 11 services |
| **Daemon Subsystems** | IPC, Watchdog, Scheduler, Spooler, HotFolder, HealthMonitor, KernelBridge, FrameworkService | 9 subsystems |
| **Apps** | titan-launcher, titan-plotsync (AI layout hints, 17+ tool families, 90+ tools), titan-printsync (ICC pipeline, spot channels, compliance certs), titan-cloudsync, titan-fontsync, titan-production-manager, titan-installer, titan-updater, mobile apps | 21 apps (10 substantial) |
| **Libraries** | libs/common, libs/ui, libs/database, libs/networking, libs/framework, libs/certification | 6 libs |
| **SDKs** | C++ Device SDK (titan_device_sdk.h), JS/TS SDK (@titan/sdk) | 2 SDKs |
| **Authorities** | import, geometry, appearance, font, cert, driver | 6 authorities |
| **Security** | Path traversal hardened (4 apps), DEV_MODE explicit opt-in, sandbox: true (all apps), crypto QR tokens, profile path validation, hotfolder path validation | 9 fixes applied |
| **Infrastructure** | Docker (production + dev), docker-compose | Complete |
| **Production Hardening** | Error boundaries (13 apps), graceful shutdown (11 services + 3 server apps), health checks (9 gRPC services), uncaughtException/unhandledRejection handlers (all services) | Complete |
| **Developer Experience** | setup-dev.ps1, .env.example, C++ SDK docs, JS SDK docs | Complete |
| **Test Expansion** | 168 new TS tests across 7 services | 340 Rust + 231 TS tests total |
| **Plotsync Decomposition** | Monolith (2,684 lines) decomposed to 17 modules | Complete |
| **N-API Bridge Wiring** | 11 path handlers wired to N-API bridge + PrintSync screening wired to titan-rip (synthetic-gradient + inline-dither placeholders removed) | Complete |
| **Digital Twin (v0.2.0)** | telemetry-engine physics models, production-intel ForecastHealth, titandaemon DeviceHealthPipeline + HealthStore, networking device-health subscriptions, printsync DeviceHealthPanel | Delivered 2026-09-13; alerts + trend charts (#12), consumables (#9), maintenance scheduling (#11), nozzle dropout detection (#10) landed 2026-09-14; plotvision nozzle-detection engine wiring remains |
| **Structured Logger Migration** | 8 files migrated to structured logger | Complete |
