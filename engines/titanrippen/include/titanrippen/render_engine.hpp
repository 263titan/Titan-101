// ─────────────────────────────────────────────────────────────────────────────
// render_engine.hpp — TitanRIP GPU-Accelerated Render Engine
// Hardware-accelerated raster & screen via Vulkan/DirectX 12 compute shaders.
// Provides async N-API bindings for Electron main process integration.
// ─────────────────────────────────────────────────────────────────────────────

#ifndef TITANRIPPEN_RENDER_ENGINE_HPP
#define TITANRIPPEN_RENDER_ENGINE_HPP

#include <cstdint>
#include <cstddef>
#include <vector>
#include <memory>
#include <string>
#include <functional>

#include "titanrippen/export.hpp"

namespace titanrippen {

// ── Core types ────────────────────────────────────────────────────────────────

enum class GpuBackend : uint8_t {
    Cpu = 0,
    Vulkan = 1,
    DirectX12 = 2,
    Metal = 3,
};

enum class HalftoneMethod : uint8_t {
    AmOrdered = 0,     // AM halftone with Bayer matrix
    FmStochastic = 1,  // FM stochastic screening (error diffusion)
    Threshold = 2,     // Simple threshold
    Ellipse = 3,       // Elliptical dot AM screening
};

enum class ColorSpace : uint8_t {
    Rgb = 0,
    Cmyk = 1,
    Gray = 2,
};

struct RenderConfig {
    uint32_t width;              // Output pixel width
    uint32_t height;             // Output pixel height
    uint32_t dpi;                // Target DPI (72–2400)
    uint8_t channels;            // 3=RGB, 4=CMYK
    ColorSpace colorSpace;
    HalftoneMethod halftoneMethod;
    float lpi;                   // Lines per inch for halftoning
    float screenAngles[4];       // Screen angles per channel (degrees)
    GpuBackend preferredBackend;
    bool antialiasing;
    float scale;                 // Scale factor from source
};

struct TileInfo {
    uint32_t tileIndex;
    uint32_t x;
    uint32_t y;
    uint32_t width;
    uint32_t height;
    uint32_t pageIndex;
};

struct RenderStats {
    double totalMs;
    double rasterizeMs;
    double halftoneMs;
    double colorTransformMs;
    double spoolMs;
    uint64_t pixelsRendered;
    uint64_t bytesProcessed;
    double megapixelsPerSecond;
    bool gpuAccelerated;
    char backendName[32];
};

// ── Render Engine class ──────────────────────────────────────────────────────

class TITANRIPPEN_EXPORT RenderEngine {
public:
    RenderEngine();
    ~RenderEngine();

    // Non-copyable
    RenderEngine(const RenderEngine&) = delete;
    RenderEngine& operator=(const RenderEngine&) = delete;

    // Initialize GPU backend (tries Vulkan → DX12 → CPU fallback)
    bool initialize(GpuBackend preferred = GpuBackend::Vulkan);

    // Get current backend info
    GpuBackend currentBackend() const;
    std::string backendName() const;
    bool isGpuAccelerated() const;

    // Render a tile from vector command buffer into pixel buffer
    // inputBuffer: raw vector commands (JSON or binary)
    // outputBuffer: pre-allocated pixel buffer (width * height * channels bytes)
    // Returns true on success
    bool renderTile(
        const uint8_t* inputBuffer, size_t inputSize,
        uint8_t* outputBuffer, size_t outputSize,
        const TileInfo& tile,
        const RenderConfig& config
    );

    // Render tile asynchronously (callback on completion)
    using RenderCallback = std::function<void(bool success, const RenderStats& stats)>;
    void renderTileAsync(
        const uint8_t* inputBuffer, size_t inputSize,
        uint8_t* outputBuffer, size_t outputSize,
        const TileInfo& tile,
        const RenderConfig& config,
        RenderCallback callback
    );

    // Apply halftone screening in-place on pixel buffer
    bool halftone(
        uint8_t* buffer, size_t bufferSize,
        uint32_t width, uint32_t height,
        uint8_t channels,
        const RenderConfig& config
    );

    // Apply color transform (sRGB ↔ CMYK, ICC profile)
    bool colorTransform(
        uint8_t* buffer, size_t bufferSize,
        uint32_t width, uint32_t height,
        uint8_t channels,
        ColorSpace sourceSpace,
        ColorSpace targetSpace
    );

    // Blend two layers with alpha compositing (Porter-Duff "over")
    bool compositeOver(
        uint8_t* background, const uint8_t* foreground,
        uint32_t width, uint32_t height, uint8_t channels,
        float opacity
    );

    // Get last error message
    const char* lastError() const;

    // Get performance stats
    RenderStats lastStats() const;

private:
    struct Impl;
    std::unique_ptr<Impl> impl_;
};

} // namespace titanrippen

#endif // TITANRIPPEN_RENDER_ENGINE_HPP
