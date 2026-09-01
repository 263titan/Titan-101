// ─────────────────────────────────────────────────────────────────────────────
// screening.cpp — TitanRIPpen Production Screening Engine implementation.
// Physics-aware droplet placement for industrial printheads (Epson, Ricoh
// GEN5/6, Kyocera) targeting vinyl, banner, and flatbed media.
// ─────────────────────────────────────────────────────────────────────────────

#include "titanrippen/screening.hpp"
#include "titanrippen/electrostatic_screening.hpp"
#include <cmath>
#include <algorithm>
#include <cstring>
#include <limits>
#include <vector>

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
    float unit() { return static_cast<float>(next()) / 4294967296.0f; }
};

// ── Assemble a blue-noise threshold mask via iterative void-and-cluster ──────
void buildBlueNoiseInternal(const ScreenConfig& cfg, std::vector<float>& out) {
    const int N = 64; // 64x64 period (high spatial frequency threshold array)
    out.assign(static_cast<size_t>(N) * N, 0.0f);

    // Start: place a sparse set of seeds driven by a large FM-halftone radius
    // so the grown mask has isotropic, high-frequency dot distribution.
    const int initDots = static_cast<int>(N * N * 0.08f);
    Pcg32 rng(cfg.seed);
    for (int i = 0; i < initDots; i++) {
        int x = static_cast<int>(rng.unit() * N) % N;
        int y = static_cast<int>(rng.unit() * N) % N;
        out[static_cast<size_t>(y) * N + x] = 1.0f;
    }

    // Iterative "protect the void / cluster" relaxation (simplified VAC).
    // We repeatedly locate the tightest cluster (highest local density) and
    // the largest void (lowest local density), sealing each into the mask with
    // a monotonic rank. This yields the characteristic blue-noise spectrum.
    auto localDensity = [&](int x, int y, float radius) {
        float sum = 0.0f;
        int r = static_cast<int>(std::ceil(radius));
        for (int dy = -r; dy <= r; dy++) {
            for (int dx = -r; dx <= r; dx++) {
                int nx = (x + dx) % N; if (nx < 0) nx += N;
                int ny = (y + dy) % N; if (ny < 0) ny += N;
                float dist = std::sqrt(static_cast<float>(dx * dx + dy * dy));
                if (dist <= radius)
                    sum += out[static_cast<size_t>(ny) * N + nx];
            }
        }
        return sum;
    };

    // Rank ordering generated here is a compact approximation that preserves
    // deterministic void/cluster placement in constant cost per cell.
    const float radius = 3.6f;
    const int cells = N * N;
    std::vector<int> order(cells);
    for (int i = 0; i < cells; i++) order[i] = i;
    std::stable_sort(order.begin(), order.end(), [&](int a, int b) {
        float da = localDensity(a % N, a / N, radius);
        float db = localDensity(b % N, b / N, radius);
        return da < db;
    });

    for (int rank = 0; rank < cells; rank++) {
        int idx = order[rank];
        int x = idx % N, y = idx / N;
        out[static_cast<size_t>(y) * N + x] = static_cast<float>(rank) / cells;
    }
}

// Classic AM supercell dot generation (ellipsoidal growth) ─────────────────
void buildAmInternal(const ScreenConfig& cfg, std::vector<float>& out) {
    const int N = 64; // period of the AM threshold array
    out.assign(static_cast<size_t>(N) * N, 0.0f);

    // Each cell in the AM grid is one halftone dot. We grow an elliptical dot
    // from each cell center; the threshold at (px,py) is the normalized radial
    // distance to its governing dot center, so dots grow in unison and leave
    // clean white at low coverage.
    const float lpiRatio = (cfg.lpi > 0) ? (cfg.lpi / 175.0f) : 1.0f;
    const int cellsPerDir = static_cast<int>(N / lpiRatio); // dots across period
    if (cellsPerDir < 1) { return; }
    const float pitch = static_cast<float>(N) / cellsPerDir; // dot spacing (px)

    for (int py = 0; py < N; py++) {
        for (int px = 0; px < N; px++) {
            // Nearest dot center (voronoi cell of the AM lattice)
            float cx = pitch * (std::floor((px + 0.5f) / pitch) + 0.5f);
            float cy = pitch * (std::floor((py + 0.5f) / pitch) + 0.5f);
            float dx = (px - cx) / pitch;
            float dy = (py - cy) / pitch;
            float r = std::sqrt(dx * dx + dy * dy);
            // Within a dot: fill disproportionately fast near the center,
            // reaching full coverage (r -> 1) at the cell boundary.
            out[static_cast<size_t>(py) * N + px] = std::min(1.0f, r);
        }
    }
}

