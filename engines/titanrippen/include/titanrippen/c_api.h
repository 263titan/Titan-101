// ─────────────────────────────────────────────────────────────────────────────
// c_api.h — TitanRIPpen plain-C ABI for external (Rust / C) consumers
// ─────────────────────────────────────────────────────────────────────────────
// Exposes the Poisson-disk electrostatic screening engine over an opaque handle
// so Rust crates (titankernel, titan-printsync) can link dynamically against
// titanrippen.dll without C++ name mangling. Layout is explicit and stable.
//
// The DLL export macro is defined here (rather than via export.hpp, which is
// C++) so this header compiles as both C99 and C++.
// ─────────────────────────────────────────────────────────────────────────────

#ifndef TITANRIPPEN_C_API_H
#define TITANRIPPEN_C_API_H

#include <stddef.h>
#include <stdint.h>

#if defined(_WIN32) && defined(TITANRIPPEN_EXPORTS)
#  define TITANRIPPEN_C_API __declspec(dllexport)
#elif defined(_WIN32)
#  define TITANRIPPEN_C_API __declspec(dllimport)
#elif defined(__GNUC__) && __GNUC__ >= 4
#  define TITANRIPPEN_C_API __attribute__((visibility("default")))
#else
#  define TITANRIPPEN_C_API
#endif

#ifdef __cplusplus
extern "C" {
#endif

/* Opaque engine handle. */
typedef struct titanrippen_screening titanrippen_screening_t;

/* Creates a screening engine with the given electrostatic parameters.
   Returns NULL if allocation fails. Callers must destroy with
   titanrippen_destroy_screening. */
TITANRIPPEN_C_API titanrippen_screening_t* titanrippen_create_screening(
    double debye_length,
    double r_min_base,
    double r_max_base,
    size_t max_candidates,
    size_t relaxation_steps,
    double relaxation_step_size);

/* Releases an engine created by titanrippen_create_screening. Safe to pass NULL. */
TITANRIPPEN_C_API void titanrippen_destroy_screening(titanrippen_screening_t* screen);

/* Local Poisson-disk exclusion radius for a density in [0,1]. Returns 0 for a
   NULL handle. */
TITANRIPPEN_C_API double titanrippen_compute_local_radius(
    const titanrippen_screening_t* screen, double density);

/* Generates Poisson-disk samples with electrostatic relaxation into caller-
   provided buffers. `rho` is a row-major width*height float density map with
   entries in [0,1]. Output buffers must hold at least max_points doubles each.
   Returns the number of points written (<= max_points), or 0 on error. */
TITANRIPPEN_C_API size_t titanrippen_generate_poisson_disks(
    const titanrippen_screening_t* screen,
    const float* rho,
    size_t width,
    size_t height,
    uint64_t seed,
    double* out_x,
    double* out_y,
    double* out_radius,
    double* out_charge,
    size_t max_points);

/* Independently relaxes an existing set of points under screened Coulomb
   repulsion. Arrays hold `count` points. Mutates in place. */
TITANRIPPEN_C_API void titanrippen_relax_points(
    const titanrippen_screening_t* screen,
    const float* rho,
    size_t width,
    size_t height,
    double* x,
    double* y,
    double* radius,
    double* charge,
    size_t count);

#ifdef __cplusplus
}
#endif

#endif /* TITANRIPPEN_C_API_H */