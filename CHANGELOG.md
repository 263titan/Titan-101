# Changelog

## Unreleased

### Changed

- Refreshed repository documentation to use package-manifest commands and distinguish verified software tests from E2E and hardware-lab workflows.
- Added `docs/development-status.md` to record current dependency, TypeScript, and Nx compatibility constraints.

### Fixed

- Updated test documentation to reflect the configured 19-suite / 324-test software Jest run and protected hardware-test gate.

All notable changes to Titan Production Suite are documented here.

This file follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/).

---

## Unreleased — Production Hardening

### Fixed
- **titan-engine-bridge**: Fixed 21 compile errors — N-API bridge now builds clean (napi::Buffer→Vec<u8>, expand_to(&pt), stroke_to_fill 5-arg signature, Option<tuple>→serde_json::Value, tuple returns→JsPoint, export_hpgl2 module path, u32/usize casts)
- **plotvision-engine**: Fixed D50→D65 whitepoint in xyz_to_lab (rgb_to_lab_white test); fixed ImageBuffer pixel stride (detect_targets_empty_frame test)
- **Rust unwrap() hardening**: Replaced all 9 production `.unwrap()` calls — titanoffset (6), titankernel (1), titanboolean (2)

### Changed
- **titan-plotsync decomposed**: 2,684-line monolith → 17 domain modules (avg ~165 lines each)
- **11 path handlers wired**: All `path:*` IPC stubs now use truepath-engine N-API bridge with graceful fallback
- **Structured logger migration**: Replaced console.error/console.warn with createLogger across 8 service entry points (titan-updater, printsync×3, truepath, titanflow, titandaemon, plotvision)
- **Package name collision resolved**: `services/cert-authority` → `@titan/cert-srv`

### Added
- **Service test suites**: 168 new tests across 7 previously untested services (colorvision 66, production-intel 23, synctrace 12, fontsrv 21, plotvision 13, truepath 16, updater 17)
- **Shared test mock**: `libs/common/__mocks__/@titan/common.ts` — single source of truth for service test mocking

### Test Counts (current)
- **Rust**: 340 tests across 6 engines (titancolor 136, titangeometry 71, truepath-engine 107, titanoffset 12, titanboolean 14, plotvision-engine 42)
- **TypeScript**: 231 tests across services (titandaemon 38, titanflow 8, devicesync 17, colorvision 66, production-intel 23, synctrace 12, fontsrv 21, plotvision 13, truepath 16, updater 17)

---

## [0.1.0] — Phase 1 Foundation — 2024-06

### Added — libs/common
- `Result<T,E>` railway-oriented error type with `Ok`, `Err`, `trySync`, `tryAsync`, `collectResults`
- `TitanError` with typed `TitanErrorCode` for all business-logic error scenarios
- `Logger` — structured logger with level filtering, coloured console sink, JSON sink, and child loggers
- `TypedEventEmitter<EventMap>` — generic, type-safe event bus with `on`, `once`, `emit`, `emitAsync`
- Complete shared type system: `User`, `Session`, `Job`, `Device`, `ColorProfile`, `FontInfo`, `License`, `Substrate`
- Utility functions: `generateId` (ULID), `formatBytes`, `formatDuration`, `clamp`, `lerp`, `roundTo`, `sleep`, `retry`, `withTimeout`, `truncate`, `slugify`, `sha256`, `deepClone`, `pick`, `omit`, `chunk`, `uniqueBy`, `groupBy`, `now`, `daysFromNow`, `isExpired`, `relativeTime`
- Global constants: `TITAN_VERSION`, `SERVICE_PORTS`, `SUPPORTED_FILE_FORMATS`, `MAX_JOB_SIZE_BYTES`, `FEATURES`

### Added — libs/database
- Drizzle ORM setup with SQLite (WAL mode) and PostgreSQL adapters
- Schema: `users`, `sessions`, `jobs`, `job_steps`, `job_assets`, `devices`, `device_telemetry`, `licenses`, `license_activations`
- `applyMigrations()` DDL runner with indexes
- `createLocalDb()` factory

### Added — libs/networking
- gRPC channel factory with circuit breaker (5-failure threshold, 30s reset), retry middleware, deadline propagation
- REST client with JWT auth injection, retry, error normalisation
- WebSocket client with typed events, auto-reconnect (exponential backoff), heartbeat ping
- OAuth2 PKCE auth client: `buildAuthUrl()`, `handleCallback()`, `refreshToken()`, `getAccessToken()`