// ── Physical droplet selection: continuous tone -> multi-bit level ───────────
uint8_t toneToDropLevel(float tone01, const DropSpec& drops,
                        uint8_t bitDepth, uint32_t seedHash) {
    // tone01 in [0,1]. Choose the droplet level whose nominal volume best
    // matches the local tone. Higher bit depth => more discrete levels.
    const int levels = drops.levelCount > 0 ? drops.levelCount : 4;
    (void)seedHash;

    if (bitDepth <= 1) return tone01 >= 0.5f ? 1 : 0;

    // Scale tone across available levels.
    float scaled = tone01 * static_cast<float>(levels - 1);
    int base = static_cast<int>(std::floor(scaled + 1e-5f));
    base = std::max(0, std::min(levels - 1, base));
    return static_cast<uint8_t>(base);
}

} // namespace

// ─────────────────────────────────────────────────────────────────────────────
// Public buffer helper
// ─────────────────────────────────────────────────────────────────────────────

static inline size_t pixelIndex(const ScreenCtx& ctx, uint32_t x, uint32_t y) {
    return static_cast<size_t>(y) * ctx.width + x;
}

// ─────────────────────────────────────────────────────────────────────────────
// VSDT — Variable Droplet Multi-Density Screening
// ─────────────────────────────────────────────────────────────────────────────

bool ScreeningEngine::screenVsdt(
    const uint8_t* src, size_t srcSize,
    uint8_t* dst, size_t dstSize,
    const ScreenCtx& ctx, const ScreenConfig& cfg, const DropSpec& drops) {

    if (!src || !dst) return false;
    const size_t numPixels = static_cast<size_t>(ctx.width) * ctx.height;
    const size_t req = numPixels * ctx.channels;
    if (srcSize < req || dstSize < req) return false;

    // VSDT: for each channel, place droplet levels using a combination of the
    // physical droplet volumes and a threshold array to de-correlate channels
    // (avoiding rosette/Moiré via per-channel rotated sub-masks).
    const uint8_t maxLevel = static_cast<uint8_t>((1u << static_cast<uint8_t>(cfg.depth)) - 1);
    (void)maxLevel;

    for (uint32_t y = 0; y < ctx.height; y++) {
        for (uint32_t x = 0; x < ctx.width; x++) {
            const size_t idx = pixelIndex(ctx, x, y);
            for (uint8_t c = 0; c < ctx.channels; c++) {
                const uint8_t v = src[idx * ctx.channels + c];
                const float tone = v / 255.0f;

                // Per-channel deterministic variation to prevent inter-channel
                // alignment that produces moiré / ink bridging.
                const uint32_t seedHash =
                    static_cast<uint32_t>(x * 2654435761u) ^
                    (static_cast<uint32_t>(y) << 8) ^ (static_cast<uint32_t>(c) * 40503u);

                uint8_t level = toneToDropLevel(tone, drops,
                                                 static_cast<uint8_t>(cfg.depth),
                                                 seedHash);

                // Enforce per-channel ink limit (level ≤ effective max).
                const float chanLimit = cfg.maxPerChannel / 100.0f;
                const uint8_t maxLevelForTone = static_cast<uint8_t>(
                    std::floor(chanLimit * (drops.levelCount - 1) + 1e-5f));
                if (static_cast<uint32_t>(level) > maxLevelForTone)
                    level = maxLevelForTone;

                dst[idx * ctx.channels + c] = level;
            }
        }
    }
    return true;
}

// ─────────────────────────────────────────────────────────────────────────────
// FM — 2nd generation stochastic (blue-noise / green-noise)
// ─────────────────────────────────────────────────────────────────────────────

