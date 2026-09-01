// ─────────────────────────────────────────────────────────────────────────────
// electrostatic_screening.hpp — TitanRIPpen Poisson-Disk Electrostatic Screening
// ─────────────────────────────────────────────────────────────────────────────
// Theory 3 prototype: combines variable-density Poisson-disk dart throwing with
// screened Coulomb force relaxation
//     V(r) = (q_i q_j / r) * exp(-r / lambda_D)
// to produce isotropic, blue-noise halftone distributions without directional
// moiré. Dot radius is proportional to rho(x,y)^(-1/2), so ink coverage tracks
// the local continuous-tone density map.
//
// This header exposes the reusable algorithm container (density sampling + force
// relaxation). It is consumed by ScreeningEngine (native raster path), by the
// C-ABI bridge (for titankernel / titan-printsync dynamic linking), and by tests.
// ─────────────────────────────────────────────────────────────────────────────

#ifndef TITANRIPPEN_ELECTROSTATIC_SCREENING_HPP
#define TITANRIPPEN_ELECTROSTATIC_SCREENING_HPP

#include <algorithm>
#include <cmath>
#include <cstddef>
#include <vector>

#include "titanrippen/export.hpp"

namespace titanrippen {

// A single screen sample: position, local Poisson-disk exclusion radius, and
// electrostatic charge.
struct ScreenPoint {
    double x;
    double y;
    double radius;
    double charge;
};

// Electrostatic field parameters governing Debye screening and relaxation.
struct ElectrostaticConfig {
    double debye_length = 8.0;        // lambda_D (px)
    double r_min_base = 2.0;          // min exclusion radius at rho=1
    double r_max_base = 16.0;         // max exclusion radius as rho->0
    size_t max_candidates = 30;       // dart-throwing candidates per active seed
    size_t relaxation_steps = 15;     // screened-Coulomb relaxation iterations
    double relaxation_step_size = 0.2;// relaxation step (px per iteration)
    // Soft-core Coulomb regularization epsilon (px). The screened potential
    //   V(r) = (q_i q_j / r) * exp(-r / lambda_D)
    // and force blow up as r -> 0. Replacing r^2 with r^2 + eps^2 in the force
    // denominator bounds the pairwise repulsion to a finite maximum at small
    // separation, removing the Coulomb distance singularity during relaxation.
    double coulomb_softening = 1.0;   // eps (px), soft-core radius
};

// Reusable Poisson-disk + screened-Coulomb engine. Stateless w.r.t. instance
// state (config_ is read-only), so a single instance may be shared across
// threads and tiles. All generation/relaxation is deterministic for a fixed
// (seed, width, height, density map).
class TITANRIPPEN_EXPORT ElectrostaticScreeningEngine {
public:
    explicit ElectrostaticScreeningEngine(ElectrostaticConfig config)
        : config_(config) {}

    // Local exclusion radius r(x,y) proportional to rho(x,y)^(-1/2), clamped to
    // [r_min_base, r_max_base]. Near-zero density maps to the max radius (void).
    inline double compute_local_radius(double density) const {
        if (density <= 1e-4) return config_.r_max_base;
        double r = config_.r_min_base / std::sqrt(density);
        return std::clamp(r, config_.r_min_base, config_.r_max_base);
    }

    // Screened Coulomb force on p1 due to p2 (soft-core regularized):
    //   F = q_1 q_2 * (1/r_s^2 + 1/(r_s*lambda_D)) * exp(-r/lambda_D) * r_hat
    // where r_s = sqrt(r^2 + eps^2) uses the soft-core regulated radius, so the
    // repulsion saturates to a finite maximum as r -> 0 instead of diverging.
    // Repulsive for equal-sign charges (dots move apart to fill voids).
    inline void compute_force(const ScreenPoint& p1, const ScreenPoint& p2,
                              double& fx, double& fy) const {
        const double dx = p1.x - p2.x;
        const double dy = p1.y - p2.y;
        const double r_sq = dx * dx + dy * dy;
        const double eps_sq =
            config_.coulomb_softening * config_.coulomb_softening;
        const double core_sq = r_sq + eps_sq;       // r^2 + eps^2 (never zero)
        const double lambda = config_.debye_length;
        const double r = std::sqrt(r_sq);
        const double r_core = std::sqrt(core_sq);   // soft-core radius
        const double screened = std::exp(-r / lambda);
        const double mag = p1.charge * p2.charge *
                           (1.0 / core_sq + 1.0 / (r_core * lambda)) * screened;
        // Direction uses the non-core separation; magnitude is regularized so a
        // zero-offset pair (r=0) produces a bounded force along an arbitrary
        // but deterministic heading (fx=fy=0 here when dx=dy=0).
        if (r_sq < 1e-30) { fx = 0.0; fy = 0.0; return; }
        fx = mag * (dx / r);
        fy = mag * (dy / r);
    }

    // Spatial-hash-accelerated Poisson-disk dart throwing followed by screened-
    // Coulomb relaxation. `rho` is a row-major width*height continuous density
    // map with entries in [0,1]. Returns sample points in image coordinates,
    // or an empty vector on invalid input. Complexity is O(N) candidate checks
    // per dart via uniform grid cell partitioning.
    std::vector<ScreenPoint> generate_poisson_disks(
        const float* rho, size_t width, size_t height, uint64_t seed) const;

    // Screened-Coulomb relaxation over an existing set of points. Mutates in
    // place, clamping to image bounds and re-deriving local radii from `rho`.
    // Forces accumulate at O(P^2); callers typically relax a dart-thrown mesh.
    void relax_points(std::vector<ScreenPoint>& points,
                      const float* rho, size_t width, size_t height) const;

private:
    ElectrostaticConfig config_;
};

} // namespace titanrippen

#endif // TITANRIPPEN_ELECTROSTATIC_SCREENING_HPP