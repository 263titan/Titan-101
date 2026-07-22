# Titan Production Suite

> The next-generation, all-in-one production platform for large-format print, cut, and design workflows.

Titan unifies print RIP, cutting, nesting, color management, and production scheduling into a single architecture. Production-critical code paths live in Rust; the desktop UI is Electron + React + TypeScript; services communicate over gRPC.

---

## Architecture

```
┌──────────────────────────────────────────────────────────────────────┐
│  Applications (Electron + React)                                     │
│  ┌──────────────┐ ┌──────────────┐ ┌──────────────┐ ┌────────────┐ │
│  │ printsync     │ │ launcher     │ │ plotsync     │ │ sign / cut │ │
│  │ (RIP & canvas)│ │ (hub)        │ │ (design)     │ │ / engrave  │ │
│  └──────┬───────┘ └──────────────┘ └──────────────┘ └────────────┘ │
├─────────┼───────────────────────────────────────────────────────────┤
│  N-API Bridge (titan-engine-bridge)                                 │
├─────────┼───────────────────────────────────────────────────────────┤
│  Engines (Rust 2024)                                               │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐             │
│  │ titangeom │ │ titanbool│ │ titanoff │ │ titancolor│             │
│  │ eometry   │ │ ean      │ │ set      │ │          │             │
│  └──────────┘ └──────────┘ └──────────┘ └──────────┘             │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐             │
│  │ truepath │ │ plotvisio│ │ nest-eng │ │ titan-rip │             │
│  │ -engine  │ │ n-engine │ │ ine      │ │           │             │
│  └──────────┘ └──────────┘ └──────────┘ └──────────┘             │
├─────────────────────────────────────────────────────────────────────┤
│  Microservices (gRPC)                                               │
│  titandaemon · colorvision · devicesync · plotvision · titanflow   │
│  production-intel · synctrace · fontsrv · truepath · cert-authority│
├─────────────────────────────────────────────────────────────────────┤
│  Shared Libraries                                                   │
│  networking · common · database · framework · ui · certification   │
└─────────────────────────────────────────────────────────────────────┘
```

## Engine Reference

| Crate | Tests | Purpose |
|---|---|---|
| **titangeometry** | 200 | 2D polygon ops, Minkowski sum, convex hull, bin-packing |
| **titanboolean** | 107 | Polygon clipping (Weiler-Atherton, Sutherland-Hodgman) |
| **titanoffset** | 33 | Path offset, miter, butt, round joins |
| **titancolor** | 7 | ICC v4 profile I/O, spectral LUTs, substrate tables |
| **truepath-engine** | 12 | TSP path optimization, blade/deceleration compensation |
| **plotvision-engine** | 104 | Registration detection, Hough transforms, calibration |
| **nest-engine** | 32 | NFP nesting, BLF placement, grain direction |
| **titan-rip** | 98 | Variable-dot halftone, interlacer, BYHX protocol, channel router |
| **titan-engine-bridge** | — | N-API bindings exposing all engines to Node.js |
| **titan-imagedecode** | — | Multi-format image decoding (TIFF, PNG, JPEG, PSD) |
| **colorvision-server** | — | Spectrophotometer gRPC service |
| **titanrippen** | — | PDF rasterization (C++) |

**678 tests passing** across the workspace.

## Titan PrintSync

The flagship application — a production-grade large-format print RIP.

### Print Technology Workspaces

Each workspace provides tailored tools, layers, and canvas overlays:

| Workspace | Color | Description |
|---|---|---|
| UV Flatbed | `#6C5CE7` | Bed overlays, spot varnish/gloss, white undercoat |
| DTF | `#075E54` | Auto-mirror, white ink choke/spread, gang sheet packing |
| Eco-Solvent | `#00B894` | Multi-panel banners, seam overlaps, grommet positioning |
| Sublimation | `#E17055` | Profile color matching, auto-flip paper transfer |
| Latex | `#0984E3` | High-heat curing overrides, double-sided alignment |
| Aqueous | `#74B9FF` | Fine art dithering, precision paper roll cut-offs |
| Hard Solvent | `#D63031` | Vehicle wraps, outdoor durability profiles |
| DTG | `#A29BFE` | Platen bounds, garment masking, pretreat density |