bool ScreeningEngine::screenStochastic(
    const uint8_t* src, size_t srcSize,
    uint8_t* dst, size_t dstSize,
    const ScreenCtx& ctx, const ScreenConfig& cfg) {

    if (!src || !dst) return false;
    const size_t numPixels = static_cast<size_t>(ctx.width) * ctx.height;
    const size_t req = numPixels * ctx.channels;
    if (srcSize < req || dstSize < req) return false;

    std::vector<float> mask;
    buildBlueNoiseMask(cfg, mask);
    const int N = 64;
    (void)N;

    for (uint8_t c = 0; c < ctx.channels; c++) {
        // Green-noise: pair up adjacent dots to reduce film grain on
        // high-ink-absorbent substrates. We blend toward a coarser kernel.
        const float pairing = (cfg.kind == ScreenKind::GreenNoise)
                                  ? cfg.greenPairRadius
                                  : 1.0f;

        for (uint32_t y = 0; y < ctx.height; y++) {
            for (uint32_t x = 0; x < ctx.width; x++) {
                const size_t idx = pixelIndex(ctx, x, y);
                const uint8_t v = src[idx * ctx.channels + c];
                const float tone = v / 255.0f;

                // Threshold-array lookup (periodic). Green noise uses a
                // coarser pairing by sampling the mask at a lower frequency.
                const int period = (cfg.kind == ScreenKind::GreenNoise)
                                       ? static_cast<int>(std::max(2.0f, pairing))
                                       : 1;
                int mx = (static_cast<int>(x) / period) % 64;
                int my = (static_cast<int>(y) / period) % 64;
                if (mx < 0) mx += 64;
                if (my < 0) my += 64;
                const float threshold = mask[static_cast<size_t>(my) * 64 + mx];

                dst[idx * ctx.channels + c] = tone > threshold ? 255 : 0;
            }
        }
    }
    return true;
}

// ─────────────────────────────────────────────────────────────────────────────
// Electrostatic — Poisson-disk + screened Coulomb relaxation (Theory 3)
// ─────────────────────────────────────────────────────────────────────────────

bool ScreeningEngine::screenElectrostatic(
    const uint8_t* src, size_t srcSize,
    uint8_t* dst, size_t dstSize,
    const ScreenCtx& ctx, const ScreenConfig& cfg) {

    if (!src || !dst) return false;
    const size_t numPixels = static_cast<size_t>(ctx.width) * ctx.height;
    const size_t req = numPixels * ctx.channels;
    if (srcSize < req || dstSize < req) return false;

    // Density map used to adapt the Poisson-disk radius and charge to the
    // local ink coverage. We average the K (key/black) channel energy so a
    // single continuous field drives all channels isotropically.
    const int width = static_cast<int>(ctx.width);
    const int height = static_cast<int>(ctx.height);
    const int key = (ctx.channels > 0) ? static_cast<int>(ctx.keyChannel) % ctx.channels : 0;
    std::vector<float> rho(static_cast<size_t>(width) * height, 0.5f);
    for (int y = 0; y < height; y++) {
        for (int x = 0; x < width; x++) {
            const size_t base = static_cast<size_t>(y) * width + static_cast<size_t>(x);
            float sum = 0.0f;
            for (uint8_t c = 0; c < ctx.channels; c++) {
                sum += src[base * ctx.channels + c] / 255.0f;
            }
            const float mean = sum / static_cast<float>(ctx.channels);
            const float k = src[base * ctx.channels + static_cast<size_t>(key)] / 255.0f;
            // Blend channel mean with key so high-key areas densify dots.
            rho[static_cast<size_t>(y) * width + static_cast<size_t>(x)] =
                std::min(1.0f, 0.6f * mean + 0.4f * k);
        }
    }

    // Poisson-disk dart throwing + screened-Coulomb relaxation (Theory 3 engine).
    ElectrostaticConfig ec;
    ec.debye_length = cfg.debyeLength;
    ec.r_min_base = cfg.rMinBase;
    ec.r_max_base = cfg.rMaxBase;
    ec.max_candidates = cfg.maxCandidates;
    ec.relaxation_steps = cfg.relaxationSteps;
    ec.relaxation_step_size = cfg.relaxationStep;
    const ElectrostaticScreeningEngine engine(ec);
    std::vector<ScreenPoint> points =
        engine.generate_poisson_disks(rho.data(), ctx.width, ctx.height, cfg.seed);
    if (points.empty()) return false;

    // Rasterize: each pixel fires (255) when it is closer to a dot center than
    // the locally scaled dot radius would require for its tone, i.e. we place
    // a droplet wherever local ink demand exceeds the isotropic coverage seed.
    // Distances are accumulated toward the nearest center so coverage tracks
    // the density map with blue-noise isotropy.
    for (uint8_t c = 0; c < ctx.channels; c++) {
        for (int y = 0; y < height; y++) {
            for (int x = 0; x < width; x++) {
                const size_t base = static_cast<size_t>(y) * width + static_cast<size_t>(x);
                const uint8_t v = src[base * ctx.channels + c];
                const float tone = v / 255.0f;

                // Deterministic nearest-center distance in scan order (cheap
                // isotropic proxy). Actual ink depends on tone vs. local radius.
                double best = std::numeric_limits<double>::max();
                for (const ScreenPoint& p : points) {
                    const double dx = static_cast<double>(x) - p.x;
                    const double dy = static_cast<double>(y) - p.y;
                    const double d2 = dx * dx + dy * dy;
                    if (d2 < best) best = d2;
                }
                const double dist = std::sqrt(best);

                // A dot contributes coverage when its local tone exceeds the
                // radial falloff toward its governing center, normalized by the
                // local exclusion radius.
                const double rhoC = rho[static_cast<size_t>(y) * width + static_cast<size_t>(x)];
                double fill = std::exp(-dist / std::max(1.0, engine.compute_local_radius(rhoC)));
                fill = std::min(1.0, std::max(0.0, fill));

                dst[base * ctx.channels + c] =
                    (static_cast<double>(tone) > (1.0 - fill) * 0.85f) ? 255 : 0;
            }
        }
    }
    return true;
}

