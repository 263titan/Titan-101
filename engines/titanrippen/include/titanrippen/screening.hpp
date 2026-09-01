// ─────────────────────────────────────────────────────────────────────────────
// screening.hpp — TitanRIPpen Production Screening Engine
// Physics-aware, multi-level droplet placement algorithms for industrial
// printhead control. Implements the six next-gen screening technologies that
// differentiate titanrippen from legacy 1-bit single-drop RIP engines:
//
//   1. VSDT   — Variable Droplet Multi-Density Screening (multi-bit drop sizes)
//   2. BN/GN  — Blue-Noise / Green-Noise 2nd-gen stochastic (FM) screening
//   3. XM     — Cross-Modulated AM/FM hybrid screening
//   4. RING   — Ring / concentric micro-dot screening (direct ink optimization)
//   5. GCR    — Dynamic Gray Component Replacement & ink limiting
//   6. PASS   — Integrated pass-overlap interweaving (gradient feathering)
//
// All routines operate on planar multi-channel raster data in the print
// color space (typically CMYK or CMYK+spot), producing multi-bit droplet
// matrices ready for printhead streaming.
// ─────────────────────────────────────────────────────────────────────────────

#ifndef TITANRIPPEN_SCREENING_HPP
#define TITANRIPPEN_SCREENING_HPP

#include <cstdint>
#include <cstddef>
#include <vector>

#include "titanrippen/export.hpp"

namespace titanrippen {

// ── Screening technology selector ─────────────────────────────────────────────

enum class ScreenKind : uint8_t {
    Vsdt      = 0,  // Variable Droplet Multi-Density
    BlueNoise = 1,  // 2nd-gen FM (blue-noise isotropic)
    GreenNoise= 2,  // 2nd-gen FM (green-noise, absorbent substrates)
    XmHybrid  = 3,  // Cross-Modulated AM/FM hybrid
    RingDot   = 4,  // Ring / concentric micro-dot
    PoissonElectrostatic = 5, // Poisson-disk + screened Coulomb relaxation
};

// ── Bit depth of the output drop matrix ───────────────────────────────────────

enum class DropDepth : uint8_t {
    OneBit = 1,   // legacy on/off
    TwoBit = 2,   // 3 drop sizes (e.g. 4.5 / 9 / 20 pL, Epson XP600 VSDT)
    FourBit= 4,   // 15 drop sizes (VSDT)
};

// ── Drop geometry definition (per VSDT head) ─────────────────────────────────

struct DropSpec {
    static constexpr uint8_t MAX_DROPS = 16;
    float picoLiters[MAX_DROPS] = {0, 4.5f, 9.0f, 20.0f};
    uint8_t levelCount = 4;      // number of discrete drop levels
    uint8_t nominalMax = 20;     // pL of the largest droplet
};

// ── Global screen configuration ───────────────────────────────────────────────

struct ScreenConfig {
    ScreenKind kind = ScreenKind::Vsdt;
    DropDepth  depth = DropDepth::TwoBit;

    uint32_t lpi = 175;          // lines per inch (AM component)
    float    screenAngles[4] = {15, 75, 0, 45}; // CMYK screen angles (deg)
    float    xmMidtoneLo = 5.0f;   // AM↔FM transition lower tone bound (%)
    float    xmMidtoneHi = 95.0f;  // AM↔FM transition upper tone bound (%)
    float    greenPairRadius = 1.9f; // green-noise dot pairing radius (cells)

    float totalInkLimit = 320.0f;  // max % total area coverage (TAC)
    float maxPerChannel = 100.0f;  // max % ink per single channel
    float blackStart = 70.0f;      // GCR black-start (gray level %)
    float blackMax = 100.0f;       // GCR maximum K substitution (%)

    uint8_t passCount = 4;         // number of print passes for interleaving
    uint32_t seed = 0xC0FFEE;      // deterministic noise seed

    // ── Poisson-disk electrostatic screening (Theory 3) ──────────────────────
    float debyeLength = 8.0f;       // screened Coulomb scale lambda_D (px)
    float rMinBase = 2.0f;          // min Poisson-disk radius (px) at rho=1
    float rMaxBase = 16.0f;         // max Poisson-disk radius (px) at rho->0
    uint32_t maxCandidates = 30;    // dart-throwing candidates per active seed
    uint32_t relaxationSteps = 15;  // Coulomb relaxation iterations
    float relaxationStep = 0.2f;    // Coulomb relaxation step (px per iteration)
};

// ── Per-screen-call context (avoids repeated allocation) ─────────────────────

struct ScreenCtx {
    uint32_t width = 0;
    uint32_t height = 0;
    uint8_t  channels = 4;       // CMYK (or CMYK + spot)
    uint8_t  keyChannel = 3;     // index of K channel (0-based)
};

// ── Ink accounting result ─────────────────────────────────────────────────────

struct InkEstimate {
    double cmytotalPicoL = 0.0;  // total ink dispensed (pL)
    double savedPicoL    = 0.0;  // ink saved by GCR + ring + VSDT (pL)
    double totalArea     = 0.0;  // pixels * nominal droplet volume (pL)
    double costPercent   = 100.0; // cost relative to naive 100% coverage
};

// ─────────────────────────────────────────────────────────────────────────────
// ScreeningEngine — stateless algorithm container (thread-safe; no mutable
// instance state, so callers may share one instance across threads and tiles).
// ─────────────────────────────────────────────────────────────────────────────

class TITANRIPPEN_EXPORT ScreeningEngine {
public:
    // Multi-bit VSDT screening. src contains continuous-tone per-channel
    // values (0..255) laid out as width*height*channels (planar interleaved).
    // dst must be pre-sized. Output levels are 0..(2^depth - 1), where each
    // level maps to a DropSpec droplet size.
    static bool screenVsdt(
        const uint8_t* src, size_t srcSize,
        uint8_t* dst, size_t dstSize,
        const ScreenCtx& ctx, const ScreenConfig& cfg, const DropSpec& drops);

