# TitanMonorepo — Full Repository Audit (2026-09)

Status: **Baseline** — authoritative snapshot of the repository as of commit `fb83a6c` (2026-09-07, branch `main`, 109 commits).

This audit is a claims-vs-reality survey: what exists, what is actually implemented, what is stubbed, and where documentation and code disagree. It is the baseline against which subsequent remediation is measured.

---

## 1. Repository snapshot

| Item | Value |
|---|---|
| Path | `C:\Users\Dell\Downloads\TitanMonorepo` |
| Branch | `main` (109 commits, single author) |
| Package manager | pnpm workspace (9.15.4 local, pnpm 11 in CI) |
| Orchestration | Nx 23.1.1 (61 projects) — split-brain with direct pnpm/Cargo, see §3 |
| TypeScript | 5.8.3 (pin in `pnpm-workspace.yaml`) |
| Rust | Workspace, edition 2024, `rust-version` 1.96, CI toolchain 1.97 |
| Node | 24.14.0 |

### Top-level layout

```
app s /            16 Electron/Expo/Express web apps
services/          13 backend services (12 have package.json)
engines/           16 Rust crates + 1 C++ reference engine (titanrippen)
libs/              8 shared libraries
authorities/       5 pre-press "authority" validators
sdk/               js (interface-only) + cpp (header-only driver SDK)
tests/             3 suites: e2e (cypress), integration, hardware (gated)
proto/             5 gRPC .proto files → ts-proto generated clients
scripts/           build / dev / release automation
tools/             vendored protoc.exe + EAS post-install hook
docs/              32 markdown files (architecture/api/adr/guides)
.github/           8 workflows (+ dependabot)
```

### Path aliases (`tsconfig.base.json`)

`@titan/common`, `@titan/database`, `@titan/networking`, `@titan/ui`, `@titan/certification`, `@titan/framework`, `@titan/motion-hal`, `@titan/mobilesync-shared` (+ `/*` subpaths). Native binaries are loaded exclusively through `@titan/engine-bridge` (`engines/titan-engine-bridge/index.node`, ~105 N-API exports).

---

## 2. Engines (`engines/`)

| Crate | Implements | Verdict | Tests |
|---|---|---|---|
| titangeometry | Bezier flatten, path ops, bounding, hull, tiling | Real | 71 |
| titanoffset | Edge-intersection offset, miter/round, stroke→fill, proptests | Real | 12+2 |
| truepath-engine | 7-step cut-path optimization (perforation, overcut, 2-opt, decel) + HPGL2/GPGL | Real | 107 |
| titan-rip | 3-tier screening (AM supercell, 3 ED variants, VSDT, void-and-cluster, XM hybrid), GCR, BYHX/Hoson wire coders, interlace, head routing | Real (live in printsync) | 122–123 |
| titancolor | CIEDE2000, ΔE76/94/CMC/DIN99, sRGB↔XYZ↔Lab (Bradford), FOGRA density, G7, two-constant Kubelka-Munk, 36-band spectra, Donaldson bispectral | Real (`convert.rs` CMYK↔Lab is a naive stub) | ~203 `#[test]` |
| plotvision-engine | Otsu, blobs, 4-template marks, Sobel+Moore+RDP, homography DLT, radial calibration | Real | 133 |
| nest-engine | Convex NFP, Minkowski, BLF with overlap rejection | Real (`machine_queue` hardcoded `"auto"`) | 34 |
| titan-imagedecode | mmap lazy BigTIFF tile decode | Real | 0 assert tests |
| titankernel | Memory pool + trilinear ICC LUT | GPU = CPU fallback, WGSL shipped untested | 52 |
| motion-hal | C3 quintic SE(3) trajectory, ZV/ZVD shaping | Real; **no project.json** (CI refers to it anyway) | 26 |
| colorvision-server | tonic gRPC over titancolor (generated proto) | Real standalone | 7 |
| simulation-core / telemetry-engine | trivial kinematics / in-memory telemetry | Minimal | 2 each |
| **titanboolean** | Intersect real (Sutherland–Hodgman); **Union/Subtract/Xor are empty `walk_*` stubs** | Broken for overlaps (silently drops) | 14 |
| **ai-engine** | ONNX cut optimization — explicit stub, tests assert the stub | Stub | 3 |
| titanrippen (C++) | Electrostatic/Poisson-disk screening reference; **not wired into production** | Reference only | 18+ |

**Key gaps:** 10/16 crates are substantive. The material functional holes are **titanboolean union/subtract** (overlapping shapes silently return nothing via `boolean_operation`) and **ai-engine**. The committed `index.node` predates the screening exports; runtime falls back to pure-JS where the addon lacks symbols.

