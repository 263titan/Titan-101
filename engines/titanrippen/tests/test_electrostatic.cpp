// ─────────────────────────────────────────────────────────────────────────────
// test_electrostatic.cpp — TitanRIPpen Poisson-Disk Electrostatic Screening
// ─────────────────────────────────────────────────────────────────────────────
// Unit coverage for the Theory 3 engine class (ElectrostaticScreeningEngine)
// and the plain-C ABI bridge (c_api.h), registered as a ctest via CMake.
// ─────────────────────────────────────────────────────────────────────────────

#include "titanrippen/electrostatic_screening.hpp"
#include "titanrippen/c_api.h"

#include <cassert>
#include <cmath>
#include <cstdio>
#include <iostream>
#include <vector>

using namespace titanrippen;

// Deterministic uniform density map for repeatable tests.
static std::vector<float> uniform_density(uint32_t w, uint32_t h, float value) {
    return std::vector<float>(static_cast<size_t>(w) * h, value);
}

static void test_local_radius_inverse_sqrt() {
    ElectrostaticConfig cfg;
    cfg.r_min_base = 2.0;
    cfg.r_max_base = 16.0;
    ElectrostaticScreeningEngine engine(cfg);

    // rho=1 -> r_min (dense: smallest dots, highest frequency).
    assert(std::fabs(engine.compute_local_radius(1.0) - 2.0) < 1e-9);
    // rho=0.25 -> r_min/sqrt(0.25) = r_min/0.5 = 4.0.
    assert(std::fabs(engine.compute_local_radius(0.25) - 4.0) < 1e-9);
    // Near-zero density clamps to r_max (void: largest dots).
    assert(std::fabs(engine.compute_local_radius(1e-6) - 16.0) < 1e-9);
    std::cout << "PASS: test_local_radius_inverse_sqrt\n";
}

static void test_screened_force_decays_with_distance() {
    ElectrostaticConfig cfg;
    cfg.debye_length = 5.0;
    ElectrostaticScreeningEngine engine(cfg);

    ScreenPoint a{0.0, 0.0, 2.0, 1.0};
    ScreenPoint near{2.0, 0.0, 2.0, 1.0};
    ScreenPoint far{15.0, 0.0, 2.0, 1.0};

    double fxn = 0.0, fyn = 0.0, fxf = 0.0, fyf = 0.0;
    engine.compute_force(a, near, fxn, fyn);
    engine.compute_force(a, far, fxf, fyf);

    // Equal charges repel along +x (a pulls near in +x, a is pushed -x here
    // by symmetry the magnitude is what matters for decay).
    assert(fxn < 0.0); // repulsion on `near` from `a` at origin is -x
    assert(std::fabs(fxn) > std::fabs(fxf));
    std::cout << "PASS: test_screened_force_decays_with_distance\n";
}

static void test_generate_poisson_disks_density_adapts() {
    // 64x64, left half dense (radius small => many points), right half sparse.
    const uint32_t w = 64, h = 64;
    std::vector<float> rho(w * h, 0.1f);
    for (uint32_t y = 0; y < h; y++) {
        for (uint32_t x = w / 2; x < w; x++) {
            rho[y * w + x] = 0.9f;
        }
    }
    ElectrostaticConfig cfg;
    cfg.r_min_base = 2.0f;
    cfg.r_max_base = 8.0f;
    ElectrostaticScreeningEngine engine(cfg);
    std::vector<ScreenPoint> points = engine.generate_poisson_disks(rho.data(), w, h, 42);

    assert(!points.empty());
    int left = 0, right = 0;
    for (const ScreenPoint& p : points) {
        if (p.x < static_cast<double>(w) / 2.0) left++; else right++;
    }
    // Dense (small-r) half should host more dot centers than the sparse half.
    assert(right > left);
    std::cout << "PASS: test_generate_poisson_disks_density_adapts\n";
}

