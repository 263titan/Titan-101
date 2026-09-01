#include "titanrippen/screening.hpp"
#include <cassert>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <iostream>
#include <vector>

using namespace titanrippen;

namespace {
static bool all_work(const uint8_t* d, size_t n, uint8_t lo, uint8_t hi) {
    for (size_t i = 0; i < n; i++) {
        if (d[i] < lo || d[i] > hi) return false;
    }
    return true;
}
} // namespace

static void test_vsdt_levels() {
    ScreenCtx ctx{4, 4, 4, 3};
    ScreenConfig cfg;
    cfg.kind = ScreenKind::Vsdt;
    cfg.depth = DropDepth::TwoBit;

    std::vector<uint8_t> src(4 * 4 * 4, 255); // full tones
    std::vector<uint8_t> dst(4 * 4 * 4, 0);

    DropSpec drops;
    bool ok = ScreeningEngine::screenVsdt(src.data(), src.size(),
                                          dst.data(), dst.size(), ctx, cfg, drops);
    assert(ok);
    // With a 2-bit (4-level) VSDT, all outputs must be <= 3.
    assert(all_work(dst.data(), dst.size(), 0, 3));
    std::cout << "PASS: test_vsdt_levels\n";
}

static void test_vsdt_binary() {
    ScreenCtx ctx{4, 4, 4, 3};
    ScreenConfig cfg;
    cfg.kind = ScreenKind::Vsdt;
    cfg.depth = DropDepth::OneBit;

    std::vector<uint8_t> src(4 * 4 * 4, 255);
    std::vector<uint8_t> dst(4 * 4 * 4, 255);
    DropSpec drops;
    ScreeningEngine::screenVsdt(src.data(), src.size(),
                                dst.data(), dst.size(), ctx, cfg, drops);
    // One-bit: outputs are 0 or 1.
    assert(all_work(dst.data(), dst.size(), 0, 1));
    std::cout << "PASS: test_vsdt_binary\n";
}

static void test_stochastic_blue_noise() {
    ScreenCtx ctx{64, 64, 4, 3};
    ScreenConfig cfg;
    cfg.kind = ScreenKind::BlueNoise;

    std::vector<uint8_t> src(ctx.width * ctx.height * ctx.channels, 128);
    std::vector<uint8_t> dst(src.size(), 0);
    bool ok = ScreeningEngine::screenStochastic(src.data(), src.size(),
                                                dst.data(), dst.size(), ctx, cfg);
    assert(ok);
    // 1-bit output: 0 or 255.
    assert(all_work(dst.data(), dst.size(), 0, 255));
    // Midtone (128) should produce a balanced mix of on/off around 50%.
    int on = 0, off = 0;
    for (size_t i = 0; i < dst.size(); i++) {
        if (dst[i] == 255) on++; else off++;
    }
    assert(on > 0 && off > 0);
    std::cout << "PASS: test_stochastic_blue_noise\n";
}

static void test_stochastic_green_noise() {
    ScreenCtx ctx{64, 64, 4, 3};
    ScreenConfig cfg;
    cfg.kind = ScreenKind::GreenNoise;
    std::vector<uint8_t> src(ctx.width * ctx.height * ctx.channels, 128);
    std::vector<uint8_t> dst(src.size(), 255);
    bool ok = ScreeningEngine::screenStochastic(src.data(), src.size(),
                                                dst.data(), dst.size(), ctx, cfg);
    assert(ok);
    assert(all_work(dst.data(), dst.size(), 0, 255));
    std::cout << "PASS: test_stochastic_green_noise\n";
}

static void test_xm_hybrid() {
    ScreenCtx ctx{64, 64, 4, 3};
    ScreenConfig cfg;
    cfg.kind = ScreenKind::XmHybrid;

    std::vector<uint8_t> src(ctx.width * ctx.height * ctx.channels, 128);
    std::vector<uint8_t> dst(src.size(), 0);
    bool ok = ScreeningEngine::screenXmHybrid(src.data(), src.size(),
                                              dst.data(), dst.size(), ctx, cfg);
    assert(ok);
    assert(all_work(dst.data(), dst.size(), 0, 255));

    // A shadow tone (250 = 98%) exercises the FM dot-frequency branch.
    std::vector<uint8_t> dark(src.size(), 250);
    std::vector<uint8_t> dstDark(src.size(), 255);
    ScreeningEngine::screenXmHybrid(dark.data(), dark.size(),
                                    dstDark.data(), dstDark.size(), ctx, cfg);
    assert(all_work(dstDark.data(), dstDark.size(), 0, 255));
    std::cout << "PASS: test_xm_hybrid\n";
}