---

## 3. Monorepo governance — the split-brain

```
docs/architecture/{monorepo,ci-cd}.md  +  development-status.md:
    "the Nx graph is INCOMPATIBLE with TypeScript 7 —
     pnpm/Jest/ESLint/Cargo are the source of truth"

pnpm-workspace.yaml                    → pins @nx/js + typescript ~5.8.3
.husky/pre-commit + ci.yml + 23 READMEs → still invoke `pnpm nx …`
nx.json                                → nxCloudAccessToken: "" (Nx Cloud wired in CI only)
```

Everything nominal runs through direct pnpm/Cargo/Jest; the Nx "affected" machinery is best-effort. Run commands via project.json targets only where the target is known-good.

---

## 4. Apps & UI audit (all 16)

### Tier A — Real product (real UI + engine integration)

**titan-plotsync ("Design")** — deepest app. `DesignStudio.tsx` (486 lines) + InteractiveCanvas, rulers, contour control, NestingOptimizer/RegistrationMarks dialogs, cutter setup, plotter preview; main process loads the Rust bridge (boolean/offset/nesting/contour), serialport hardware driver, artwork import w/ 100 MB cap.
*Stubs:* PDF/PNG export (`document.ts:214,219`); nesting `approximate:true` when no bridge; path fallbacks.

**titan-printsync ("PrintSync")** — matching depth. Hub dashboard (News/Store/Tutorials panels are hardcoded arrays) + single `'rip'` workspace; RIP pipeline with tile-decode worker pool, sharp fallback, ICC parser, calibration suite (CalibrationTool, NozzleGrid, SequencerBar, SpectralGamutView, InkOptimizerPanel), PrepressScreeningPanel, TruePathPanel, BYHX/Hoson TCP spooler.
*Stubs:* `spooler:list-printers` falls back to 3 hardcoded printers (`main/index.ts:941`); daemon bridge returns zeros; hub panels static.

**titan-launcher** — auth-driven launch hub (OAuth2 PKCE, keytar, `titan://` deep links, 10-app child-process launcher, engine profile IPC).
*Stubs:* nav has only `home` (product grid) + `screening` render; `recent/cloud/settings` dead. Real `titanResolution.ts` + tests.

**titan-installer** — real 9-step wizard, license activation, component selection. Nx `src/index.ts` is a placeholder; the real entry is electron-vite main.

**titan-fontsync** — real 4-screen font manager (Library/Active/Missing/Sync), TTF scanning via fontsrv. `MissingView` Analyze calls `getLibrary()` only (dialog stub comment).

**titan-updater** — real auto-update client (delta patches, signature verify, staged rollout, rollback).

**titan-cloudsync** — Express 5 + JWT: real jobs/devices/webhooks + Shopify/WooCommerce handlers; defaults are dev-grade (`JWT_SECRET=dev-secret`).

**titan-webportal** — Express 5 + vanilla SPA; all **mock data** (87 jobs / 10 devices seeded), no DB.

**titan-production-manager** — Express 5 + WebSocket; in-memory seeded inventory (`randomBetween(15,300)` substrate stock), `PORT=3001`.

### Tier B — Simulated front-ends

**titan-mobilesync** (Electron) — 4-tab UI (devices/printers/jobs/settings) but all **simulated**: `simulateDiscovery()`, `simulatePrinters()` hardcode iPad Pro/iPhone/Samsung + HP Latex/Roland TrueVIS/Graphtec.

**titan-mobilesync-android / ios** — thin RN bootstraps; **zero `src/` files**; all real UI lives in `libs/mobilesync-shared` (3-tab: JobQueue, Devices, Reports). FCM/APNs are TODOs; API base `https://api.titan.local`.

### Tier C — Templates/stunts

**titan-admin, titan-web, titan-workflow** — byte-identical 123-line splash screens; only accent/emoji/phase-badge differ; IPC is `app:version` / fake `service:health` (port-map lookup only).

**titan-mobile-sync** (Expo) — **stock Nx starter template** ("Welcome TitanMobileSync 👋"); unused AR sources (`ARScanScreen`, `ARCameraScreen`, `webrtcStreamer`) not imported anywhere.

**Tests across apps:** only **2 real test files** exist repo-wide in apps: launcher `titanResolution.test.ts` (12) and plotsync `toolpath-export.test.ts` (4 suites). 12 apps carry jest configs that are effectively `passWithNoTests`.

---

## 5. Services (`services/`)