### Added — libs/ui (Titan Design System)
- Design tokens: colour palette, typography scale, 8-point spacing grid, border radii, shadow levels, z-index, transitions
- `ThemeProvider` + `useTheme` hook with light/dark/system mode via CSS custom properties
- Layout: `AppShell`, `Sidebar`, `SidebarItem`, `Toolbar`, `ToolbarDivider`, `Panel`, `SplitPane`, `Card`
- Inputs: `Button` (5 variants × 4 sizes), `IconButton`, `TextInput`, `Select`, `Checkbox`, `Toggle`, `Slider`
- Feedback: `Badge`, `Alert`, `Progress`, `Spinner`, `Skeleton`, `StatusDot`, `Toast` / `ToastProvider` / `useToast`
- Overlay: `Modal`
- Domain: `JobCard`

### Added — services/synctrace
- gRPC server (port 50070): `LogEntry`, `LogBatch`, `QueryLogs`, `StreamLogs`, `RecordMetric` RPCs
- SQLite log store with batch insert, query by level/service/time, metric recording
- WebSocket server (port 50071) for live log streaming to dashboards
- Automatic log retention (30 days) and stale-entry pruning

### Added — services/@titan/cert-srv
- ECDSA P-256 key generation and persistence (`jose` library)
- License issuance as signed JWTs with type, seats, features, expiry
- License validation: signature check, expiry, revocation list, floating seat pool
- gRPC server (port 50061): `IssueLicense`, `ValidateLicense`, `RevokeLicense`, `ReleaseSeat`, `GetPublicKey`

### Added — services/titandaemon
- IPC server on named pipe / Unix socket
- Service registry: apps register endpoints; clients query by name
- Process watchdog: auto-restart crashed services with exponential backoff
- `node-cron` task scheduler with configurable schedules
- Stale service detection (30s heartbeat timeout)

### Added — services/titanflow
- SQLite-backed job queue with priority ordering (urgent/high/normal/low)
- At-least-once delivery with configurable retries and backoff
- Built-in pipeline definitions: `print-basic`, `cut-basic`, `print-and-cut`, `preflight-only`
- Rule engine: condition/action DSL for job routing
- gRPC server (port 50051): `SubmitJob`, `GetJobStatus`, `ListPipelines`, `CancelJob`, `GetQueueStats`

### Added — services/devicesync
- Device registry with mock devices (Roland GS-24, Mimaki CJV150, HP Latex 315)
- gRPC server (port 50052): `ListDevices`, `GetDeviceStatus`, `WatchDevice` (streaming), `CancelJob`
- Real-time telemetry streaming with ink level simulation

### Added — engines/titangeometry (Rust)
- `Point`, `Segment`, `BezierCubic`, `Path` types with arithmetic operator impls
- Bezier: `eval(t)`, `tangent(t)`, `split(t)`, `arc_length()` (Gaussian quadrature)
- Flattening: recursive adaptive subdivision with configurable tolerance
- Bounds: tight `BoundingBox` from 32-sample bezier approximation, `path_bounds()`, `union()`, `intersects()`
- Transform: full 2D affine matrix — `translate`, `rotate`, `scale`, `compose`, `apply_to_path`
- Nearest-point-on-bezier with Newton-Raphson refinement
- Spatial: grid-based `AabbTree` for bulk path intersection queries
- Property-based tests with `proptest`; Criterion benchmarks

### Added — engines/titancolor (Rust stub)
- `delta_e2000()` simplified placeholder; full Sharma 2005 implementation in Phase 4

### Added — apps/titan-launcher (Electron)
- Electron 30 main process with CSP, context isolation, sandbox
- `titan://` custom protocol handler for OAuth2 callback deep links
- Single-instance lock with second-instance deep-link forwarding (Windows)
- IPC handlers: `auth:*`, `system:*`, `theme:*`, `window:*`
- Context bridge preload (typed `TitanBridgeApi`)
- Zustand store: auth state, app list, system info, theme, notifications
- `LoginScreen`: OAuth2 PKCE flow with browser redirect
- `DashboardScreen`: app hub grid, user card, license card, system info, notification stack
- `ThemeProvider` integration with system dark/light detection
- Tailwind CSS + CSS custom properties theming

