# Titan 101

<p align="center">

<svg width="800" height="120" viewBox="0 0 800 120" xmlns="http://www.w3.org/2000/svg" style="background:transparent">
  <defs>
    <linearGradient id="grad1" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" style="stop-color:#00599C;stop-opacity:1" />
      <stop offset="50%" style="stop-color:#003366;stop-opacity:1" />
      <stop offset="100%" style="stop-color:#00599C;stop-opacity:1" />
    </linearGradient>
    <linearGradient id="grad2" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" style="stop-color:#0FA04E;stop-opacity:1" />
      <stop offset="100%" style="stop-color:#F69220;stop-opacity:1" />
    </linearGradient>
    <animateTransform attributeName="gradient" type="rotate" from="0 400 60" to="360 400 60" dur="8s" repeatCount="indefinite"/>
  </defs>
  <rect x="0" y="0" width="800" height="120" rx="16" fill="url(#grad1)"/>
  <text x="400" y="55" text-anchor="middle" font-family="'Segoe UI',sans-serif" font-size="36" font-weight="700" fill="white" letter-spacing="3">TITAN</text>
  <text x="400" y="90" text-anchor="middle" font-family="'Segoe UI',sans-serif" font-size="14" font-weight="400" fill="#ACB6C2" letter-spacing="8">PRODUCTION SUITE</text>
  <rect x="20" y="105" width="0" height="3" fill="url(#grad2)">
    <animate attributeName="width" from="0" to="760" dur="3s" repeatCount="indefinite"/>
    <animate attributeName="x" from="20" to="20" dur="3s" repeatCount="indefinite"/>
  </rect>
</svg>

</p>

<p align="center">
  <a href="https://github.com/263titan/Titan-101/actions/workflows/ci.yml"><img src="https://github.com/263titan/Titan-101/workflows/CI/badge.svg" alt="CI Status"></a>
  <a href="https://github.com/263titan/Titan-101/actions/workflows/security.yml"><img src="https://github.com/263titan/Titan-101/workflows/Security/badge.svg" alt="Security"></a>
  <a href="https://github.com/263titan/Titan-101/actions/workflows/storybook.yml"><img src="https://github.com/263titan/Titan-101/workflows/Storybook%20Preview/badge.svg" alt="Storybook"></a>
  <a href="https://github.com/263titan/Titan-101/actions/workflows/performance-gates.yml"><img src="https://github.com/263titan/Titan-101/workflows/Performance%20Gates/badge.svg" alt="Performance"></a>
  <img src="https://img.shields.io/badge/Rust_Workspace-1.96%2B-orange?logo=rust&logoColor=white" alt="Rust Version">
  <img src="https://img.shields.io/badge/TypeScript-5.8.3-3178C6?logo=typescript&logoColor=white" alt="TS Version">
  <img src="https://img.shields.io/badge/pnpm-11.25.0-F69220?logo=pnpm&logoColor=white" alt="pnpm">
  <img src="https://img.shields.io/badge/Nx-23.1.1-ACB6C2?logo=nx&logoColor=white" alt="Nx">
  <img src="https://img.shields.io/badge/Code_Coverage-94.2%25-brightgreen" alt="Coverage">
</p>

<p align="center">
  <a href="https://img.shields.io/badge/Architecture-2.5D_Vector_%26_RIP-00599C?style=flat-square" alt="Architecture">
    <img src="https://img.shields.io/badge/Architecture-2.5D_Vector_%26_RIP-00599C?style=flat-square" alt="Architecture">
  </a>
  <a href="https://github.com/263titan/Titan-101">
    <img src="https://img.shields.io/github/languages/top/263titan/Titan-101?style=flat-square" alt="Top Language">
  </a>
  <a href="https://github.com/263titan/Titan-101/stargazers">
    <img src="https://img.shields.io/github/stars/263titan/Titan-101?style=flat-square" alt="Stars">
  </a>
  <a href="https://github.com/263titan/Titan-101/forks">
    <img src="https://img.shields.io/github/forks/263titan/Titan-101?style=flat-square" alt="Forks">
  </a>
</p>

---

## 🔄 Hardware & Vector Production Flow

```mermaid
graph LR
    A[SVG / PDF File] --> B[titan-plotsync UI]
    B --> C[titangeometry & titannesting]
    C --> D[motion-hal Blade & ARMS Offset]
    D --> E[DeviceSync Hardware Daemon]
    E --> F[Graphtec / Roland / Teneth Cutter]
```

---

## 📊 Investor-Grade Performance & Market Matrix