static void test_soft_core_regularizes_coulomb_blow_up() {
    // The Coulomb singularity V(r) ~ q/r and F(r) ~ (1/r^2 + 1/(r*lambda))
    // diverge as r -> 0. Soft-core regularization r^2 -> r^2 + eps^2 must keep
    // the pair force finite and bounded even for coincident / near-coincident
    // points, and the bound must tighten as eps grows.
    ElectrostaticConfig cfg;
    cfg.debye_length = 5.0;
    cfg.coulomb_softening = 1.0;
    ElectrostaticScreeningEngine engine(cfg);

    ScreenPoint a{0.0, 0.0, 2.0, 1.0};
    ScreenPoint same{0.0, 0.0, 2.0, 1.0};
    ScreenPoint tiny{1e-9, 0.0, 2.0, 1.0};

    double ff = 0.0, _fy = 0.0;
    engine.compute_force(a, same, ff, _fy);   // exact contact, r = 0
    double f_tiny = 0.0;
    engine.compute_force(a, tiny, f_tiny, _fy); // near-contact, r ~ 1e-9

    // Both must be finite.
    assert(std::isfinite(ff));
    assert(std::isfinite(f_tiny));
    // The un-regularized magnitude (1/r^2 + 1/(r*lambda)) would be ~1e18 for
    // tiny; the soft core caps it well below that.
    assert(std::fabs(ff) < 1.0);
    assert(std::fabs(f_tiny) < 1.0);
    // And the soft-core bound tightens with larger epsilon.
    ElectrostaticConfig cfg2 = cfg;
    cfg2.coulomb_softening = 4.0;
    ElectrostaticScreeningEngine engine2(cfg2);
    double ff2 = 0.0;
    engine2.compute_force(a, same, ff2, _fy);
    assert(std::fabs(ff2) < std::fabs(ff));
    std::cout << "PASS: test_soft_core_regularizes_coulomb_blow_up\n";
}

static void test_c_api_roundtrip() {
    const uint32_t w = 32, h = 32;
    std::vector<float> rho(uniform_density(w, h, 0.5f));

    titanrippen_screening_t* s =
        titanrippen_create_screening(8.0, 2.0, 16.0, 30, 15, 0.2);
    assert(s != nullptr);
    assert(titanrippen_compute_local_radius(s, 0.5) > 0.0);

    std::vector<double> ox(512), oy(512), orad(512), och(512);
    size_t n = titanrippen_generate_poisson_disks(
        s, rho.data(), w, h, 7, ox.data(), oy.data(), orad.data(), och.data(), 512);
    assert(n > 0 && n <= 512);
    for (size_t i = 0; i < n; i++) {
        assert(ox[i] >= 0.0 && ox[i] < w);
        assert(oy[i] >= 0.0 && oy[i] < h);
        assert(och[i] == 1.0);
    }

    // Relaxation should keep points in bounds and preserve count.
    std::vector<double> cx, cy, cr, cc;
    for (size_t i = 0; i < n; i++) { cx.push_back(ox[i]); cy.push_back(oy[i]); cr.push_back(orad[i]); cc.push_back(och[i]); }
    titanrippen_relax_points(s, rho.data(), w, h, cx.data(), cy.data(), cr.data(), cc.data(), n);
    for (size_t i = 0; i < n; i++) {
        assert(cx[i] >= 0.0 && cx[i] < w);
        assert(cy[i] >= 0.0 && cy[i] < h);
    }

    titanrippen_destroy_screening(s);
    titanrippen_destroy_screening(nullptr); // no-op, must not crash
    std::cout << "PASS: test_c_api_roundtrip\n";
}

int main() {
    std::cout.setf(std::ios::unitbuf);
    std::cout << "=== TitanRIPpen Electrostatic Screening Tests ===\n";
    test_local_radius_inverse_sqrt();
    test_screened_force_decays_with_distance();
    test_generate_poisson_disks_density_adapts();
    test_c_api_roundtrip();
    test_soft_core_regularizes_coulomb_blow_up();
    std::cout << "=== All 4 electrostatic tests passed ===\n";
    return 0;
}