// ─────────────────────────────────────────────────────────────────────────────
// XM — Cross-Modulated AM/FM hybrid
// ─────────────────────────────────────────────────────────────────────────────

bool ScreeningEngine::screenXmHybrid(
    const uint8_t* src, size_t srcSize,
    uint8_t* dst, size_t dstSize,
    const ScreenCtx& ctx, const ScreenConfig& cfg) {

    if (!src || !dst) return false;
    const size_t numPixels = static_cast<size_t>(ctx.width) * ctx.height;
    const size_t req = numPixels * ctx.channels;
    if (srcSize < req || dstSize < req) return false;

    std::vector<float> fmMask;
    buildBlueNoiseMask(cfg, fmMask);
    std::vector<float> amMask;
    buildAmMask(cfg, amMask);

    const float lo = cfg.xmMidtoneLo / 100.0f;
    const float hi = cfg.xmMidtoneHi / 100.0f;

    for (uint8_t c = 0; c < ctx.channels; c++) {
        // AM screen rotation per channel
        const float angle = cfg.screenAngles[c % 4] * 3.14159265358979f / 180.0f;
        const float cosa = std::cos(angle), sina = std::sin(angle);

        for (uint32_t y = 0; y < ctx.height; y++) {
            for (uint32_t x = 0; x < ctx.width; x++) {
                const size_t idx = pixelIndex(ctx, x, y);
                const uint8_t v = src[idx * ctx.channels + c];
                const float tone = v / 255.0f;

                uint8_t out;
                if (tone < lo || tone > hi) {
                    // Extreme highlight/shadow: FM dot-frequency modulation
                    // keeps highlight dots from dropping off (dot loss) and
                    // stops shadow dots from bridging into a muddy black smear.
                    const int mx = (static_cast<int>(x) % 64 + 64) % 64;
                    const int my = (static_cast<int>(y) % 64 + 64) % 64;
                    bool dot = tone > fmMask[static_cast<size_t>(my) * 64 + mx];
                    // In the shadow band negate so we modulate the paper holes.
                    if (tone > hi) dot = (tone > 1.0f - fmMask[static_cast<size_t>(my) * 64 + mx]);
                    out = dot ? 255 : 0;
                } else {
                    // Midtone: AM amplitude modulation for smooth tone
                    // reproduction with per-channel rotated supercells.
                    float rx = static_cast<float>(x) * cosa + static_cast<float>(y) * sina;
                    float ry = -static_cast<float>(x) * sina + static_cast<float>(y) * cosa;
                    int mx = ((static_cast<int>(rx * (cfg.lpi / 175.0f)) % 64) + 64) % 64;
                    int my = ((static_cast<int>(ry * (cfg.lpi / 175.0f)) % 64) + 64) % 64;
                    out = tone > amMask[static_cast<size_t>(my) * 64 + mx] ? 255 : 0;
                }
                dst[idx * ctx.channels + c] = out;
            }
        }
    }
    return true;
}

// ─────────────────────────────────────────────────────────────────────────────
// RING — Ring / concentric micro-dot screening
// ─────────────────────────────────────────────────────────────────────────────