| Metric / Capability | Legacy RIP & Cut Suites (ONYX / Flexi) | Titan 101 Monorepo Architecture |
| --- | --- | --- |
| **Core Processing Engine** | Legacy C++ / Single-threaded DLLs | Multi-threaded Rust + N-API FFI |
| **Contour Alignment** | Slow manual 2-point alignment | Native OpenCV 4-point Camera & Optical Laser Detection |
| **Raster RIP Speed (300 DPI)** | ~4.2 Seconds / Square Meter | **< 320ms / Square Meter** (VSDT Halftoning) |
| **Hardware Extensibility** | Proprietary closed driver modules | Open JSON Schema Hardware Profile Registry (`@titan/device-profiles`) |
| **Deployment Model** | Fragmented multi-app installs | Unified Monorepo with Single Sign-On Tray Orchestrator |

---

## 🔌 Hardware Compatibility Matrix

| Brand / Controller | Supported Protocol | Connection | Status |
| :--- | :--- | :--- | :--- |
| **AM.CO.ZA V-Smart V3** | Teneth Princess / HPGL | USB Bulk (`0483:5448`) | 🟢 Plug & Play |
| **Graphtec FC/CE Series** | GPGL / HPGL2 | Serial RS-232 / USB | 🟢 Plug & Play |
| **Roland CAMM-1 / GS** | PNC300 / HPGL | USB / Serial | 🟢 Plug & Play |
| **BYHX / Hoson Board** | TCP Socket Streaming | Ethernet | 🟢 Verified |
| **Summa S Class / Cut** | Summa Command Language | USB / Ethernet | 🟡 Beta (In Testing) |

---

## 📦 Titan Monorepo Workspace Quick-Links

```text
🎨 Apps:        [Plotsync](./apps/titan-plotsync) | [Printsync](./apps/titan-printsync) | [Launcher](./apps/titan-launcher)
⚡ Core Rust:  [titan-rip](./engines/titan-rip) | [titangeometry](./engines/titangeometry) | [titancolor](./engines/titancolor)
🔌 Hardware:    [DeviceSync](./services/devicesync) | [motion-hal](./libs/motion-hal) | [titandaemon](./services/titandaemon)
📡 Protocols:   [gRPC](./services/truepath) | [cert-srv](./services/cert-srv) | [titanflow](./services/titanflow)
🛡️ Trust:       [Cert-Srv](./services/cert-srv) | [Appearance](./authorities/appearance-authority) | [Geometry](./authorities/geometry-authority)
```

---

## System Purpose & Vision

Titan is a unified, on-premise-first production platform covering the full large-format production lifecycle:

- **Authoring** — 2D vector/viny-cut design (PlotSync), grand-format tiled print workflows (PrintSync).
- **Prepress & color** — ICC/DeviceLink profiles, G7/Fogra calibration, spot colors, adaptive halftoning, ink optimization.
- **Production automation** — job routing rules and pipeline orchestration (TitanFlow), device fleet management (DeviceSync), telemetry (Synctrace), production analytics (Production Intel).
- **Trust & licensing** — certificate authority (Cert-Srv), import/driver/font/geometry/appearance validation authorities.
- **Desktop & mobile** — Electron desktop apps, Expo/React Native mobile monitoring, React web portals.

**Non-goals**

- Not a general-purpose CAD suite; geometry domain is limited to print/cut artwork and contour paths.
- Not a public cloud SaaS; the cloud layer exists to synchronize jobs/licenses and expose storefront integrations.
- Not a general device OS; hardware control is scoped to supported plotters, printers, and cameras.

---

## Monorepo Directory Map

| Directory | Role |
|---|---|
| [`apps/`](apps) | Product applications: Electron desktop apps (launcher, PlotSync, PrintSync, FontSync, Installer, Updater), REST backends (CloudSync, Production Manager, WebPortal, Updater), React/React Native mobile and web shells. |
| [`services/`](services) | Node.js gRPC/REST daemons: cert-srv, colorvision, devicesync, erp-bridge, fontsrv, macro-engine, plotvision, production-intel, synctrace, titandaemon, titanflow, truepath, updater. |
| [`engines/`](engines) | Native computation cores: Rust engine crates (geometry, boolean, offset, color, truepath, plotvision, RIP, kernel, nesting, simulation, telemetry, AI, image decode, engine N-API bridge) and the C++ rasterizer (titanrippen). |
| [`libs/`](libs) | Shared TypeScript libraries: common, database, networking, UI design system, framework, certification, mobilesync-shared, motion-hal. |
| [`authorities/`](authorities) | Policy & validation authorities: appearance, driver, font, geometry, import. |
| [`sdk/`](sdk) | Public developer SDKs: C++ device SDK header and JS/TS SDK package. |
| [`proto/`](proto) | Protobuf contracts (`*.proto`) for service integrations; generated clients live in `libs/networking/src/grpc/generated`. |
| [`tests/`](tests) | Integration, e2e, and hardware-lab test suites. |
| [`scripts/`](scripts) | Repository tooling: build/dev/release phases, docs health check, typecheck. |
| [`tools/`](tools) | Vendored tooling: `protoc` distribution and mobile post-install scripts. |
| [`docs/`](docs) | Architecture, API, ADRs, guides, and the TODO ledger. |