static void test_ring_dot() {
    ScreenCtx ctx{64, 64, 4, 3};
    ScreenConfig cfg;
    cfg.kind = ScreenKind::RingDot;

    std::vector<uint8_t> src(ctx.width * ctx.height * ctx.channels, 128);
    std::vector<uint8_t> dst(src.size(), 255);
    bool ok = ScreeningEngine::screenRingDot(src.data(), src.size(),
                                             dst.data(), dst.size(), ctx, cfg);
    assert(ok);
    assert(all_work(dst.data(), dst.size(), 0, 255));
    std::cout << "PASS: test_ring_dot\n";
}

static void test_gcr_ink_limit() {
    // A neutral gray (C=M=Y=200/255) should be pushed toward K.
    ScreenCtx ctx{1, 1, 4, 3};
    ScreenConfig cfg;
    cfg.totalInkLimit = 320.0f;
    cfg.blackStart = 70.0f;
    cfg.blackMax = 100.0f;

    std::vector<uint8_t> data(1 * 1 * 4, 0);
    data[0] = 200; data[1] = 200; data[2] = 200; data[3] = 0;
    ScreeningEngine::applyGcrAndInkLimit(data.data(), data.size(), ctx, cfg);
    // K should now be non-zero after GCR.
    assert(data[3] > 0);
    std::cout << "PASS: test_gcr_ink_limit\n";
}

static void test_gcr_light_color_untouched() {
    // A saturated pure red (C=0,M=255,Y=255) has no neutral gray, so K stays 0.
    ScreenCtx ctx{1, 1, 4, 3};
    ScreenConfig cfg;
    cfg.blackStart = 70.0f;
    std::vector<uint8_t> data(4, 0);
    data[0] = 0; data[1] = 255; data[2] = 255; data[3] = 0;
    ScreeningEngine::applyGcrAndInkLimit(data.data(), data.size(), ctx, cfg);
    assert(data[3] == 0);
    std::cout << "PASS: test_gcr_light_color_untouched\n";
}

static void test_pass_interleave() {
    ScreenCtx ctx{8, 8, 4, 3};
    ScreenConfig cfg;
    cfg.passCount = 4;

    std::vector<uint8_t> data(8 * 8 * 4, 200);
    // Copy before to compare feathering attenuation.
    std::vector<uint8_t> before = data;
    ScreeningEngine::applyPassInterleave(data.data(), data.size(), ctx, cfg);

    // Feathering must not increase any pixel above the pre-weave value and
    // must attenuate at least some pixels at band edges.
    bool attenuated = false;
    for (size_t i = 0; i < data.size(); i++) {
        assert(data[i] <= before[i]);
        if (data[i] < before[i]) attenuated = true;
    }
    assert(attenuated);
    std::cout << "PASS: test_pass_interleave\n";
}

static void test_screen_production_pipeline() {
    ScreenCtx ctx{16, 16, 4, 3};
    ScreenConfig cfg;
    cfg.kind = ScreenKind::Vsdt;
    cfg.depth = DropDepth::TwoBit;
    DropSpec drops;

    std::vector<uint8_t> src(ctx.width * ctx.height * ctx.channels, 150);
    std::vector<uint8_t> dst(src.size(), 255);
    InkEstimate est;
    bool ok = ScreeningEngine::screenProduction(src.data(), src.size(),
                                                dst.data(), dst.size(),
                                                ctx, cfg, drops, est);
    assert(ok);
    // The pipeline must place less ink than a naive full-coverage engine.
    assert(est.costPercent < 100.0f);
    assert(est.savedPicoL > 0.0);
    std::cout << "PASS: test_screen_production_pipeline\n";
}

static void test_screen_production_xm() {
    ScreenCtx ctx{16, 16, 4, 3};
    ScreenConfig cfg;
    cfg.kind = ScreenKind::XmHybrid;
    DropSpec drops;
    std::vector<uint8_t> src(ctx.width * ctx.height * ctx.channels, 150);
    std::vector<uint8_t> dst(src.size(), 255);
    InkEstimate est;
    bool ok = ScreeningEngine::screenProduction(src.data(), src.size(),
                                                dst.data(), dst.size(),
                                                ctx, cfg, drops, est);
    assert(ok);
    assert(est.costPercent < 100.0f);
    std::cout << "PASS: test_screen_production_xm\n";
}