### Canvas System

- **Infinite pan/zoom** with tile-based rendering (`InfinitePrintCanvas`)
- **Dynamic ruler ticks** with `{1,2,5,10}×p` algorithm, meter labels at extreme zoom-out
- **Artwork objects** with OBB hit-testing, 8-handle resize, drag, rotate, z-order
- **Undo/redo** with 100-entry history stack
- **Context menus** with viewport-clamped positioning
- **Keyboard shortcuts**: `1` Select, `2` Pan, `Space` toggle, `Ctrl+D` duplicate, `Delete` remove, `Ctrl+Z/Y` undo/redo, `Ctrl+]`/`[` z-order, `Ctrl+R` rotate, `Shift+drag` constrained resize

### RIP Pipeline

```
Artwork → GPU Viewport → 1D Linearization → 2-Bit Variable Halftoner
  → Multi-Pass Interlacer → Channel Router → BYHX TCP Frame Encoder → Printhead
```

### UI Architecture

- **Custom TitleBar** — 7 dropdown menus, window controls, workspace badge
- **Hub Dashboard** — 5 tabs with left docker navigation
- **3-column workspace shell** — Left toolbar, center canvas, right docker panels
- **Right docker** — Tabbed panels (Properties, Layers, Color, RIP Inspector)
- **Status bar** — Real-time pipeline and engine status

## Monorepo Layout

```
TitanMonorepo/
├── apps/                    # 22 Electron + Node.js applications
│   ├── titan-printsync/     #   Primary RIP workstation
│   ├── titan-launcher/      #   Hub / app launcher
│   ├── titan-plotsync/      #   Design studio
│   ├── titan-sign/          #   Sign production
│   ├── titan-cut/           #   Cutter control
│   └── ...                  #   17 more applications
├── engines/                 # 13 Rust + C++ performance engines
├── services/                # 11 gRPC microservices
├── libs/                    # 6 shared TypeScript libraries
├── proto/                   # Protobuf definitions
├── scripts/                 # Build & deploy scripts
├── tests/                   # Integration tests
└── docs/                    # Architecture & API docs
```

## Quick Start

### Prerequisites

```bash
# Rust 2024 edition
rustup install stable

# Node.js 20+
corepack enable pnpm   # pnpm 10+
```

### Setup

```bash
git clone https://github.com/263titan/Titan-101.git
cd Titan-101
pnpm install
```

### Development

```bash
# Start PrintSync (RIP workstation)
pnpm nx serve titan-printsync

# Start the hub / launcher
pnpm nx serve titan-launcher
```

### Build

```bash
# Build all apps
pnpm run build

# Build all Rust engines
cargo build --workspace --manifest-path engines/Cargo.toml

# Build everything
pnpm run build && cargo build --workspace --manifest-path engines/Cargo.toml
```

### Test

```bash
# Rust engine tests (678 tests)
cargo test --workspace --manifest-path engines/Cargo.toml

# Nx-affected app tests
pnpm run test:affected

# Integration tests
pnpm run test:integration
```

### Other Commands

```bash
pnpm run lint              # Lint all apps
pnpm run typecheck         # Type-check all apps
pnpm run graph             # View Nx dependency graph
pnpm run build:affected    # Build only changed packages
```

## Technology Stack

| Layer | Technology |
|---|---|
| Desktop UI | Electron 43, React 19, TypeScript 7 |
| Styling | Tailwind CSS, custom dark theme |
| Build | electron-vite, Nx 23, pnpm 10 |
| Engines | Rust 2024 edition (12 crates) + C++ |
| N-API | napi-rs v3 (Node ↔ Rust bridge) |
| Services | Node.js, gRPC, TypeScript |
| Protobuf | ts-proto code generation |
| CI/CD | GitHub Actions |
| Pre-commit | Husky, Prettier |

## Contributing

```bash
# Pre-commit checks (auto-run via Husky)
pnpm run lint:affected
pnpm run typecheck:affected
```

All new code must pass linting, type-checking, and Rust clippy before committing.

## License

See [`LICENSE`](LICENSE) for details.