| Service | Verdict | Notes |
|---|---|---|
| cert-srv | COMPLETE | Real ECDSA-P256 CA, floating seats, revocations, hash-chained audit ledger; gRPC `createInsecure()` (no TLS) |
| colorvision | COMPLETE | Real spectral tables, ΔE2000, metamerism, ISCC-NBS; ICC profile manager local-only |
| synctrace | COMPLETE | Real SQLite(WAL) log ingest + retention + WS tail; zstd "accepted but unused" |
| plotvision | COMPLETE (algos) | Real CV in TS; **Dockerfile wrong port** (50100 vs 50054); tests re-implement copies instead of testing exports |
| devicesync | PARTIAL | Real TCP print server + BYHX 16-byte framing; **drivers simulated**; `windows_spooler.cc` never compiled |
| production-intel | PARTIAL | Real analytics math on **100% synthetic seeded data** (mulberry32); README's "ML/ClickHouse/PyTorch" is fictional; zero deps declared while importing grpc |
| truepath | PARTIAL | Real path math; `binary` silently = HPGL2; optimizer decorative; **Docker port 50080 ≠ 50053**; copy-tests |
| fontsrv | PARTIAL | Real TTF scanner/server; **FontAnalyzer is a stub** (tests assert stub); **Docker port 50090 ≠ 50056** |
| updater | PARTIAL | Real REST (releases/rollouts) over in-memory demo store, fake signing key, **rollback threshold bug** (`errorRate>5` never true), **no auth** |
| titandaemon | PARTIAL | Excellent orchestration (watchdog, cron, named-pipe IPC, hot-folder quarantine, CRDT collaboration, priority spooler) but **engine/hardware layer simulated**; `better-sqlite3` unused; IPC unauthenticated; **50071 collides with synctrace** |
| titanflow | BROKEN | Real SQLite JobQueue + FluidCostSync, but step executor is a **noop** → every job dies at first step; rules never loaded |
| erp-bridge | STUB | 15s `simulateTelemetry`; never starts a server; **no package.json, no Dockerfile** |
| macro-engine | STUB | Dummy `MacroRecorder`; no server; no test target; no Dockerfile |

**Systemic:** every gRPC server = `createInsecure()` binding `0.0.0.0`, no TLS/mTLS anywhere; IPC pipe and updater admin endpoints unauthenticated; 3 Dockerfiles have wrong EXPOSE/HEALTHCHECK ports; `start:all` starts two services fighting over 50071.

---

## 6. Libs / SDK / Authorities / Tests

- **libs/common** — engine-bridge typed N-API wrapper; `kernel` namespace is a hardcoded all-zeros stub ("CPU Fallback").
- **libs/database** — real Drizzle schemas + inline DDL + migrations; `src/migrations` and `repositories` **empty**.
- **libs/networking** — real gRPC clients (4 generated protos re-exported), REST, WS, OAuth2 PKCE auth; `protocols.ts` re-export **omits devicesync**.
- **libs/ui** — 17 components + design tokens; **no `.stories.tsx`** (Storybook build exists but no stories); zero tests.
- **libs/motion-hal** — 22 modules + 16 colocated tests; **no project.json**.
- **libs/certification** — G7/Fogra/SWOP grading; `main: dist/index.js` but build is `tsc --noEmit`.
- **Authorities (5)** — all real validators (ICC parsing, geometry, fonts, driver signature RSA-SHA256, import scanners); **0 tests**.
- **sdk/js** — **interfaces only**, no `createTitanClient`; 371-line README documents APIs that don't exist; used nowhere.
- **sdk/cpp** — single header + empty `src/`.
- **tests** — integration `phase1-smoke` real (33 pass); hardware has 1 file w/ `expect(true).toBe(true)` placeholders (promises 5 devices); e2e cypress 2 specs, login injects dev token; `test` target stubbed.
- Marker hygiene is excellent: 1 TODO in all of libs/sdk.

---

## 7. CI/CD

8 workflows: `ci.yml` (affected build/test/lint/typecheck), `hardware.yml` (weekly, gated `TITAN_LAB=true`), `release.yml` + `desktop-release.yml` (overlapping Electron releases on `v*` tags), `mobile-release.yml` (EAS), `storybook.yml`, `security.yml` (audit+CodeQL), `performance-gates.yml`.

**Issues:**
- `performance-gates.yml` ends `|| true` → can never fail.
- `ci.yml` **has no `cargo test` job**.
- `desktop-release.yml` references a `build:native` target **no project.json defines**.
- `.github/workflows/README.md` documents a nonexistent `integration.yml`; no `develop` branch exists.
- Remote caching wired via `NX_CLOUD_ACCESS_TOKEN` secret (CI only; user must set the GitHub secret).

