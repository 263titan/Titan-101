// ─────────────────────────────────────────────────────────────────────────────
// c_api.cpp — TitanRIPpen plain-C ABI bridge implementation
// ─────────────────────────────────────────────────────────────────────────────

#include "titanrippen/c_api.h"

#include "titanrippen/electrostatic_screening.hpp"

#include <new>
#include <vector>

struct titanrippen_screening {
    explicit titanrippen_screening(titanrippen::ElectrostaticConfig cfg)
        : engine(cfg) {}
    titanrippen::ElectrostaticScreeningEngine engine;
};

extern "C" {

titanrippen_screening_t* titanrippen_create_screening(
    double debye_length,
    double r_min_base,
    double r_max_base,
    size_t max_candidates,
    size_t relaxation_steps,
    double relaxation_step_size) {
    titanrippen::ElectrostaticConfig cfg;
    cfg.debye_length = debye_length;
    cfg.r_min_base = r_min_base;
    cfg.r_max_base = r_max_base;
    cfg.max_candidates = max_candidates;
    cfg.relaxation_steps = relaxation_steps;
    cfg.relaxation_step_size = relaxation_step_size;
    return new (std::nothrow) titanrippen_screening(cfg);
}

void titanrippen_destroy_screening(titanrippen_screening_t* screen) {
    delete screen;
}

double titanrippen_compute_local_radius(const titanrippen_screening_t* screen,
                                        double density) {
    if (!screen) return 0.0;
    return screen->engine.compute_local_radius(density);
}

size_t titanrippen_generate_poisson_disks(
    const titanrippen_screening_t* screen,
    const float* rho,
    size_t width,
    size_t height,
    uint64_t seed,
    double* out_x,
    double* out_y,
    double* out_radius,
    double* out_charge,
    size_t max_points) {
    if (!screen || !rho || !out_x || !out_y || !out_radius || !out_charge ||
        width == 0 || height == 0) {
        return 0;
    }
    const std::vector<titanrippen::ScreenPoint> pts =
        screen->engine.generate_poisson_disks(rho, width, height, seed);
    const size_t n = (pts.size() < max_points) ? pts.size() : max_points;
    for (size_t i = 0; i < n; i++) {
        out_x[i] = pts[i].x;
        out_y[i] = pts[i].y;
        out_radius[i] = pts[i].radius;
        out_charge[i] = pts[i].charge;
    }
    return n;
}

void titanrippen_relax_points(
    const titanrippen_screening_t* screen,
    const float* rho,
    size_t width,
    size_t height,
    double* x,
    double* y,
    double* radius,
    double* charge,
    size_t count) {
    if (!screen || !rho || !x || !y || !radius || !charge || count == 0) return;
    std::vector<titanrippen::ScreenPoint> pts(count);
    for (size_t i = 0; i < count; i++) {
        pts[i] = { x[i], y[i], radius[i], charge[i] };
    }
    screen->engine.relax_points(pts, rho, width, height);
    for (size_t i = 0; i < count; i++) {
        x[i] = pts[i].x;
        y[i] = pts[i].y;
        radius[i] = pts[i].radius;
        charge[i] = pts[i].charge;
    }
}

} // extern "C"