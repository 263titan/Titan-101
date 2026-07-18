# Titan Suite: The Connected Production Intelligence

> **Authors:** [263Titan](https://github.com/263titan) & Brendan Matumbike (BMATUMBIKE2018@GMAIL.COM)

Legacy RIP software — SAi Flexi, ONYX Thrive, Caldera — is dead. They rely on static ICC profiles, manual magnification loupes, bounding-box nesting, and closed hardware ecosystems.

**Titan Suite** is the next-generation, all-in-one print & cut production platform built for the connected future. It does not just process files; it learns, adapts, and executes with sub-millimeter precision across distributed hardware.

---

## The Arsenal

| Module | What It Does | Why Legacy Can't Compete |
|--------|-------------|--------------------------|
| **PrintSync** | Professional RIP with Adaptive Nozzle Masking | If a nozzle drops out mid-print, Titan re-routes the stochastic halftone matrix to healthy nozzles in real-time — zero wasted media |
| **PlotSync** | Vector design studio & contour cut manager | Unified homography matrix corrects for skewed, stretched, or loaded vinyl across Graphtec, Summa, Roland, and Mimaki mark profiles |
| **MobileSync** | Smartphone-as-carriage-camera via WebRTC | Eliminates $3,000+ carriage camera hardware — WebGL lens-rectification shader on the phone's GPU, sub-15ms UDP telemetry |
| **True-Shape Nesting** | NFP-based polygon nesting engine | No-Fit Polygon computation enables interlocking of complex contours — not dumb bounding boxes |
| **PlotVision** | Computer vision registration pipeline | Otsu binarization, Hough line transforms, radial symmetry detection — all from scratch in pure Rust |
| **ColorVision** | 36-band spectral engine with gRPC | Native Rust tonic/prost server replacing legacy N-API bridges |
| **TitanRIP** | C++ raster imaging processor | PDF decode, halftone screening, transparency compositing at bare-metal speed |
| **Production Intelligence** | ML predictive maintenance & analytics | Weibull degradation curves predict printhead/blade failure before it ruins a 50-meter print |

---

## Architecture

```
TitanMonorepo/
├── apps/                          # Electron desktop applications (21 total)
│   ├── titan-launcher/            # Account manager & SSO entry point
│   ├── titan-printsync/           # RIP workstation & print queue
│   ├── titan-plotsync/            # Vector design & cut manager
│   ├── titan-cloudsync/           # Cloud sync client
│   ├── titan-mobilesync-ios/      # iOS companion (React Native)
│   ├── titan-mobilesync-android/  # Android companion (React Native)
│   ├── titan-fontsync/            # Font library manager
│   ├── titan-production-manager/  # Enterprise workflow dashboard
│   └── ...                        # 13 more apps
│
├── engines/                       # Rust & C++ performance cores (10 crates)
│   ├── titangeometry/             # 2D vector geometry, Guillotine bin-packing
│   ├── titanboolean/              # Weiler-Atherton polygon boolean ops
│   ├── titanoffset/               # Path offsetting & stroke expansion
│   ├── titancolor/                # ICC transforms, Delta-E, spectral math
│   ├── truepath-engine/           # Cut-path optimization & blade compensation
│   ├── plotvision-engine/         # Registration marks, NFP, HAL sensors
│   ├── nest-engine/               # True-shape nesting (NFP + BLF placement)
│   ├── titankernel/               # GPU acceleration & hardware comms
│   ├── titancolor-server/         # ColorVision gRPC server (tonic/prost)
│   ├── titan-engine-bridge/       # N-API FFI bridge (Rust → Node.js)
│   └── titanrippen/               # C++ RIP core (PDF, halftone, transparency)
│
├── services/                      # Background microservices (11 total)
│   ├── titandaemon/               # System daemon, health monitor, telemetry
│   ├── production-intel/          # ML analytics brain, ink cost, scheduling
│   ├── devicesync/                # Hardware abstraction for all devices
│   ├── colorvision/               # Spectral color science (gRPC)
│   ├── titanflow/                 # Workflow automation & job routing
│   └── ...                        # 6 more services
│
├── authorities/                   # Security & validation (6 modules)
├── libs/                          # Shared libraries (UI kit, DB, networking)
├── sdk/                           # External SDKs (JavaScript & C++)
├── proto/                         # Protocol Buffer definitions
├── docs/                          # Architecture docs, ADRs, guides
├── scripts/                       # Build & release automation
└── tests/                         # Integration, E2E, hardware-in-the-loop
```

---

## Engine Performance

| Engine | Tests | Language | Key Algorithms |
|--------|-------|----------|----------------|
| **plotvision-engine** | 84 | Rust | Otsu binarization, Hough lines, radial symmetry, Minkowski sum, Brown-Conrady distortion, affine least-squares |
| **nest-engine** | 32 | Rust | Convex NFP (No-Fit Polygon), BLF placement, rotating calipers, grain direction, multi-iteration optimization |
| **titangeometry** | 7 | Rust | Guillotine bin-packing, parallel sort, first-fit-decreasing |
| **titanboolean** | 14 | Rust | Weiler-Atherton clipping, Sutherland-Hodgman, Minkowski sum |
| **titancolor** | 45+ | Rust | CIE Lab, Delta-E 2000, Kubelka-Munk, Murray-Davies dot gain, Fogra/GRACoL TVI curves |
| **truepath-engine** | 12 | Rust | TSP heuristics, blade compensation, corner smoothing |
| **titanrippen** | 20+ | C++ | PDF parser, Floyd-Steinberg, Bayer 8x8, transparency compositing |
| **titan-engine-bridge** | — | Rust | N-API bindings for all 9 engines |

**Total: 200+ Rust tests, all passing. Full workspace builds clean.**

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| **Core Engines** | Rust (edition 2024, rustc 1.85+) — zero-cost abstractions, memory safety, bare-metal speed |
| **RIP Core** | C++ with CMake — PDF decode, halftone screening, GPU render pipeline |
| **GPU Acceleration** | WebGPU / WGPU — neural halftoning, physical nesting, real-time rendering |
| **Optical Pipeline** | Custom Otsu binarization, Hough line transforms, radial symmetry, Kalman filtering |
| **Color Science** | CIE 1931/1964, CIEDE2000, Kubelka-Munk multi-flux, ICC v4 profiles, 36-band spectral |
| **N-API Bridge** | Zero-copy Rust → Node.js via napi-rs (serde-json, rayon parallelism) |
| **Telemetry** | gRPC bidirectional streaming (tonic/prost), WebRTC RTCDataChannel, WebSocket |
| **Frontend** | Electron v43 + React + TypeScript + Zustand + Vite 6 |
| **Package Management** | pnpm v10 workspace + Nx v23 dependency-graph-aware builds |
| **Monorepo Orchestration** | Nx with affected commands, parallel CI, selective deployment |

---

## Quick Start

```bash
# 1. Prerequisites
#    - Rust 1.85+  (rustup update)
#    - Node.js 20+ (nvm use 20)
#    - pnpm 10+    (corepack enable)

# 2. Clone
git clone https://github.com/263titan/Titan-101.git
cd Titan-101

# 3. Install dependencies
pnpm install

# 4. Build all Rust engines
cargo check --workspace

# 5. Build the N-API bridge
cd engines/titan-engine-bridge
pnpm build:release

# 6. Launch PrintSync (RIP workstation)
cd ../..
pnpm nx serve titan-printsync

# 7. Launch PlotSync (design studio)
pnpm nx serve titan-plotsync
```

---

## Competitive Advantages

### vs. SAi Flexi
| Feature | SAi Flexi | Titan |
|---------|-----------|-------|
| Nesting | Bounding-box only | **True-shape NFP with grain direction** |
| Registration | Manual optical alignment | **Automatic multi-profile detection (Graphtec/Summa/Roland)** |
| Color | Static ICC profiles | **36-band spectral + inline camera feedback** |
| Hardware | Locked to supported devices | **Agnostic HAL with WebRTC mobile bridge** |

### vs. ONYX Thrive
| Feature | ONYX Thrive | Titan |
|---------|-------------|-------|
| Halftoning | Fixed stochastic | **Adaptive nozzle masking — reroutes around clogged heads** |
| Maintenance | Reactive (replace when broken) | **Predictive ML — Weibull curves predict failure before it happens** |
| Architecture | Monolithic | **Microservices + gRPC + Electron modular architecture** |
| Cost | $5,000+ perpetual license | **Open core, subscription optional** |

### vs. Caldera
| Feature | Caldera | Titan |
|---------|---------|-------|
| Platform | Windows/Mac only | **Cross-platform (Electron + Rust native)** |
| Mobile | None | **WebRTC smartphone camera bridge** |
| API | Closed | **Open SDK (JavaScript + C++)** |
| Calibration | Manual densitometer | **Automated spectral + inline camera闭环** |

---

## Development Workflow

```bash
# Run only what changed (Nx affected — fast iteration)
pnpm nx affected --target=build
pnpm nx affected --target=test

# Build a specific Rust engine
cargo check -p nest-engine
cargo test -p plotvision-engine

# Run the full test suite
cargo test --workspace
pnpm nx run-many --target=test --all

# Graph dependency tree
pnpm nx graph

# Lint everything
pnpm nx run-many --target=lint --all
```

---

## CI/CD Pipeline

```
push → detect-affected → build-concurrent → unit-tests → integration-tests → package → deploy
         │                                        │
         ├── Rust engines (cargo test)            ├── Jest + Vitest
         ├── C++ engines (cmake + ctest)          ├── Catch2
         ├── Electron apps (electron-vite)        └── Hardware-in-loop
         └── Node services (tsc + jest)
```

- **Selective rebuilds:** Only touched packages rebuild
- **Parallel jobs:** Rust, C++, Node, and Electron build simultaneously
- **Code signing:** Desktop releases signed via GitHub Actions
- **Docker:** Cloud services containerized and deployed to Kubernetes

---

## Testing

| Layer | Count | Tools |
|-------|-------|-------|
| Rust unit tests | 200+ | `cargo test` (built-in) |
| TypeScript unit tests | 168+ | Jest, Vitest |
| Integration tests | 30+ | Jest + testcontainers |
| E2E tests | Planned | Cypress, Appium |
| Hardware-in-loop | Planned | Custom test harness |

---

## Roadmap

| Phase | Focus | Status |
|-------|-------|--------|
| **Phase 1** | Monorepo, UI kit, Launcher, CI/CD | ✅ Complete |
| **Phase 2** | PlotSync, PrintSync, Daemon, DeviceSync | ✅ Complete |
| **Phase 3** | CloudSync, MobileSync, Web UI | ✅ Complete |
| **Phase 4** | PlotVision, ColorVision, TruePath engines | ✅ Complete |
| **Phase 5** | NestEngine, Registration Pipeline, Adaptive Halftone | ✅ Complete |
| **Phase 6** | Neural halftoning, GPU nesting, WebRTC mobile bridge | 🔵 In Progress |
| **Phase 7** | Titan Certified™ program, enterprise features | ⬜ Planned |

---

## Contributing

Please read [`CONTRIBUTING.md`](CONTRIBUTING.md) before submitting pull requests.

All code must:
- Pass lint (`pnpm nx run-many --target=lint --all`)
- Include unit tests with ≥ 80% coverage
- Follow the [Architecture Decision Records](docs/adr/) for structural changes
- Be reviewed before merging to `develop`

---

## License

Copyright © 2024-2026 Cognizyn. All rights reserved.

See [`LICENSE`](LICENSE) for details.

---

*Welcome to the future. Outsmart. Outrun. Outcompete.*