---

## 8. Documentation health (83 .md files)

Status types: ACCURATE ~35%, PARTLY ACCURATE ~45%, ASPIRATIONAL ~12%, OUTDATED/PLACEHOLDER ~8% (+1 corrupted).

Most important issues:

1. `apps/titan-launcher/README.md` is **corrupted on disk** — the App Hub line is a truncated blob; the remainder is the TitanDaemon README pasted in.
2. **Ghost documentation:** `sdk/js/README.md` + `docs/api/sdk-js.md` fully document `createTitanClient()`/`TitanClient` that **do not exist** in source.
3. **Mobile READMEs describe a product the apps don't contain** — iOS/Android have zero `src/`; the "complete MobileSync" roadmap claim is contradicted by empty shells.
4. **Governance contradiction:** 23 `.md` files say `pnpm nx …` while 3 authoritative docs declare Nx broken (TS7) and pnpm the source of truth; engine READMEs say Rust 1.97+ while workspace pins 1.96.
5. **`production-intel` README** markets ML/ClickHouse/PyTorch; actual code is a deterministic in-memory PRNG demo with **zero declared dependencies**.
6. `docs/architecture/README.md` links a nonexistent `engines.md`; `COMPETITIVE_ADVANTAGE.md`/`RELEASE_SUMMARY.md` make unsupported performance claims; `SECURITY.md` claims TLS 1.3/OAuth2/AES-256 with only partial evidence.

---

## 9. What's done vs NOT done (condensed)

| Area | Actually done | Not done / blocked |
|---|---|---|
| Geometry/offset/truepath/RIP/color/vision/nest engines | Fully implemented Rust + tests | titanboolean overlap ops; ai-engine; CMYK↔Lab accuracy |
| Print/Plot Electron apps | Deep real UI + bridge + TCP spooler | PDF/PNG export; hardcoded hub data; stale `index.node` active fallback |
| Launcher | Auth + launch hub real | `recent/cloud/settings` nav dead; Nx no-op entry |
| Services | cert-srv/colorvision/synctrace/plotvision real; daemon orchestration strong | titanflow executor; erp-bridge; macro-engine; auth/TLS everywhere; 50071 conflict; 3 Docker ports |
| Mobile | Shared RN screen library real | 4 app shells empty/simulated; FCM/APNs; Expo app = starter template |
| Infrastructure libs | networking, authorities, motion-hal, common real | database migrations; certification packaging; UI stories/tests; sdk/js phantom; e2e/hardware tests placeholder |
| CI | Full affected pipeline + release/signing | no cargo test job; performance gate inert; `build:native` target missing; docs drift |

---

## 10. Fixes already applied during the audit pass

| Commit | Scope |
|---|---|
| `4d4082c` | fix(monorepo): prepress rasterizer, device-sync typecheck + build blockers (137 files, +1219/−2344) |
| `63c64e3` | refactor(rust): `std::hint::black_box` in engine benches (3 crates) |
| `fb83a6c` | ci(github): Nx Cloud remote caching across 5 workflows |

Also landed during audit verification: titan-launcher suite moved off `node:test` (jest globals, 13 tests), jose ESM `transformIgnorePatterns` for integration + cert-srv suites, titan-plotsync test target switched from broken vitest to jest, created `libs/mobilesync-shared/jest.config.ts`, gated `tests-hardware` behind `tests/hardware/run-if-lab.mjs`, `eslint.config.mjs` ignores `storybook-static`.

---

## 11. Top priorities (recommended order)

1. **titanboolean overlap ops** — silent data loss on overlapping shapes.
2. **titanflow step executor** — the workflow engine can't run any job.
3. **Transport security** — replace every `createInsecure()` gRPC with TLS/static auth; auth updater admin + IPC pipe.
4. **Port/Docker leaks** — 50071 collision (synctrace vs titandaemon); truepath/fontsrv/plotvision Docker HEALTHCHECK.
5. **"Two Electron shells for one release"** — reconcile `release.yml` + `desktop-release.yml`; fix `build:native` target and CI `cargo test`.
6. **Docs truth-pass** — fix corrupted launcher README, delete ghost SDK API docs (or implement), align "Rust 1.97/TS7" claims, remove the mythical `integration.yml`.

---

*This document is a baseline snapshot, not a guarantee. Re-run the surveys in §2–§8 after any remediation to keep it honest. Mark a section `[updated YYYY-MM]` when it changes.*