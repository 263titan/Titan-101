# Titan TODO Ledger

> **Source of truth for outstanding work.** Documentation is the source of truth for implemented features and TODOs — if a task is done it leaves this ledger, and nothing lands here without a tracked owner item.

Status history: ledger established **2026-09-10** — documentation health at **100%** (`pnpm run docs:health`, 63/63 components + index integrity OK).

Legend: `[x]` done · `[ ]` open · `[~]` in progress.

## Code Markers (TODO / FIXME in source)

| Location | Marker | Tracked as |
|---|---|---|
| `apps/titan-plotsync/src/renderer/engine/engine-bridge.ts:338` | TODO — integrate native operations with the preload API | Plotsync native-op bridge wiring (IPC/FFI) |
| `libs/mobilesync-shared/src/core/notifications.ts:5` | TODO — platform-specific notification implementations | Mobile push: notify service providers (APNs/FCM) |

## Roadmap Open Items (from `docs/guides/roadmap.md`)

- [ ] `engines/titankernel` — wgpu compute pipeline. Network-gated: `wgpu`/`naga` absent from the offline cargo registry. `ComputeKernelDispatcher` seam + `ICC_LUT_SHADER_WGSL` ready behind the future `gpu = ["dep:wgpu"]` feature.
- [ ] **Public launch** (Roadmap Phase 6).

## Component Backlog (per component READMEs)

| Component | Open item |
|---|---|
| `services/erp-bridge` | Scaffold only. Replace simulated ink telemetry with real ingestion from titandaemon's gRPC telemetry stream; add real ERP adapter; keep threshold→draft-order logic under test. |
| `services/macro-engine` | Prototype only. Persistence, playback surface, gRPC/HTTP transport, and wiring into TitanFlow pipeline steps. |
| `engines/ai-engine` | Inference substrate done; ship model artifacts and wire consumers (cut-path / intent / material classification). |
| `engines/nest-engine` | GPU-accelerated NFP computation (CPU path current). |
| `engines/titan-engine-bridge` | Expose additional engines not yet N-API-bound on the JS side. |
| `apps/titan-webportal` | Removed 2026-09-16 (audit cleanup) — no CI/release wiring; rebuild greenfield if a web facade is needed. |
| `engines/colorvision-server` | Resolve service ownership: native Rust gRPC server vs Node `services/colorvision`. |
| `apps/titan-mobilesync-ios` / `-android` | Removed 2026-09-16 (audit cleanup) — RN bootstraps were unbuildable stubs. |
| `apps/titan-plotsync` | Engine-bridge native ops via preload API (see code marker). |
| `libs/certification` | `jest --passWithNoTests`: add the automated certification test batteries. |

## Integration Backlog

- [ ] Provide real gRPC services for engine steps that currently fall back to in-process execution in `services/titanflow` (`import-authority/ScanFile`, `titanrippen/RipJob`, `plotvision/DetectMarks`) when deployment topology demands distributed workers.

## Infrastructure & Tooling Backlog

- [ ] Create GitHub secret `NX_CLOUD_ACCESS_TOKEN` (permission "read" or greater) to unblock CI/Nx cloud workflows.
- [ ] `docker-compose` port collision for titandaemon (50071 conflicts with another service) — renumber per `libs/common` port constants.
- [ ] `perf-gates` workflow still uses `|| true` — remove once benchmarks are stable.
- [ ] Consider retiring the vendored `tools/protoc` distribution in favor of the npm `ts-proto`/protobufjs codegen path (`pnpm run codegen:proto`).

## Documentation Accuracy Backlog

The 100% health gate covers **coverage** and link integrity. Accuracy is maintained per the rule below. The manual accuracy audit of pre-existing READMEs is **complete** for all known stale claims:

- [x] `apps/titan-cloudsync/README.md` — rewritten (REST + sync engine reality; removed Postgres/BullMQ/GraphQL).
- [x] `services/devicesync/README.md` — rewritten (TypeScript gRPC server; `.ttd` WASM driver plugins are planned, not current).
- [x] `services/production-intel` — rewritten (TypeScript models/ERP connectors; removed Python/PyTorch/ClickHouse).
- [x] `services/synctrace` — rewritten (SQLite + ws + zstd.ts; removed ClickHouse/OpenTelemetry).
- [x] `services/colorvision` / `services/fontsrv` / `services/plotvision` — rewritten (removed LCMS2/HarfBuzz/FreeType/OpenCV/UVC claims; gRPC service definitions are inline in `src`).
- [x] `services/updater` — rewritten (Express REST reality; S3/CDN/bsdiff/signing marked planned).
- [x] `libs/database` — rewritten (SQLite + Drizzle only; PostgreSQL removed).
- [x] `libs/networking` — rewritten (removed GraphQL; gRPC/REST/WS/JWT reality).
- [x] `engines/plotvision-engine` — corrected (no OpenCV dependency; pure Rust bool-ops/tracing reality).
- [x] `services/titandaemon` — corrected (removed `node-windows`/`node-linux` + install-service target; marked planned).
- [x] `apps/titan-launcher/README.md` — repaired (file was corrupt/merged with daemon content; rewritten as Electron app doc).
- [x] `apps/titan-updater`, `apps/titan-fontsync`, `apps/titan-plotsync`, `apps/titan-printsync`, `apps/titan-production-manager` — rewritten to code reality.
- [x] `apps/titan-mobilesync`, `apps/titan-mobilesync-android`, `apps/titan-mobilesync-ios`, `apps/titan-web`, `apps/titan-webportal` — deleted 2026-09-16 (audit cleanup: no CI/release wiring, unbuildable stubs/mock data).

Rule: a document that contradicts source code is a documentation bug — fix the document.

## Done Since Ledger Start

- [x] Documentation health checker `scripts/check-docs.mjs` + `pnpm run docs:health` (60 area components + sdk/tools/scripts/protoc = 63 documented).
- [x] Root `README.md` rewritten to spec (vision, directory map, full subsystem status matrix, governance, quality gates).
- [x] READMEs created for all previously undocumented components (7 apps, 3 services, 10 engines, 4 libs, sdk, tools).
- [x] `docs/architecture/engines.md` created; `docs/api/README.md` index fixed (cert-authority.proto, synctrace.proto, titanrippen-abi.md).
- [x] Stale READMEs corrected: `engines/titanboolean` (Clipper2 reality), `services/titanflow` (real RPCs/queue; removed BullMQ/Redis/PostgreSQL/WatchJobs/UpdateRule/QuickSets/hot-folder/event-bus/script-action claims).
- [x] ADR 001–003 confirmed spec-compliant (Status/Context/Decision/Rationale/Consequences all present).
- [x] TitanFlow hybrid step executor (gRPC truepath/devicesync + in-process fallbacks) — implemented, 23 tests, green.
- [x] titanboolean Clipper2 rewrite — implemented, ~21 tests, clippy clean.
- [x] Accuracy audit of all remaining pre-existing READMEs — stale tech claims scrubbed across services/devicesync, production-intel, synctrace, colorvision, fontsrv, plotvision, updater, titandaemon, libs/database, libs/networking, engines/plotvision-engine, apps/titan-launcher (corrupt file repaired). `pnpm run docs:health` = 100% (63/63).