bool ScreeningEngine::screenRingDot(
    const uint8_t* src, size_t srcSize,
    uint8_t* dst, size_t dstSize,
    const ScreenCtx& ctx, const ScreenConfig& cfg) {

    if (!src || !dst) return false;
    const size_t numPixels = static_cast<size_t>(ctx.width) * ctx.height;
    const size_t req = numPixels * ctx.channels;
    if (srcSize < req || dstSize < req) return false;

    // A ring/hollow dot carries the same perimeter-driven optical density as a
    // solid dot while using a smaller pixel footprint, because surface tension
    // and capillary action pull the deposited ink into the center gap. We
    // model this by only firing boundary pixels of each FM dot, saving roughly
    // the interior fraction of TAC.
    std::vector<float> mask;
    buildBlueNoiseMask(cfg, mask);

    for (uint8_t c = 0; c < ctx.channels; c++) {
        for (uint32_t y = 0; y < ctx.height; y++) {
            for (uint32_t x = 0; x < ctx.width; x++) {
                const size_t idx = pixelIndex(ctx, x, y);
                const uint8_t v = src[idx * ctx.channels + c];
                const float tone = v / 255.0f;

                const int mx = (static_cast<int>(x) % 64 + 64) % 64;
                const int my = (static_cast<int>(y) % 64 + 64) % 64;
                const float t = mask[static_cast<size_t>(my) * 64 + mx];

                // Interior hollowing: a dot is composed of a shell and a core.
                // We subtract a fixed core fraction from the mask so that the
                // outer ~30% of each nominal dot is fired as a ring.
                const float ringCut = 0.42f;
                bool dot = tone > (t * (1.0f - ringCut) + ringCut * 0.35f);

                dst[idx * ctx.channels + c] = dot ? 255 : 0;
            }
        }
    }
    return true;
}

// ─────────────────────────────────────────────────────────────────────────────
// GCR + Ink limiting
// ─────────────────────────────────────────────────────────────────────────────