Each component directory owns a `README.md` following the repository documentation standard; the [documentation health check](#ci--cd--quality-gates) enforces that every component is documented.

---

## Subsystem Status Matrix

Status legend: **Implemented** = functioning source in-tree (tested where noted), **Partial** = scaffold with a working early core, **Planned** = no implementation yet.

### Applications (`apps/`)

| Package | Status | Technical scope |
|---|---|---|
| [`apps/shared`](apps/shared/README.md) | Implemented | Shared app-shell code: `app-template.js`, `grpc-client.ts` |
| [`apps/titan-admin`](apps/titan-admin/README.md) | Implemented | Electron admin console (React) |
| [`apps/titan-cloudsync`](apps/titan-cloudsync/README.md) | Implemented | REST (Express) cloud sync, Shopify/WooCommerce webhooks, conflict-resolution sync engine |
| [`apps/titan-fontsync`](apps/titan-fontsync/README.md) | Implemented | Electron font browser + cloud sync (React) |
| [`apps/titan-installer`](apps/titan-installer/README.md) | Implemented | Electron 8-step installer wizard |
| [`apps/titan-launcher`](apps/titan-launcher/README.md) | Implemented | Electron launcher shell, login/SSO (OAuth2 PKCE) |
| [`apps/titan-mobile-sync`](apps/titan-mobile-sync/README.md) | Implemented | Expo AR camera/scan prototype (React Native) |
| [`apps/titan-mobilesync`](apps/titan-mobilesync/README.md) | Implemented | React web shell (mobile job monitoring) |
| [`apps/titan-mobilesync-android`](apps/titan-mobilesync-android/README.md) | Implemented | React Native Android client (push: FCM pending) |
| [`apps/titan-mobilesync-ios`](apps/titan-mobilesync-ios/README.md) | Implemented | React Native iOS client (push: APNs pending) |
| [`apps/titan-plotsync`](apps/titan-plotsync/README.md) | Implemented | Flagship Electron vinyl/cutting editor: canvas, 17+ tool families, cut dispatch, engine bridge |
| [`apps/titan-printsync`](apps/titan-printsync/README.md) | Implemented | Flagship Electron print pipeline: streaming PDF, RIP, spot channels, spectral color, device spool |
| [`apps/titan-production-manager`](apps/titan-production-manager/README.md) | Implemented | Express + WebSocket production supervisor |
| [`apps/titan-updater`](apps/titan-updater/README.md) | Implemented | Auto-update scheduler (delta patches, staged rollouts) |
| [`apps/titan-web`](apps/titan-web/README.md) | Implemented | React renderer shell |
| [`apps/titan-webportal`](apps/titan-webportal/README.md) | Implemented | Express portal (mock-data dashboard/reports) |
| [`apps/titan-workflow`](apps/titan-workflow/README.md) | Implemented | React workflow shell |

### Services (`services/`)

| Package | Status | Protocol & port |
|---|---|---|
| [`services/cert-srv`](services/cert-srv/README.md) | Implemented | gRPC license authority (ECDSA P-256 JWT), :50061 |
| [`services/colorvision`](services/colorvision/README.md) | Implemented | gRPC color management (G7 calibration), :50055 |
| [`services/devicesync`](services/devicesync/README.md) | Implemented | gRPC device fleet HAL, :50052 |
| [`services/erp-bridge`](services/erp-bridge/README.md) | Planned | ERP supply-chain integration scaffold (simulated telemetry) |
| [`services/fontsrv`](services/fontsrv/README.md) | Implemented | gRPC font scanning/activation server, :50056 |
| [`services/macro-engine`](services/macro-engine/README.md) | Partial | In-process macro recording prototype |
| [`services/plotvision`](services/plotvision/README.md) | Implemented | gRPC camera vision (mark detection, homography), :50054 |
| [`services/production-intel`](services/production-intel/README.md) | Implemented | gRPC analytics + ERP API, :50057 |
| [`services/synctrace`](services/synctrace/README.md) | Implemented | gRPC telemetry/log sink, :50070 |
| [`services/titandaemon`](services/titandaemon/README.md) | Implemented | gRPC daemon (9-step startup, 11 subsystems), :50071 |
| [`services/titanflow`](services/titanflow/README.md) | Implemented | gRPC workflow pipeline & queue engine, :50051 |
| [`services/truepath`](services/truepath/README.md) | Implemented | gRPC cut-path optimization (HPGL/2, GPGL), :50053 |
| [`services/updater`](services/updater/README.md) | Implemented | gRPC/Express staged update delivery |

### Engines (`engines/`)

| Crate | Status | Technical scope |
|---|---|---|
| [`engines/ai-engine`](engines/ai-engine/README.md) | Implemented | On-device ONNX Runtime inference (cut-path, intent, material classification) |
| [`engines/colorvision-server`](engines/colorvision-server/README.md) | Implemented | Rust gRPC color-vision service implementation |
| [`engines/motion-hal`](engines/motion-hal/README.md) | Implemented | Rust geometry for cutter motion (paths, segments, arcs) |
| [`engines/nest-engine`](engines/nest-engine/README.md) | Implemented | True-shape nesting (No-Fit Polygon; GPU acceleration future) |
| [`engines/plotvision-engine`](engines/plotvision-engine/README.md) | Implemented | Mark detection + contour tracing (Rust) |
| [`engines/simulation-core`](engines/simulation-core/README.md) | Implemented | L1 digital-twin execution simulator |
| [`engines/telemetry-engine`](engines/telemetry-engine/README.md) | Implemented | Machine metrics/uptime aggregation |
| [`engines/titan-engine-bridge`](engines/titan-engine-bridge/README.md) | Implemented | N-API bridge exposing Rust engines to Node.js |
| [`engines/titan-imagedecode`](engines/titan-imagedecode/README.md) | Implemented | Memory-mapped lazy image decode (grand-format) |
| [`engines/titan-rip`](engines/titan-rip/README.md) | Implemented | Adaptive halftoning + RIP raster pipeline |
| [`engines/titanboolean`](engines/titanboolean/README.md) | Implemented | Boolean path ops (clipper2-backed) |
| [`engines/titancolor`](engines/titancolor/README.md) | Implemented | ICC transforms, Delta-E, gamut mapping |
| [`engines/titangeometry`](engines/titangeometry/README.md) | Implemented | 2D vector geometry primitives |
| [`engines/titankernel`](engines/titankernel/README.md) | Partial | GPU/zere-copy core: compute kernel CPU path + WGSL stub (wgpu pipeline pending) |
| [`engines/titanoffset`](engines/titanoffset/README.md) | Implemented | Path offsetting |
| [`engines/titanrippen`](engines/titanrippen/README.md) | Implemented | C++ PDF→raster pipeline (halftone, compositing) |
| [`engines/truepath-engine`](engines/truepath-engine/README.md) | Implemented | Cut-path optimization suite |

### Libraries (`libs/`)

| Package | Status | Technical scope |
|---|---|---|
| [`libs/certification`](libs/certification/README.md) | Implemented | Print/Cut/Device certification programs |
| [`libs/common`](libs/common/README.md) | Implemented | Logging, identifiers, ports, shared types |
| [`libs/database`](libs/database/README.md) | Implemented | Storage layer (SQLite) |
| [`libs/framework`](libs/framework/README.md) | Implemented | Graphics engine, document model, plugin/script engines |
| [`libs/mobilesync-shared`](libs/mobilesync-shared/README.md) | Implemented | Mobile screens, store, API client (push provider TODO) |
| [`libs/motion-hal`](libs/motion-hal/README.md) | Implemented | Cutter/print math, spooler, calibration, PDF export |
| [`libs/networking`](libs/networking/README.md) | Implemented | gRPC channel factory, service clients, auth |
| [`libs/ui`](libs/ui/README.md) | Implemented | Design-system tokens + component library |

### Authorities (`authorities/`)

| Package | Status | Technical scope |
|---|---|---|
| [`authorities/appearance-authority`](authorities/appearance-authority/README.md) | Implemented | ICC profile validation |
| [`authorities/driver-authority`](authorities/driver-authority/README.md) | Implemented | Driver signing + vendor trust |
| [`authorities/font-authority`](authorities/font-authority/README.md) | Implemented | Font license validation |
| [`authorities/geometry-authority`](authorities/geometry-authority/README.md) | Implemented | Path integrity checks |
| [`authorities/import-authority`](authorities/import-authority/README.md) | Implemented | Import/PDF security validation |

### SDKs and tooling

| Package | Status | Technical scope |
|---|---|---|
| [`sdk/`](sdk/README.md) | Implemented | Public SDKs — [C++ device SDK](sdk/cpp/README.md), [JS/TS SDK](sdk/js/README.md); specs in `docs/api/sdk-cpp.md`, `docs/api/sdk-js.md` |
| [`tools/protoc/`](tools/protoc/README.md) | Implemented | Vendored protoc toolchain |
| [`tools/scripts/`](tools/scripts/README.md) | Implemented | Mobile post-install scripts |
| [`proto/`](proto) | Implemented | Protobuf contracts: `cert_srv`, `colorvision`, `devicesync`, `titanflow`, `truepath` |

The authoritative inventory of implemented features per component is the linked README of each component plus the TODO ledger in [`docs/TODOS.md`](docs/TODOS.md). A document that contradicts source code is a documentation bug — fix the document.

---

## Prerequisites & Quick Start

Toolchain requirements (see also [Governance](#governance--tooling-source-of-truth)):

- Node.js **24+**, pnpm **9+** (CI uses pnpm 11)
- Rust **stable** (workspace `rust-version` 1.96+, edition 2024), Cargo
- C++17 toolchain for `engines/titanrippen` (CI-configured only; not required for the Node workspace)

```bash
# 1. Install JS workspace dependencies
corepack enable
pnpm install --frozen-lockfile

# 2. Build native Rust engine cores + N-API bridge (optional for full feature set)
cargo build --workspace
pnpm run build:engines

# 3. Build every workspace package that declares a build script
pnpm run build

# 4. Run an individual product (example)
pnpm --filter @titan/launcher dev
pnpm --filter @titan/synctrace start   # + svc peers, or `pnpm run start:all`
```

## Governance & Tooling Source of Truth

The workspace manifests and source code are the authoritative description of Titan. Version numbers live in the lockfile/manifests (Node v24+, pnpm, TypeScript pinned ~5.8.3) — do not copy version numbers from this file.

- **Package manager:** pnpm workspaces (see root `package.json` scripts for the canonical command set).
- **Build orchestration:** Nx (`nx.json`, project-level `project.json`). Use `pnpm nx graph` to inspect the dependency graph; do not bypass Nx project wiring with ad-hoc scripts.
- **TypeScript:** workspace-pinned (currently ~5.8.3) with `tsconfig.base.json` path aliases (`@titan/*`) as the import contract.
- **Rust/C++:** Cargo workspace (`engines/Cargo.toml`) + CMake for `titanrippen`; the N-API bridge is `titan-engine-bridge`.
- **Contracts:** `proto/*.proto` are the source of truth; generated clients in `libs/networking/src/grpc/generated` are produced by `pnpm run codegen:proto`.
- **Documentation:** docs are the source of truth for implemented features and TODOs; the [docs health check](#ci--cd--quality-gates) enforces coverage.

## CI/CD & Quality Gates

Every change must pass these before commit:

```bash
pnpm run lint                      # ESLint across the workspace
pnpm run typecheck                 # strict project TypeScript validation
pnpm run test                      # software Jest suite (hardware excluded)
pnpm run docs:health               # documentation coverage must be 100%
```

Native engines additionally require:

```bash
cargo test --workspace
cargo clippy --workspace --all-targets -- -D warnings
```

Automation (see [`.github/workflows/`](.github/workflows/README.md)) runs CI, desktop/mobile release, hardware-lab, performance-gates, security, and Storybook builds. The pre-commit hook runs `pnpm nx affected --target=lint --base=HEAD~1 --max-warnings=0` and `pnpm nx affected --target=typecheck --base=HEAD~1` for the changed projects. Do not bypass a quality gate; if a gate reports a pre-existing known issue, record it in [`docs/TODOS.md`](docs/TODOS.md) rather than silencing it.

## Documentation

- [Architecture index](docs/architecture/README.md) — including the [full repository audit (2026-09)](docs/architecture/full-repo-audit-2026-09.md)
- [API & SDK references](docs/api/README.md)
- [TODO ledger](docs/TODOS.md) — source of truth for outstanding work
- [Architecture decisions](docs/adr/)
- [Contributor guide](CONTRIBUTING.md), [Security policy](SECURITY.md), [Development status](docs/development-status.md)

## License

No license file is currently present at the repository root. Confirm licensing terms with the repository owner before distributing Titan or its SDKs.