### Added — CI/CD
- `ci.yml`: affected-only build + test on every push (Nx + Cargo)
- `release.yml`: code-signed installers (Win/macOS/Linux) + Docker images
- `security.yml`: daily CVE scan + CodeQL SAST
- Root `tsconfig.base.json`, `.eslintrc.json`, `.prettierrc`

### Added — Integration Tests
- Phase 1 smoke test suite: libs/common, libs/database, @titan/cert-srv crypto, synctrace store, daemon IPC

### Added — Documentation
- 3 Architecture Decision Records (monorepo, gRPC, Electron)
- Full API references: `synctrace.proto`, `@titan/cert-srv.proto`, `titanflow.proto`, `devicesync.proto`
- 72 module READMEs, architecture docs, testing guide, certification guide, roadmap

---

## [0.1.1] — Dependency Upgrade — 2026-07

### Changed — Root Toolchain
- **Nx**: ^17.3.0 → ^23.0.2 (agentic migrations, task sandboxing, 7x daemon memory reduction)
- **TypeScript**: ^5.4.0 → ^5.8.3 (isolatedModules, verbatimModuleSyntax)
- **ESLint**: ^8.57.0 → ^9.28.0 with flat config migration (eslint.config.mjs replaces .eslintrc.json)
- **Husky**: ^9.0.0 → ^9.1.7 (prepare script now uses `husky` instead of `husky install`)
- **Prettier**: ^3.2.0 → ^3.5.3
- **Concurrently**: ^8.2.0 → ^9.1.2
- **@types/node**: ^20.11.0 → ^22.15.3

### Changed — TypeScript Config
- `moduleResolution`: "node" → "bundler"
- `module`: "CommonJS" → "ESNext"
- Added `isolatedModules`, `verbatimModuleSyntax`
- Added `DOM.Iterable` to lib

### Changed — Apps (titan-launcher)
- **Electron**: ^30.0.0 → ^43.1.0 (Chromium 150, Node.js 24)
- **electron-vite**: ^2.0.0 → ^5.0.0 (isolated build, bytecode config)
- **electron-builder**: ^24.9.0 → ^26.15.3
- **electron-updater**: ^6.1.0 → ^6.8.9
- **Zustand**: ^4.5.0 → ^5.0.14 (migration from v4)
- **keytar**: ^7.9.0 → @github/keytar ^7.10.6 (actively maintained fork)
- **React/ReactDOM**: ^18.2.0 → ^19.2.7
- **@types/react/@types/react-dom**: ^18.2.0 → ^19.2.16/^19.2.3
- **@vitejs/plugin-react**: ^4.2.0 → ^4.5.2
- **Vite**: ^5.0.0 → ^6.3.5
- **Tailwind CSS**: ^3.4.0 → ^4.1.7

### Changed — Libraries
- **drizzle-orm**: ^0.30.0 → ^0.45.2 (1.0 RC approaching)
- **drizzle-kit**: ^0.20.0 → ^0.31.3
- **better-sqlite3**: ^9.4.0 → ^12.11.1
- **@grpc/grpc-js**: ^1.10.0 → ^1.14.4
- **@grpc/proto-loader**: ^0.7.10 → ^0.8.1
- **axios**: ^1.6.0 → ^1.9.0
- **ws**: ^8.16.0 → ^8.18.2
- **jose**: ^5.2.0 → ^6.0.11 (JWT/OAuth2)
- **ulid**: ^2.3.0 → ^2.3.1
- **React peer deps**: ^18.0.0 → ^19.0.0

### Changed — Services
- All 5 services updated: @grpc/grpc-js ^1.14.4, better-sqlite3 ^12.11.1, typescript ^5.8.3
- synctrace: zstd.ts ^0.2.1 → ^0.2.2

### Changed — Rust Engines (Cargo)
- **Rust edition**: 2021 → 2024 (default since Rust 1.85)
- **Cargo resolver**: 2 → 3
- Added workspace-level `[workspace.lints]` for clippy pedantic linting
- Workspace dependency inheritance for serde, proptest, criterion
- Added `rust-version = "1.85"` MSRV

### Changed — CI/CD Workflows
- **Node.js**: 20.x → 22.x LTS
- **Codecov action**: v4 → v5
- Added Rust caching to setup job

### Changed — ESLint
- Migrated from legacy `.eslintrc.json` to ESLint 9 flat config (`eslint.config.mjs`)
- Uses `typescript-eslint` and `@nx/eslint-plugin`

---

*Titan Production Suite — Built for the next decade of print & cut production.*