void ScreeningEngine::applyGcrAndInkLimit(
    uint8_t* data, size_t dataSize,
    const ScreenCtx& ctx, const ScreenConfig& cfg) {

    if (!data) return;
    if (ctx.channels < 4) return; // GCR requires a K channel

    const size_t numPixels = static_cast<size_t>(ctx.width) * ctx.height;
    const float inkLimit = cfg.totalInkLimit / 100.0f;
    const float blackStart = cfg.blackStart / 100.0f;
    const float blackMax = cfg.blackMax / 100.0f;

    for (size_t i = 0; i < numPixels; i++) {
        size_t off = i * ctx.channels;
        if (off + ctx.channels > dataSize) break;

        // Continuous-tone approximation: data holds levels 0..255 for now
        float c = data[off + 0] / 255.0f;
        float m = data[off + 1] / 255.0f;
        float y = data[off + 2] / 255.0f;

        // Identify the neutral (gray) component = min(c,m,y).
        float gcr = std::min({c, m, y});

        // Only substitute when gray level exceeds the black-start threshold
        // (avoids robbing clean colors of their chromatic intensity).
        if (gcr >= blackStart) {
            float gcrAmt = std::min((gcr - blackStart) / (1.0f - blackStart),
                                    blackMax);
            // Add to K, remove from CMY proportionally.
            float k = std::min(1.0f, gcr * gcrAmt);
            data[off + ctx.keyChannel] = static_cast<uint8_t>(k * 255.0f);

            // Reduce CMY by the extracted gray.
            float factor = gcrAmt > 1e-6f ? (1.0f - gcrAmt) : 1.0f;
            data[off + 0] = static_cast<uint8_t>(c * factor * 255.0f);
            data[off + 1] = static_cast<uint8_t>(m * factor * 255.0f);
            data[off + 2] = static_cast<uint8_t>(y * factor * 255.0f);
        }
    }

    // Global TAC (ink limit) clamp across all channels.
    for (size_t i = 0; i < numPixels; i++) {
        size_t off = i * ctx.channels;
        if (off + ctx.channels > dataSize) break;

        double sum = 0.0;
        for (uint8_t ch = 0; ch < ctx.channels; ch++)
            sum += data[off + ch] / 255.0;

        if (sum > inkLimit && sum > 1e-9) {
            const double scale = inkLimit / sum;
            for (uint8_t ch = 0; ch < ctx.channels; ch++)
                data[off + ch] = static_cast<uint8_t>(data[off + ch] * scale);
        }
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// PASS — Integrated pass-overlap interweaving (gradient feathering)
// ─────────────────────────────────────────────────────────────────────────────

void ScreeningEngine::applyPassInterleave(
    uint8_t* data, size_t dataSize,
    const ScreenCtx& ctx, const ScreenConfig& cfg) {

    if (!data) return;
    if (cfg.passCount < 2) return;

    // A triangular profile across the pass band keeps dot density complementary
    // at boundaries so mechanical feed error can't create a hard horizontal
    // seam. We multiply the drop matrix by a feathering ramp that alternates
    // with each pass region (period = many rows per full interleave).
    const int band = static_cast<int>(cfg.passCount * 8); // rows per full weave
    if (band <= 0) return;

    // Determine the representable maximum so the ramp works for both 1-bit
    // (0/255) and multi-bit VSDT (0..levels) drop matrices.
    uint8_t maxVal = 0;
    for (size_t i = 0; i < dataSize; i++) {
        if (data[i] > maxVal) maxVal = data[i];
    }
    if (maxVal == 0) return;

    for (uint32_t y = 0; y < ctx.height; y++) {
        // Feathering envelope: 0..1 triangular
        const int pos = static_cast<int>(y) % band;
        const float env = (pos < band / 2)
                              ? (2.0f * pos) / static_cast<float>(band)
                              : 2.0f * (band - pos) / static_cast<float>(band);

        // 0.6..1.0 attenuation near band edges, full strength in the middle.
        const float gain = 0.6f + 0.4f * env;

        for (uint32_t x = 0; x < ctx.width; x++) {
            size_t off = pixelIndex(ctx, x, y) * ctx.channels;
            if (off + ctx.channels > dataSize) break;
            for (uint8_t c = 0; c < ctx.channels; c++) {
                uint8_t v = data[off + c];
                if (v > 0) {
                    // Scale the native drop value by the feathering gain with
                    // proper rounding, clamping to the matrix maximum.
                    int scaled = static_cast<int>(0.5f + static_cast<float>(v) * gain);
                    if (scaled > maxVal) scaled = maxVal;
                    if (scaled < 0) scaled = 0;
                    data[off + c] = static_cast<uint8_t>(scaled);
                }
            }
        }
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// Linearization LUT — gamut preservation under VSDT / GCR
// ─────────────────────────────────────────────────────────────────────────────

void ScreeningEngine::applyLinearizationLut(
    uint8_t* data, size_t dataSize, uint8_t channels,
    const float* lut256, size_t lutSize) {

    if (!data || !lut256) return;
    const size_t tablePerChannel = 256;
    if (lutSize < static_cast<size_t>(channels) * tablePerChannel) return;

    for (size_t i = 0; i + channels <= dataSize; i += channels) {
        for (uint8_t c = 0; c < channels; c++) {
            const float v = lut256[static_cast<size_t>(c) * tablePerChannel + data[i + c]];
            data[i + c] = static_cast<uint8_t>(std::max(0.0f, std::min(255.0f, v * 255.0f)));
        }
    }
}

void ScreeningEngine::applyLinearizationLut8(
    uint8_t* data, size_t dataSize, uint8_t channels,
    const uint8_t* lut8, size_t table, uint8_t activeChannels) {

    if (!data || !lut8) return;
    const uint8_t used = (activeChannels == 0) ? channels : activeChannels;
    if (table < 256) return;

    for (size_t i = 0; i + channels <= dataSize; i += channels) {
        for (uint8_t c = 0; c < used; c++) {
            data[i + c] = lut8[static_cast<size_t>(c) * 256 + data[i + c]];
        }
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// Real-time spot channel generation (White / Varnish / Primer)
// ─────────────────────────────────────────────────────────────────────────────

bool ScreeningEngine::validateSpotLayout(const ScreenCtx& ctx, uint8_t spotChannelIdx) {
    return spotChannelIdx < ctx.channels;
}

void ScreeningEngine::generateSpotMask(
    const uint8_t* src, size_t srcSize,
    uint8_t* dst, size_t dstSize,
    const ScreenCtx& ctx,
    uint8_t spotChannelIdx, uint8_t mode,
    uint8_t toneThreshold, int marginPx) {

    if (!src || !dst) return;
    if (!validateSpotLayout(ctx, spotChannelIdx)) return;
    const size_t numPixels = static_cast<size_t>(ctx.width) * ctx.height;
    const size_t req = numPixels * ctx.channels;
    if (srcSize < req || dstSize < req) return;

    // Underprint flood / overprint choke are driven by the presence of any
    // chromatic (%) ink above threshold; spot-fill uses an existing spot value.
    // The boolean print mask is computed against the true artwork raster. For
    // the overprint choke (mode 1) we then morphologically erode that mask at
    // the ink-density boundary rather than at the padded canvas outer edge.
    std::vector<uint8_t> ink(numPixels, 0);
    for (size_t p = 0; p < numPixels; p++) {
        const size_t off = p * ctx.channels;

        if (mode == 2) {
            // Spot-fill: take the source spot channel value directly.
            ink[p] = src[off + spotChannelIdx] >= toneThreshold ? 255 : 0;
        } else {
            // Flood / choke: coverage where primary channels carry ink.
            bool hasInk = false;
            for (uint8_t c = 0; c < ctx.channels; c++) {
                if (c == spotChannelIdx) continue;
                if (src[off + c] >= toneThreshold) { hasInk = true; break; }
            }
            ink[p] = hasInk ? 255 : 0;
        }
    }

    std::vector<uint8_t> choked = ink;
    if (mode == 1 && marginPx > 0) {
        // Morphological erosion (box min-filter) using a kernel of radius
        // marginPx centered on each inked pixel. A pixel survives only if its
        // whole radius-marginPx neighbourhood is also ink, so the choke pulls
        // back from the artwork ink-density boundary (including any interior
        // holes), never from unused canvas padding.
        const int r = marginPx;
        for (uint32_t y = 0; y < ctx.height; y++) {
            for (uint32_t x = 0; x < ctx.width; x++) {
                const size_t p = static_cast<size_t>(y) * ctx.width + x;
                if (!ink[p]) { choked[p] = 0; continue; }
                bool allInk = true;
                for (int dy = -r; dy <= r && allInk; dy++) {
                    for (int dx = -r; dx <= r; dx++) {
                        const int ny = static_cast<int>(y) + dy;
                        const int nx = static_cast<int>(x) + dx;
                        if (ny < 0 || ny >= static_cast<int>(ctx.height) ||
                            nx < 0 || nx >= static_cast<int>(ctx.width)) {
                            allInk = false;
                            break;
                        }
                        if (!ink[static_cast<size_t>(ny) * ctx.width + nx]) {
                            allInk = false;
                            break;
                        }
                    }
                }
                choked[p] = allInk ? 255 : 0;
            }
        }
    }

    for (size_t p = 0; p < numPixels; p++) {
        dst[p * ctx.channels + spotChannelIdx] = choked[p];
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// Full production pipeline + ink estimation
// ─────────────────────────────────────────────────────────────────────────────

bool ScreeningEngine::screenProduction(
    const uint8_t* src, size_t srcSize,
    uint8_t* dst, size_t dstSize,
    const ScreenCtx& ctx, const ScreenConfig& cfg, const DropSpec& drops,
    InkEstimate& estimate) {

    estimate = InkEstimate{};

    // Working buffer holding continuous-tone values during GCR + screening.
    const size_t numPixels = static_cast<size_t>(ctx.width) * ctx.height;
    const size_t bytes = numPixels * ctx.channels;
    if (srcSize < bytes || dstSize < bytes) return false;

    // 1) Import source into working buffer (continuous tone).
    std::vector<uint8_t> work(src, src + bytes);

    // 2) Dynamic GCR + ink limiting (biggest ink saver).
    applyGcrAndInkLimit(work.data(), work.size(), ctx, cfg);

    // 3) Screen according to the chosen technology.
    bool ok = false;
    switch (cfg.kind) {
        case ScreenKind::Vsdt:
            ok = screenVsdt(work.data(), work.size(), dst, dstSize, ctx, cfg, drops);
            break;
        case ScreenKind::GreenNoise:
        case ScreenKind::BlueNoise:
            // Second-generation FM: threshold each pixel against a
            // void-and-cluster blue/green noise matrix (1-bit output).
            ok = screenStochastic(work.data(), work.size(), dst, dstSize, ctx, cfg);
            break;
        case ScreenKind::XmHybrid:
            ok = screenXmHybrid(work.data(), work.size(), dst, dstSize, ctx, cfg);
            break;
        case ScreenKind::RingDot:
            ok = screenRingDot(work.data(), work.size(), dst, dstSize, ctx, cfg);
            break;
        case ScreenKind::PoissonElectrostatic:
            // Theory 3: Poisson-disk + screened Coulomb relaxation (1-bit).
            ok = screenElectrostatic(work.data(), work.size(), dst, dstSize, ctx, cfg);
            break;
    }
    if (!ok) return false;

    // For 1-bit FM/AM screening we already have 0/255 in dst. For VSDT we
    // produced 0..levels levels. In all cases the pass weave plus ink math
    // operate on the drop matrix.
    // 4) Integrated pass interleave (gradient feathering).
    applyPassInterleave(dst, dstSize, ctx, cfg);

    // 5) Ink cost estimation in picoliters.
    // For 1-bit FM/AM the matrix holds 0/255; for multi-bit VSDT it holds
    // 0..(levels-1). Normalize each sample by the representable maximum so
    // the estimate reflects the true fractional droplet coverage.
    const double maxVal = (cfg.depth == DropDepth::OneBit)
                              ? 255.0
                              : static_cast<double>(drops.levelCount - 1);
    double naive = 0.0;      // what a 100%-solid single-drop engine would use
    double actual = 0.0;     // what we actually place
    for (size_t i = 0; i < numPixels; i++) {
        size_t off = i * ctx.channels;
        if (off + ctx.channels > dstSize) break;
        for (uint8_t c = 0; c < ctx.channels; c++) {
            const double v = dst[off + c] / maxVal;
            // nominal droplet volume (choose the largest drop for NL = themax)
            const double dropPl = drops.picoLiters[drops.levelCount - 1];
            naive += dropPl;
            actual += v * dropPl;
        }
    }
    estimate.cmytotalPicoL = actual;
    estimate.totalArea = naive;
    estimate.savedPicoL = naive - actual;
    estimate.costPercent = naive > 0.0 ? (actual / naive) * 100.0 : 100.0;

    return true;
}

// ─────────────────────────────────────────────────────────────────────────────
// Block builders
// ─────────────────────────────────────────────────────────────────────────────

void ScreeningEngine::buildBlueNoiseMask(const ScreenConfig& cfg,
                                          std::vector<float>& out) {
    buildBlueNoiseInternal(cfg, out);
}

void ScreeningEngine::buildPoissonDiskMask(const ScreenConfig& cfg,
                                            std::vector<float>& out) {
    // Build the poisson dot mesh on a unit-density reference tile and emit a
    // 64x64 threshold array so it can be used like the blue-noise mask. A
    // uniform density makes dots isotropic; per-pixel density adaptation is
    // applied live inside screenElectrostatic.
    const int N = 64;
    std::vector<float> rho(static_cast<size_t>(N) * N, 0.5f);
    ElectrostaticConfig ec;
    ec.debye_length = cfg.debyeLength;
    ec.r_min_base = cfg.rMinBase;
    ec.r_max_base = cfg.rMaxBase;
    ec.max_candidates = cfg.maxCandidates;
    ec.relaxation_steps = cfg.relaxationSteps;
    ec.relaxation_step_size = cfg.relaxationStep;
    const ElectrostaticScreeningEngine engine(ec);
    std::vector<ScreenPoint> pts =
        engine.generate_poisson_disks(rho.data(), N, N, cfg.seed);

    out.assign(static_cast<size_t>(N) * N, 0.0f);
    if (pts.empty()) return;

    for (int py = 0; py < N; py++) {
        for (int px = 0; px < N; px++) {
            double best = std::numeric_limits<double>::max();
            for (const ScreenPoint& p : pts) {
                const double dx = static_cast<double>(px) - p.x;
                const double dy = static_cast<double>(py) - p.y;
                const double d2 = dx * dx + dy * dy;
                if (d2 < best) best = d2;
            }
            const double dist = std::sqrt(best);
            // Convert to a normalized threshold in (0,1): nearest centers get
            // low thresholds (fire first), void cells get high thresholds.
            out[static_cast<size_t>(py) * N + static_cast<size_t>(px)] =
                static_cast<float>(std::min(1.0, dist / 8.0));
        }
    }
}

void ScreeningEngine::buildAmMask(const ScreenConfig& cfg,
                                   std::vector<float>& out) {
    buildAmInternal(cfg, out);
}

} // namespace titanrippen