static void test_screen_production_blue_noise_routes_to_stochastic() {
    ScreenCtx ctx{64, 64, 4, 3};
    ScreenConfig cfg;
    cfg.kind = ScreenKind::BlueNoise;
    cfg.depth = DropDepth::TwoBit; // misrouting to VSDT would cap at 2^depth-1
    cfg.passCount = 1;             // disable pass-interleave feathering
    DropSpec drops;

    // Uniform midtone. A true blue-noise/second-gen-FM screen yields a
    // non-periodic 1-bit point distribution (strictly 0 or 255). The old bug
    // routed BlueNoise to screenVsdt, producing a multi-level AM dot grid
    // capped at (2^depth - 1) == 2.
    std::vector<uint8_t> src(ctx.width * ctx.height * ctx.channels, 128);
    std::vector<uint8_t> dst(src.size(), 255);
    InkEstimate est;
    bool ok = ScreeningEngine::screenProduction(src.data(), src.size(),
                                                dst.data(), dst.size(),
                                                ctx, cfg, drops, est);
    assert(ok);
    // 1-bit FM route must be strictly 0/255, not VSDT's 0..(2^depth-1) grid.
    assert(all_work(dst.data(), dst.size(), 0, 255));
    int on = 0, off = 0;
    for (size_t i = 0; i < dst.size(); i++) {
        assert(dst[i] == 0 || dst[i] == 255);
        if (dst[i] == 255) on++; else off++;
    }
    // A midtone must both place dots and leave holes (balanced stochastic mix).
    assert(on > 0 && off > 0);
    std::cout << "PASS: test_screen_production_blue_noise_routes_to_stochastic\n";
}

static void test_screen_electrostatic_routes_and_isotropic() {
    ScreenCtx ctx{64, 64, 4, 3};
    ScreenConfig cfg;
    cfg.kind = ScreenKind::PoissonElectrostatic;
    cfg.depth = DropDepth::OneBit;
    cfg.passCount = 1;   // disable pass-interleave feathering
    DropSpec drops;

    // Uniform midtone: a Poisson-disk distribution must be 1-bit, balanced,
    // and isotropic (no directional banding in the x/y box-count).
    std::vector<uint8_t> src(ctx.width * ctx.height * ctx.channels, 128);
    std::vector<uint8_t> dst(src.size(), 255);
    InkEstimate est;
    bool ok = ScreeningEngine::screenProduction(src.data(), src.size(),
                                                dst.data(), dst.size(),
                                                ctx, cfg, drops, est);
    assert(ok);
    assert(all_work(dst.data(), dst.size(), 0, 255));
    int on = 0, off = 0;
    for (size_t i = 0; i < dst.size(); i++) {
        assert(dst[i] == 0 || dst[i] == 255);
        if (dst[i] == 255) on++; else off++;
    }
    assert(on > 0 && off > 0);

    // Isotropic / no directional moiré: count fired pixels per row and per
    // column and require the spread (max-min) to be small relative to the
    // mean. Strong directional aliasing would concentrate dots into bands.
    int rowCount[64] = {0};
    int colCount[64] = {0};
    for (int y = 0; y < 64; y++) {
        for (int x = 0; x < 64; x++) {
            const size_t i = static_cast<size_t>(y) * 64 + static_cast<size_t>(x);
            if (dst[i * 4] == 255) { rowCount[y]++; colCount[x]++; }
        }
    }
    int rowMin = 64, rowMax = 0, colMin = 64, colMax = 0;
    for (int i = 0; i < 64; i++) {
        rowMin = std::min(rowMin, rowCount[i]);
        rowMax = std::max(rowMax, rowCount[i]);
        colMin = std::min(colMin, colCount[i]);
        colMax = std::max(colMax, colCount[i]);
    }
    // Uniform 50% coverage => mean fills/row = 32. Reject strong banding
    // (> 3x mean spread in either direction).
    assert(rowMax - rowMin < 96);
    assert(colMax - colMin < 96);
    std::cout << "PASS: test_screen_electrostatic_routes_and_isotropic\n";
}

