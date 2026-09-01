# Engine ABI Matrix

This document maps the production ABI surface for every engine in the
Titan Next-Gen architecture. Use it to choose the right binding for a
given consumer (C/C++, Rust, Node/Electron, Python, …).

The single source of truth for any one ABI is the header or the crate
manifest referenced in the table below; this matrix is the index.

## 1. ABI surfaces at a glance

| Engine / Component | Crate / Library | ABI surface | Consumer | Header / Manifest |
|--------------------|-----------------|-------------|----------|-------------------|
| `titan-engine-bridge` | `engines/titan-engine-bridge` (`cdylib`) | **N-API** (Node add-on) | Electron, Node.js | `engines/titan-engine-bridge/Cargo.toml` |
| `titancolor` | `engines/titancolor` (`cdylib`) | Rust API (re-export shim) | `titan-engine-bridge` (static `rlib` link) | `engines/titancolor/src/lib.rs` |
| `titankernel` | `engines/titankernel` (`cdylib`) | Rust API | `titan-engine-bridge` | `engines/titankernel/src/lib.rs` |
| `plotvision-engine` | `engines/plotvision-engine` (`cdylib`) | Rust API | `titan-engine-bridge` | `engines/plotvision-engine/src/lib.rs` |
| `titan-rip` | `engines/titan-rip` (`cdylib`) | Rust API | `titan-engine-bridge` | `engines/titan-rip/src/lib.rs` |
| `titanboolean` | `engines/titanboolean` (`cdylib`) | Rust API | `titan-engine-bridge` | `engines/titanboolean/src/lib.rs` |
| `titangeometry` | `engines/titangeometry` (`cdylib`) | Rust API | `titan-engine-bridge` | `engines/titangeometry/src/lib.rs` |
| `titanoffset` | `engines/titanoffset` (`cdylib`) | Rust API | `titan-engine-bridge` | `engines/titanoffset/src/lib.rs` |
| `truepath-engine` | `engines/truepath-engine` (`cdylib`) | Rust API | `titan-engine-bridge` | `engines/truepath-engine/src/lib.rs` |
| `nest-engine` | `engines/nest-engine` (`cdylib`) | Rust API | `titan-engine-bridge` | `engines/nest-engine/src/lib.rs` |
| `titanrippen` (C++) | `engines/titanrippen` (CMake) | **C-FFI** (`c_api.h`) | Rust (titankernel, titan-printsync) and external C/C++ | `engines/titanrippen/include/titanrippen/c_api.h` |
| `titanrippen` (C++) | same | C++ template/generic | In-tree C++ consumers | `engines/titanrippen/include/titanrippen/screening.hpp` |
| `motion-hal` | `libs/motion-hal` (`cdylib`) | Rust API | Workspace crates | `libs/motion-hal/src/lib.rs` |

> Most engine `cdylib`s are small **re-export shims** (~10 KB) — the
> substantive code is statically linked into their `rlib` consumers. The
> only large `cdylib` is `titan_engine_bridge.dll` (≈4.3 MB) which
> bundles all engine `rlib`s into the single Node add-on.

## 2. Choosing an ABI

- **Electron / Node.js** → load `titan_engine_bridge.dll` via `require()`.
  All engine functions are exposed as `#[napi]` JS-callable functions.
  See `engines/titan-engine-bridge/src/lib.rs` for the full function list
  and the N-API typing surface.

- **C / C++ external tooling** → link `titanrippen.dll` directly via
  `c_api.h`. This is the only plain-C ABI in the system. See
  `docs/api/titanrippen-abi.md` for the full reference.

- **Rust crate consumer** → depend on the engine crate via Cargo. The
  Rust API of every engine is its public `pub` surface in
  `engines/*/src/lib.rs` and `libs/*/src/lib.rs`. Internal
  cross-engine consumption flows through the workspace `Cargo.toml`
  members.

- **C++ in-tree** → include the C++ headers in
  `engines/titanrippen/include/titanrippen/`. They wrap the C-FFI with
  RAII handles and typed buffers.

## 3. The `titan-engine-bridge` N-API surface

The bridge is the **canonical integration surface** for the production
Electron UI. Every `#[napi]` function in
`engines/titan-engine-bridge/src/lib.rs` is a JS-callable function. The
bridge ships JSON-shaped return values (via `serde_json::Value`) so the
UI renders structured payloads without bespoke decoding on the JS side.

The bridge currently exposes (non-exhaustive, in module order):

- Detection / homography helpers (`detect_marks`, `apply_homography`).
- The `NativeVisionEngine` class (`new`, `process_frame`).
- RIP pre-flight validation, screening selection
  (`auto_screen_decision`), machine profile access
  (`get_machine_profile`), the router channel/physical-buffer
  pipeline.
- **Titan Resolution Matrix** (added with this integration):
  - `get_titan_profiles()` → `{ profiles: EngineProfile[] }`
  - `resolve_titan_profile(name)` → `{ profile, config, renderPlan,
    metadataJson, rationale }`
  - `titan_vsdt_ladder(name, rho)` → `{ profile, ladderPL, density,
    levelIndex, dropPL }`

The TypeScript mirror in
`apps/titan-launcher/src/shared/titanResolution.ts` produces payloads
with the same shape and a behavioral test
(`titanResolution.test.ts`, 13/13 passing) confirms it matches the
underlying Rust `resolution_matrix` invariants.

## 4. ABI guarantees

- **C-FFI (`c_api.h`)** — stable across patch releases. Adding a new
  function is a minor version bump; changing the signature of an
  existing function is a major version bump.
- **N-API bridge** — stable across Node.js LTS lines (Node-API ABI
  version 8+). The set of `#[napi]` functions is the contract; new
  functions may be added without a major bump.
- **Rust crate API** — semver (`0.x.y`) per crate. The workspace
  collectively evolves atomically; consumers should pin to a commit.
- **C++ headers** — ABI-compatible with the C-FFI underneath. The
  template wrappers are header-only and do not impose their own ABI.

## 5. Packaging surface

See `docs/architecture/release-artifacts.md` for the full artifact
catalog. The ABI matrix above tells you which artifact to ship for a
given consumer:

- C/C++ consumer → `titanrippen.dll` (+ `titanrippen.lib` for MSVC
  linkers).
- Node/Electron consumer → `titan_engine_bridge.dll`.
- Rust consumer → source tree (workspace crate dependency).
