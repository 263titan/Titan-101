// ─────────────────────────────────────────────────────────────────────────────
// electrostatic_screening.cpp — TitanRIPpen Poisson-Disk Electrostatic Screening
// ─────────────────────────────────────────────────────────────────────────────
// Native implementation of the Engine class declared in electrostatic_screening.hpp.
// Poisson-disk sampling uses a uniform spatial hash (cell size = r_min/sqrt(2))
// so candidate conflict checks are constant-time per neighborhood; screened
// Coulomb relaxation then equalizes the mesh so dot centers repel into voids.
// ─────────────────────────────────────────────────────────────────────────────

#include "titanrippen/electrostatic_screening.hpp"

#include <cstdint>
#include <limits>
#include <utility>

namespace titanrippen {

namespace {

// ── Deterministic low-discrepancy RNG (PCG32) ────────────────────────────────
struct Pcg32 {
    uint64_t state = 0x853c49e6748fea9bULL;
    uint64_t inc   = 0xda3e39cb94b95bdbULL;
    explicit Pcg32(uint64_t seed) { state += seed; }
    uint32_t next() {
        uint64_t old = state;
        state = old * 6364136223846793005ULL + (inc | 1);
        uint32_t xorshifted = static_cast<uint32_t>(((old >> 18u) ^ old) >> 27u);
        uint32_t rot = static_cast<uint32_t>(old >> 59u);
        return (xorshifted >> rot) | (xorshifted << ((32u - rot) & 31u));
    }
    double unit() { return static_cast<double>(next()) / 4294967296.0; }
};

// Half-open bounds helper; reads a clamped density sample at continuous coords.
inline double sampleDensity(const float* rho, size_t width, size_t height,
                            double x, double y) {
    size_t ix = static_cast<size_t>(std::floor(x));
    size_t iy = static_cast<size_t>(std::floor(y));
    if (ix >= width) ix = width - 1;
    if (iy >= height) iy = height - 1;
    double v = rho[iy * width + ix];
    return std::min(1.0, std::max(0.0, v));
}

} // namespace

std::vector<ScreenPoint> ElectrostaticScreeningEngine::generate_poisson_disks(
    const float* rho, size_t width, size_t height, uint64_t seed) const {
    std::vector<ScreenPoint> points;
    if (!rho || width == 0 || height == 0) return points;

    const double w = static_cast<double>(width);
    const double h = static_cast<double>(height);

    // Uniform spatial hash: one point max per cell of side r_min/sqrt(2).
    const double cell = config_.r_min_base / std::sqrt(2.0);
    const size_t gw = std::max<size_t>(1, static_cast<size_t>(std::ceil(w / cell)));
    const size_t gh = std::max<size_t>(1, static_cast<size_t>(std::ceil(h / cell)));

    // Grid stores the point index recorded for each cell (-1 = empty).
    std::vector<int> grid(static_cast<size_t>(gw) * gh, -1);
    std::vector<int> active; // live seed indices into `points`

    auto cellOf = [&](double x, double y) -> std::pair<long, long> {
        long gx = static_cast<long>(x / cell);
        long gy = static_cast<long>(y / cell);
        gx = std::max(0L, std::min(static_cast<long>(gw) - 1L, gx));
        gy = std::max(0L, std::min(static_cast<long>(gh) - 1L, gy));
        return {gx, gy};
    };

    Pcg32 rng(seed * 0x9E3779B97F4A7C15ULL + 0x5BD1E995ULL);

    // 1) Seed with a single dart at a deterministic random location.
    {
        const double sx = rng.unit() * w;
        const double sy = rng.unit() * h;
        points.push_back(ScreenPoint{ sx, sy,
                                      compute_local_radius(sampleDensity(rho, width, height, sx, sy)),
                                      1.0 });
        active.push_back(0);
        auto [gx, gy] = cellOf(sx, sy);
        grid[static_cast<size_t>(gy) * gw + static_cast<size_t>(gx)] = 0;
    }

    // 2) Poisson-disk dart throwing over the active list.
    while (!active.empty()) {
        const int pick = static_cast<int>(rng.unit() * static_cast<double>(active.size()));
        const ScreenPoint& cur = points[static_cast<size_t>(active[static_cast<size_t>(pick)])];

        bool accepted = false;
        for (size_t k = 0; k < config_.max_candidates; k++) {
            const double angle = rng.unit() * 2.0 * 3.14159265358979323846;
            const double dist = cur.radius * (1.0 + rng.unit());
            const double cx = cur.x + dist * std::cos(angle);
            const double cy = cur.y + dist * std::sin(angle);
            if (cx < 0.0 || cx >= w || cy < 0.0 || cy >= h) continue;

            const double rhoC = sampleDensity(rho, width, height, cx, cy);
            const double rC = compute_local_radius(rhoC);

            // Neighborhood conflict check against stored points (O(1) cells).
            const long nR = static_cast<long>(std::ceil(rC / cell));
            auto [bcx, bcy] = cellOf(cx, cy);
            bool conflict = false;
            for (long dy = -nR; dy <= nR && !conflict; dy++) {
                for (long dx = -nR; dx <= nR && !conflict; dx++) {
                    const long gx = bcx + dx;
                    const long gy = bcy + dy;
                    if (gx < 0 || gx >= static_cast<long>(gw)) continue;
                    if (gy < 0 || gy >= static_cast<long>(gh)) continue;
                    const int other = grid[static_cast<size_t>(gy) * gw + static_cast<size_t>(gx)];
                    if (other < 0) continue;
                    const ScreenPoint& o = points[static_cast<size_t>(other)];
                    const double odx = cx - o.x;
                    const double ody = cy - o.y;
                    const double minAllowed = (rC + o.radius) * 0.5;
                    if (odx * odx + ody * ody < minAllowed * minAllowed) {
                        conflict = true;
                        break;
                    }
                }
            }
            if (conflict) continue;

            const int newIdx = static_cast<int>(points.size());
            points.push_back(ScreenPoint{ cx, cy, rC, 1.0 });
            active.push_back(newIdx);
            auto [gx2, gy2] = cellOf(cx, cy);
            grid[static_cast<size_t>(gy2) * gw + static_cast<size_t>(gx2)] = newIdx;
            accepted = true;
            break;
        }

        if (!accepted) {
            // Swap-remove from the active list (O(1), order-independent).
            const size_t a = static_cast<size_t>(pick);
            std::swap(active[a], active.back());
            active.pop_back();
        }
    }

    // 3) Screened-Coulomb relaxation of the dot mesh (fills voids evenly).
    relax_points(points, rho, width, height);
    return points;
}

void ElectrostaticScreeningEngine::relax_points(
    std::vector<ScreenPoint>& points,
    const float* rho, size_t width, size_t height) const {
    if (points.empty() || !rho || width == 0 || height == 0) return;
    const double w = static_cast<double>(width);
    const double h = static_cast<double>(height);

    std::vector<std::pair<double, double>> forces(points.size());
    for (size_t iter = 0; iter < config_.relaxation_steps; iter++) {
        std::fill(forces.begin(), forces.end(), std::pair<double, double>{0.0, 0.0});
        for (size_t i = 0; i < points.size(); i++) {
            for (size_t j = i + 1; j < points.size(); j++) {
                double fx, fy;
                compute_force(points[i], points[j], fx, fy);
                forces[i].first  += fx;
                forces[i].second += fy;
                forces[j].first  -= fx;
                forces[j].second -= fy;
            }
        }
        for (size_t i = 0; i < points.size(); i++) {
            points[i].x = std::clamp(points[i].x + forces[i].first * config_.relaxation_step_size,
                                     0.0, w - 1.0);
            points[i].y = std::clamp(points[i].y + forces[i].second * config_.relaxation_step_size,
                                     0.0, h - 1.0);
            points[i].radius = compute_local_radius(
                sampleDensity(rho, width, height, points[i].x, points[i].y));
        }
    }
}

} // namespace titanrippen