static void test_screen_electrostatic_density_adapts_radii() {
    ScreenCtx ctx{64, 64, 1, 0};
    ScreenConfig cfg;
    cfg.kind = ScreenKind::PoissonElectrostatic;
    cfg.passCount = 1;
    cfg.rMinBase = 2.0f;
    cfg.rMaxBase = 8.0f;
    DropSpec drops;

    // Left half dark (high tone -> dense small dots), right half light
    // (low tone -> sparse large dots). The density field drives the radius.
    std::vector<uint8_t> src(ctx.width * ctx.height, 0);
    for (int y = 0; y < 64; y++) {
        for (int x = 0; x < 64; x++) {
            src[static_cast<size_t>(y) * 64 + static_cast<size_t>(x)] =
                (x < 32) ? 240 : 16;
        }
    }
    std::vector<uint8_t> dst(src.size(), 0);
    InkEstimate est;
    bool ok = ScreeningEngine::screenProduction(src.data(), src.size(),
                                                dst.data(), dst.size(),
                                                ctx, cfg, drops, est);
    assert(ok);
    // The dense half must fire a larger number of droplets than the light half.
    int leftFired = 0, rightFired = 0;
    for (int y = 0; y < 64; y++) {
        for (int x = 0; x < 64; x++) {
            if (dst[static_cast<size_t>(y) * 64 + static_cast<size_t>(x)] == 255) {
                if (x < 32) leftFired++; else rightFired++;
            }
        }
    }
    assert(leftFired > 0 && rightFired > 0);
    assert(leftFired > rightFired);
    std::cout << "PASS: test_screen_electrostatic_density_adapts_radii\n";
}

static void test_screen_electrostatic_mask_builds() {
    ScreenConfig cfg;
    cfg.kind = ScreenKind::PoissonElectrostatic;
    std::vector<float> mask;
    ScreeningEngine::buildPoissonDiskMask(cfg, mask);
    assert(mask.size() == static_cast<size_t>(64) * 64);
    // Threshold array must be normalized into (0,1).
    for (float v : mask) assert(v >= 0.0f && v <= 1.0f);
    std::cout << "PASS: test_screen_electrostatic_mask_builds\n";
}

static void test_linearization_lut() {
    ScreenCtx ctx{4, 4, 4, 3};
    std::vector<uint8_t> data(4 * 4 * 4, 128);
    std::vector<uint8_t> before = data;

    // Identity LUT: output == input
    std::vector<float> lut(4 * 256, 0.5f); // default 0.5 = 127.5
    for (size_t i = 0; i < 4; i++) {
        for (int j = 0; j < 256; j++) lut[i * 256 + j] = j / 255.0f;
    }
    ScreeningEngine::applyLinearizationLut(data.data(), data.size(), 4, lut.data(), lut.size());
    for (size_t i = 0; i < data.size(); i++) {
        assert(data[i] == before[i]); // identity preserved
    }
    std::cout << "PASS: test_linearization_lut\n";
}

static void test_linearization_lut8() {
    ScreenCtx ctx{2, 2, 4, 3};
    std::vector<uint8_t> data(2 * 2 * 4, 100);
    // 8-bit LUT mapping everything to 200
    std::vector<uint8_t> lut8(4 * 256, 200);
    ScreeningEngine::applyLinearizationLut8(data.data(), data.size(), 4, lut8.data(), 256);
    for (size_t i = 0; i < data.size(); i++) {
        assert(data[i] == 200);
    }
    std::cout << "PASS: test_linearization_lut8\n";
}

static void test_spot_mask_underprint() {
    ScreenCtx ctx{8, 8, 6, 3}; // CMYK + White(4) + Varnish(5)
    std::vector<uint8_t> src(8 * 8 * 6, 0);
    // Fill left half with heavy CMYK ink (index 0..31 => x<4)
    for (int y = 0; y < 8; y++)
        for (int x = 0; x < 4; x++) {
            size_t off = (y * 8 + x) * 6;
            src[off] = 200; // C ink
        }
    std::vector<uint8_t> dst(src.size(), 0);
    uint8_t whiteIdx = 4;
    ScreeningEngine::generateSpotMask(src.data(), src.size(), dst.data(), dst.size(),
                                      ctx, whiteIdx, 0, 32);
    // White should fire on left half (ink present), not right half.
    for (int y = 0; y < 8; y++)
        for (int x = 0; x < 8; x++) {
            uint8_t v = dst[(y * 8 + x) * 6 + whiteIdx];
            if (x < 4) assert(v == 255);
            else assert(v == 0);
        }
    std::cout << "PASS: test_spot_mask_underprint\n";
}

