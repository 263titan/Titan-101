# TitanRIPpen C-FFI — ABI Reference

> **Plain-C application binary interface** for the `titanrippen` Poisson-disk
> electrostatic screening engine. This is the stable, linkable C ABI consumed
> by Rust crates (e.g. `titankernel`, `titan-printsync`) and external C/C++
> tooling. The header `engines/titanrippen/include/titanrippen/c_api.h` is
> the single source of truth; this document describes its calling convention,
> memory ownership, thread-safety, and link/usage workflow.

The header compiles as both **C99** and **C++** (wrapped in `extern "C"`).
The C++ template/generic interface in `engines/titanrippen/include/titanrippen/screening.hpp`
is layered on top of this C-FFI internally.

## 1. Stability & versioning

- The ABI follows the structure layout of `c_api.h` exactly. The opaque handle
  type `titanrippen_screening_t` is forward-declared only — its size and
  members are not part of the ABI.
- All five exported functions are pure `extern "C"` with C linkage; no
  name mangling.
- Exports use the `TITANRIPPEN_C_API` macro:
  - **Building the DLL (Windows MSVC):** `__declspec(dllexport)` when
    `TITANRIPPEN_EXPORTS` is defined (this is the DLL's own build).
  - **Consuming the DLL (Windows MSVC):** `__declspec(dllimport)`.
  - **Linux / macOS:** `__attribute__((visibility("default")))`.

```c
#include <titanrippen/c_api.h>
```

## 2. The five exported functions

| # | Function | Purpose |
|---|----------|---------|
| 1 | `titanrippen_create_screening` | Allocate an opaque screening engine. |
| 2 | `titanrippen_destroy_screening` | Release a screening engine. |
| 3 | `titanrippen_compute_local_radius` | Local Poisson exclusion radius for a density. |
| 4 | `titanrippen_generate_poisson_disks` | Generate Poisson-disk samples with relaxation. |
| 5 | `titanrippen_relax_points` | Relax an existing point set in place. |

### 2.1 `titanrippen_create_screening`

```c
titanrippen_screening_t* titanrippen_create_screening(
    double debye_length,        // λ_D, µm  (Debye screening length)
    double r_min_base,          // µm       (base exclusion radius at ρ=0)
    double r_max_base,          // µm       (base exclusion radius at ρ=1)
    size_t max_candidates,      //         (Poisson dart-throwing budget)
    size_t relaxation_steps,    //         (gradient-descent iterations)
    double relaxation_step_size //         (gradient step size, µm)
);
```

Allocates a new engine with the given electrostatic configuration. Returns
`NULL` on allocation failure. The handle is the only state shared between
threads; **each thread should own its own engine** (see §4).

### 2.2 `titanrippen_destroy_screening`

```c
void titanrippen_destroy_screening(titanrippen_screening_t* screen);
```

Releases the engine. **Safe to pass `NULL`** (no-op). After this call the
handle is invalid and must not be used.

### 2.3 `titanrippen_compute_local_radius`

```c
double titanrippen_compute_local_radius(
    const titanrippen_screening_t* screen,
    double density  // ρ ∈ [0,1]
);
```

Returns the local Poisson exclusion radius for the given local density `ρ ∈ [0,1]`,
combining the linear `r_min_base → r_max_base` ramp with the Debye-screened
electrostatic term. Returns `0` for a `NULL` handle.

### 2.4 `titanrippen_generate_poisson_disks`

```c
size_t titanrippen_generate_poisson_disks(
    const titanrippen_screening_t* screen,
    const float* rho,         // [in]  width*height row-major density map, ρ ∈ [0,1]
    size_t width,
    size_t height,
    uint64_t seed,            // RNG seed (deterministic for a given input)
    double* out_x,            // [out] caller-allocated, holds ≥ max_points doubles
    double* out_y,            // [out] caller-allocated, holds ≥ max_points doubles
    double* out_radius,       // [out] caller-allocated, holds ≥ max_points doubles
    double* out_charge,       // [out] caller-allocated, holds ≥ max_points doubles
    size_t max_points         // capacity of each output array
);
```

Generates Poisson-disk samples with electrostatic relaxation. `rho` is a
**row-major `width × height` float** density map with entries in `[0,1]`.
The four output buffers are caller-allocated; the function writes up to
`max_points` items. Returns the number of points actually written
(`≤ max_points`), or `0` on error (NULL handle, NULL output pointer, or
zero capacity).

**Memory ownership:** the caller owns all input and output buffers and is
responsible for sizing them.

### 2.5 `titanrippen_relax_points`

```c
void titanrippen_relax_points(
    const titanrippen_screening_t* screen,
    const float* rho,         // [in]  width*height row-major density map
    size_t width,
    size_t height,
    double* x,                // [in,out] count doubles
    double* y,                // [in,out] count doubles
    double* radius,           // [in,out] count doubles
    double* charge,           // [in,out] count doubles
    size_t count
);
```

Relaxes an existing point set under screened-Coulomb repulsion. All four
point arrays are **mutated in place**; the density map is read-only. The
arrays must all hold `count` items.

## 3. Calling convention & data layout

- All scalar arguments are passed by value (`double`, `size_t`, `uint64_t`).
- All pointer arguments are non-null unless explicitly documented otherwise
  (e.g. `titanrippen_destroy_screening` accepts `NULL`).
- Floating-point density is **`float` (IEEE-754 single)** for the density
  map and **`double`** for all geometric outputs. This matches the
  underlying engine and avoids silent precision loss on the dense
  `1440×2880` Ultra-HD map.
- Indexing of `rho` is row-major: `rho[y * width + x]`.
- Output point geometry is in **micrometres** (the same units as
  `r_min_base`, `r_max_base`, `debye_length`).

## 4. Thread-safety

- Each `titanrippen_screening_t*` is **not** thread-safe internally. The
  intended model is **one engine per worker thread**, which is how the
  Rust consumers (titankernel, titan-printsync) and the production
  screenshot service use it.
- The `create` / `destroy` functions are safe to call concurrently from
  different threads as long as the returned handles are not shared.
- `titanrippen_compute_local_radius` is a **read-only** query and may be
  called concurrently on the same handle by multiple readers in the
  common case where the configuration is set once at construction time.

## 5. Build & link

### 5.1 Windows (MSVC, x64)

The Release build produces `titanrippen.dll` and its import library
`titanrippen.lib` under `engines/titanrippen/build-rel/`.

```bat
cmake -G Ninja -S engines/titanrippen -B engines/titanrippen/build-rel ^
      -DCMAKE_BUILD_TYPE=Release
cmake --build engines/titanrippen/build-rel
```

Link a C/C++ consumer against `titanrippen.lib` and place `titanrippen.dll`
on the runtime search path (e.g. next to the consuming executable).

### 5.2 Rust consumer

Rust crates consume the C-FFI directly via `extern "C"` declarations. The
workspace's `titankernel` and `titan-printsync` crates are the canonical
in-tree consumers. A minimal Rust binding looks like:

```rust
// build.rs: tell rustc where to find the import library.
println!("cargo:rustc-link-lib=dylib=titanrippen");

// src/ffi.rs:
extern "C" {
    fn titanrippen_create_screening(
        debye_length: f64, r_min_base: f64, r_max_base: f64,
        max_candidates: usize, relaxation_steps: usize,
        relaxation_step_size: f64,
    ) -> *mut std::ffi::c_void;
    fn titanrippen_destroy_screening(handle: *mut std::ffi::c_void);
    fn titanrippen_generate_poisson_disks(
        handle: *const std::ffi::c_void,
        rho: *const f32, width: usize, height: usize, seed: u64,
        out_x: *mut f64, out_y: *mut f64, out_r: *mut f64, out_q: *mut f64,
        max_points: usize,
    ) -> usize;
    fn titanrippen_relax_points(
        handle: *const std::ffi::c_void,
        rho: *const f32, width: usize, height: usize,
        x: *mut f64, y: *mut f64, r: *mut f64, q: *mut f64, count: usize,
    );
}
```

## 6. Worked example (C)

```c
#include <stdio.h>
#include <stdlib.h>
#include <titanrippen/c_api.h>

int main(void) {
    // 8.82 µm Ultra-HD media pitch, 20 µm Debye length, [6, 14] µm ramp.
    titanrippen_screening_t* s = titanrippen_create_screening(
        /* debye_length */ 20.0,
        /* r_min_base   */  6.0,
        /* r_max_base   */ 14.0,
        /* max_cand     */  30,
        /* relax_steps  */  10,
        /* relax_step   */  0.5);
    if (!s) return 1;

    // 128×128 constant-density test map, ρ=0.5.
    const size_t W = 128, H = 128, N = W * H;
    float* rho = malloc(N * sizeof(float));
    for (size_t i = 0; i < N; ++i) rho[i] = 0.5f;

    const size_t CAP = 4096;
    double *xs = malloc(CAP * sizeof(double));
    double *ys = malloc(CAP * sizeof(double));
    double *rs = malloc(CAP * sizeof(double));
    double *qs = malloc(CAP * sizeof(double));

    size_t written = titanrippen_generate_poisson_disks(
        s, rho, W, H, /* seed */ 42ULL,
        xs, ys, rs, qs, CAP);
    printf("generated %zu Poisson-disk samples\n", written);

    free(xs); free(ys); free(rs); free(qs); free(rho);
    titanrippen_destroy_screening(s);
    return 0;
}
```

## 7. Error reporting

The current C-FFI surface is intentionally minimal and **does not return
rich error codes**. A failure during sample generation is signalled by
returning `0` from `titanrippen_generate_poisson_disks`. Consumers should:

- Treat a return of `0` as an error (no samples were written).
- Validate the engine handle after `create_screening` (must be non-NULL).
- Validate that output buffer capacities are positive before invocation.

A richer error-code variant is tracked as a future ABI addition; the
existing surface remains stable.