    // Second-generation FM screening (blue-noise / green-noise) using a
    // void-and-cluster constructed threshold array. 1-bit output.
    static bool screenStochastic(
        const uint8_t* src, size_t srcSize,
        uint8_t* dst, size_t dstSize,
        const ScreenCtx& ctx, const ScreenConfig& cfg);

    // Poisson-disk electrostatic screening (Theory 3). Generates an isotropic,
    // blue-noise dot distribution via density-adapted dart throwing, then
    // relaxes the dot mesh under a screened Coulomb repulsion
    // V(r) = (q_i q_j / r) * exp(-r / lambda_D) so that ink coverage is
    // locally proportional to the source density map with no directional
    // moiré. Output is 0/255 ink placement (1-bit).
    static bool screenElectrostatic(
        const uint8_t* src, size_t srcSize,
        uint8_t* dst, size_t dstSize,
        const ScreenCtx& ctx, const ScreenConfig& cfg);

    // Cross-modulated AM/FM hybrid. AM threshold array active in the
    // midtone band, FM in extreme highlights and shadows.
    static bool screenXmHybrid(
        const uint8_t* src, size_t srcSize,
        uint8_t* dst, size_t dstSize,
        const ScreenCtx& ctx, const ScreenConfig& cfg);

    // Ring / concentric micro-dot screening. Fires hollow ring patterns so
    // surface tension + capillary action fill the center, cutting TAC/ink.
    // Output is 0/1 ink placement with ring-optimized coverage.
    static bool screenRingDot(
        const uint8_t* src, size_t srcSize,
        uint8_t* dst, size_t dstSize,
        const ScreenCtx& ctx, const ScreenConfig& cfg);

    // Dynamic GCR (Gray Component Replacement) & ink limiting. Replaces
    // overlapping CMY with K and clamps TAC. Executed in-gamut, in-plane.
    static void applyGcrAndInkLimit(
        uint8_t* data, size_t dataSize,
        const ScreenCtx& ctx, const ScreenConfig& cfg);

    // Integrated pass-overlap interweaving (gradient feathering). Embeds
    // mechanical pass-interleave masks so banding from feed misalignment or
    // worn pinch rollers is eliminated. data is the final drop matrix.
    static void applyPassInterleave(
        uint8_t* data, size_t dataSize,
        const ScreenCtx& ctx, const ScreenConfig& cfg);

    // ── Calibration & gamut preservation under VSDT ─────────────────────────
    // 1D per-channel linearization LUT applied immediately prior to screening.
    // Compensates for density/dot-gain shifts introduced by variable droplet
    // sizes and GCR ink reduction, so tone reproduction stays color-accurate
    // across vinyl, banner, canvas, and rigid boards.
    static void applyLinearizationLut(
        uint8_t* data, size_t dataSize, uint8_t channels,
        const float* lut256,   // array of channels * 256 floats (normalized 0..1)
        size_t lutSize);

    // Convenience 0..255 LUT overload (8-bit table per channel).
    static void applyLinearizationLut8(
        uint8_t* data, size_t dataSize, uint8_t channels,
        const uint8_t* lut8, size_t tableSizeBytesPerChannel,
        uint8_t activeChannels = 4);

    // ── Real-time spot channel generation ───────────────────────────────────
    // Generates a bichrome (0/255) spot mask for an auxiliary channel such as
    // White, Varnish, or Primer. mode selects the placement rule:
    //   mode 0 = underprint flood (full coverage wherever CMYK > threshold)
    //   mode 1 = overprint choke (CMYK > threshold, eroded by marginPx)
    //   mode 2 = spot-fill (exact source spot channel values, thresholded)
    // The spot mask is written into spotChannelIdx of dst.
    static void generateSpotMask(
        const uint8_t* src, size_t srcSize,
        uint8_t* dst, size_t dstSize,
        const ScreenCtx& ctx,
        uint8_t spotChannelIdx, uint8_t mode,
        uint8_t toneThreshold = 32, int marginPx = 0);

    // Compute an internal 3D look-up table identity for future ICC gamut
    // mapping; currently validates channel layout for spot-channel pipelines.
    static bool validateSpotLayout(const ScreenCtx& ctx, uint8_t spotChannelIdx);

    // Convenience: run a full production pipeline (GCR → screen → pass weave),
    // estimating ink cost on the fly. Returns an InkEstimate.
    static bool screenProduction(
        const uint8_t* src, size_t srcSize,
        uint8_t* dst, size_t dstSize,
        const ScreenCtx& ctx, const ScreenConfig& cfg, const DropSpec& drops,
        InkEstimate& estimate);

    // Static threshold arrays (lowered access for tests)
    static void buildBlueNoiseMask(const ScreenConfig& cfg, std::vector<float>& out);
    static void buildPoissonDiskMask(const ScreenConfig& cfg, std::vector<float>& out);
    static void buildAmMask(const ScreenConfig& cfg, std::vector<float>& out);
};

} // namespace titanrippen

#endif // TITANRIPPEN_SCREENING_HPP