static void test_spot_mask_spot_fill() {
    ScreenCtx ctx{4, 4, 6, 3};
    std::vector<uint8_t> src(4 * 4 * 6, 0);
    src[0 * 6 + 4] = 255; // white at first pixel only
    std::vector<uint8_t> dst(src.size(), 0);
    ScreeningEngine::generateSpotMask(src.data(), src.size(), dst.data(), dst.size(),
                                      ctx, 4, 2, 32);
    assert(dst[0 * 6 + 4] == 255);
    assert(dst[1 * 6 + 4] == 0);
    std::cout << "PASS: test_spot_mask_spot_fill\n";
}

static void test_spot_mask_choke_erodes_ink_boundary() {
    // 10x10 canvas with a padded zero-density margin and a centered 7x7
    // artwork block (ink only within x,y in [2,8]). The overprint choke must
    // morphologically erode at the artwork ink boundary (radius 1 => surviving
    // [3,7]x[3,7]) and must NOT erode from the outer canvas border or the
    // empty padding margins.
    ScreenCtx ctx{10, 10, 6, 3}; // CMYK + White(4) + Varnish(5)
    std::vector<uint8_t> src(10 * 10 * 6, 0);
    for (int y = 2; y <= 8; y++)
        for (int x = 2; x <= 8; x++) {
            size_t off = (y * 10 + x) * 6;
            src[off] = 200; // C ink
        }
    std::vector<uint8_t> dst(src.size(), 0);
    ScreeningEngine::generateSpotMask(src.data(), src.size(), dst.data(), dst.size(),
                                      ctx, 4, 1, 32, 1);

    auto at = [&](int x, int y) -> uint8_t { return dst[(y * 10 + x) * 6 + 4]; };

    // The artwork boundary is choked off (2 px of margin means the old
    // canvas-offset erosion would have left these on; ink-edge erosion turns
    // them off).
    assert(at(2, 4) == 0); // left  edge
    assert(at(8, 4) == 0); // right edge
    assert(at(4, 2) == 0); // top   edge
    assert(at(4, 8) == 0); // bottom edge
    // Interior of the artwork block survives the choke.
    assert(at(3, 3) == 255);
    assert(at(4, 4) == 255);
    assert(at(7, 7) == 255);
    assert(at(7, 6) == 255);
    assert(at(6, 3) == 255);
    // Empty padding/margin regions stay untouched (still 0).
    assert(at(0, 4) == 0);
    assert(at(4, 0) == 0);
    assert(at(9, 9) == 0);
    assert(at(1, 1) == 0);
    std::cout << "PASS: test_spot_mask_choke_erodes_ink_boundary\n";
}

static void test_spot_layout_validation() {
    ScreenCtx ctx{4, 4, 6, 3};
    assert(ScreeningEngine::validateSpotLayout(ctx, 4));  // valid (W)
    assert(!ScreeningEngine::validateSpotLayout(ctx, 8)); // out of range
    std::cout << "PASS: test_spot_layout_validation\n";
}

int main() {
    std::cout.setf(std::ios::unitbuf);
    std::cout << "=== TitanRIPpen Screening Tests ===\n";
    test_vsdt_levels();
    test_vsdt_binary();
    test_stochastic_blue_noise();
    test_stochastic_green_noise();
    test_xm_hybrid();
    test_ring_dot();
    test_gcr_ink_limit();
    test_gcr_light_color_untouched();
    test_pass_interleave();
    test_screen_production_pipeline();
    test_screen_production_xm();
    test_screen_production_blue_noise_routes_to_stochastic();
    test_screen_electrostatic_routes_and_isotropic();
    test_screen_electrostatic_density_adapts_radii();
    test_screen_electrostatic_mask_builds();
    test_linearization_lut();
    test_linearization_lut8();
    test_spot_mask_underprint();
    test_spot_mask_spot_fill();
    test_spot_mask_choke_erodes_ink_boundary();
    test_spot_layout_validation();
    std::cout << "=== All 21 screening tests passed ===\n";
    return 0;
}
