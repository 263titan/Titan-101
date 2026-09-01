# Production Release Artifacts — Titan Next-Gen Architecture

Status: production packaging manifest (Initiative 1 of the production
integration transition). HEAD at the R&D sign-off commit; all builds performed
offline in this repository's CI-equivalent fashion.

This manifest catalogs the release artifacts produced by compiling the five
computational pillars for production. Artifacts are generated on Windows (MSVC
C++ + Rust MSVC toolchain) with zero compiler warnings (C++ `/W4 /WX`, Rust
workspace lints clean).

---

## 1. Toolchain & Reproducibility

- **Host:** Windows x64, PowerShell 5.1.
- **Rust toolchain:** workspace `rust-version = "1.96"`, edition 2024.
- **C++ toolchain:** MSVC 19.44 (VS 2022 BuildTools), C++20, generator Ninja
  (`cmake -G Ninja`), `-DCMAKE_BUILD_TYPE=Release`.
- **Build modes:** `cargo build --release --workspace --offline` for Rust;
  `cmake --build` after configuring with `-DCMAKE_BUILD_TYPE=Release` for C++.

Artifacts are NOT committed to git (build output under `target/` and the
C++ `build-*/` dirs are ignored or ephemeral). This manifest documents what a
release pipeline must collect and ship.

---

## 2. Rust Release Artifacts

Produced under `target/release/` by `cargo build --release --workspace --offline`.

| Artifact | Role | Notes |
|----------|------|-------|
| `titan_engine_bridge.dll` | N-API Node.js native addon | Main integration surface for the Electron Titan Launcher / child apps |
| `titan_engine_bridge.dll.lib` | Import library for the bridge | For C/C++/MSVC link consumers |
| `titan_engine_bridge.pdb` | Debug symbols | Ship to symbol server only |
| `titancolor.dll` (+ `.lib`, `.pdb`) | Spectral & colorimetry cdylib | 36-band spectral, Donaldson matrix, CIEDE2000 |
| `titankernel.dll` (+ lib/pdb) | Riemannian / GPU manifold cdylib | Geodesic evaluator + damped-LM BVP |
| `plotvision_engine.dll` (+ lib/pdb) | Neural vision & wave optics cdylib | Segmentation, choke, PSF deconvolution, resolution matrix |
| `titan_rip.dll` (+ lib/pdb) | RIP cdylib | Raster/RIP entry |
| `titanboolean.dll` (+ lib/pdb) | Boolean geometry cdylib | |
| `titangeometry.dll` (+ lib/pdb) | Geometry cdylib | |
| `titanoffset.dll` (+ lib/pdb) | Offsetting cdylib | |
| `truepath_engine.dll` (+ lib/pdb) | Toolpath cdylib | |
| `nest_engine.dll` (+ lib/pdb) | Nesting cdylib | |
| `colorvision-server.exe` | Camera server binary | |

> Note: the small (≈10 KB) engine `cdylib` DLLs are re-export shims; the
> substantive code is statically linked into their `rlib` consumers (notably
> `titan_engine_bridge.dll`, 4.3 MB). Runtime DLL resolution therefore follows
> the consumer's PATH / application-directory.

---

## 3. C++ Release Artifacts (titanrippen)

Produced by a Release CMake build of `engines/titanrippen`:

| Artifact | Role | Notes |
|----------|------|------|
| `titanrippen.dll` (≈124 KB) | Native C++ screening/shared lib | `add_library(titanrippen SHARED)`, C++20, `/W4 /WX` clean |
| `titanrippen.lib` | Import library | MSVC import lib for the DLL |
| `tests/titanrippen_*.exe` | ctest test executables | 3 suites, all pass in Release |

Verified in Release: `ctest` 3/3 green (rip engine, screening, electrostatic).
Test executables require `titanrippen.dll` on their search path (copied beside
the test exes for local verification).

---

## 4. Exposure Surface Summary

- **Node.js / TS:** `titan_engine_bridge.dll` (N-API), consumable via
  `require()` in the Electron main process.
- **C / C++ / Rust-ABI:** `titanrippen.dll` via the plain-C header
  `engines/titanrippen/include/titanrippen/c_api.h` (see
  `docs/api/titanrippen-abi.md` for the full ABI reference).

---

## 5. Packaging Checklist for a Release Pipeline

1. Verify both toolchains build with **zero warnings**.
2. Run `cargo test --workspace --release --offline` (all 26 binaries)
   — or at minimum the four pillar engines + bridge.
3. Run `ctest --test-dir <build-rel>` (3/3).
4. Collect the DLLs from the table above, stage PDBs separately.
5. Ensure `titan_engine_bridge.dll` is resolvable by the Electron main
   process and `titanrippen.dll` by any C tooling.
6. Attach the ABI documentation (`docs/api/titanrippen-abi.md`) and the
   N-API JS typing surface for the launcher bindings.
