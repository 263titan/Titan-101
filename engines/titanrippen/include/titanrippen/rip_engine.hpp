#pragma once
#include <string>
#include <vector>
#include <cstdint>
#include <memory>
#include <cmath>

#include "titanrippen/export.hpp"

namespace titan::rippen {

struct RasterImage {
    int width;
    int height;
    int channels; // 1=gray, 3=rgb, 4=rgba
    std::vector<uint8_t> pixels;
    int dpi;

    RasterImage() : width(0), height(0), channels(3), dpi(72) {}
    RasterImage(int w, int h, int ch, int d = 72)
        : width(w), height(h), channels(ch),
          pixels(static_cast<size_t>(w) * h * ch, 0), dpi(d) {}

    uint8_t* scanline(int y) { return pixels.data() + static_cast<size_t>(y) * width * channels; }
    const uint8_t* scanline(int y) const { return pixels.data() + static_cast<size_t>(y) * width * channels; }

    uint8_t get(int x, int y, int c) const {
        return pixels[(static_cast<size_t>(y) * width + x) * channels + c];
    }
    void set(int x, int y, int c, uint8_t v) {
        pixels[(static_cast<size_t>(y) * width + x) * channels + c] = v;
    }

    size_t totalBytes() const { return pixels.size(); }
};

struct ColorF {
    float r, g, b, a;
    ColorF() : r(0), g(0), b(0), a(1) {}
    ColorF(float r_, float g_, float b_, float a_ = 1.0f) : r(r_), g(g_), b(b_), a(a_) {}
};

struct RenderOptions {
    int dpi;
    int width;
    int height;
    bool grayscale;
    float halftoneThreshold;
    int halftoneLpi;
    bool antialias;
    float scale;

    RenderOptions()
        : dpi(300), width(0), height(0), grayscale(false),
          halftoneThreshold(0.5f), halftoneLpi(175), antialias(true), scale(1.0f) {}
};

struct PageContent {
    struct PathOp {
        enum Type { MOVE_TO, LINE_TO, CURVE_TO, CLOSE_PATH, STROKE, FILL, FILL_STROKE };
        Type type;
        float x, y;
        float x2, y2, x3, y3;
    };

    struct TextOp {
        std::string fontName;
        float fontSize;
        float x, y;
        std::string text;
    };

    struct ImageOp {
        int x, y;
        int width, height;
        std::vector<uint8_t> data;
        int channels;
    };

    struct Rect {
        float x, y, w, h;
    };

    std::vector<PathOp> paths;
    std::vector<TextOp> texts;
    std::vector<ImageOp> images;
    Rect mediaBox{0, 0, 612, 792};
    ColorF backgroundColor{1, 1, 1, 1};
};

class TITANRIPPEN_EXPORT RipEngine {
public:
    RipEngine();
    ~RipEngine();

    bool decodePdf(const std::string& path);
    bool decodePdfBuffer(const uint8_t* data, size_t length);

    RasterImage renderPage(int pageIndex, const RenderOptions& opts);
    RasterImage renderPageToBuffer(int pageIndex, int width, int height, int dpi);

    std::vector<uint8_t> applyHalftone(const std::vector<uint8_t>& raster,
                                        int width, int height, int channels,
                                        int linesPerInch);
    std::vector<uint8_t> applyHalftoneFloydSteinberg(const std::vector<uint8_t>& raster,
                                                      int width, int height, int channels);
    std::vector<uint8_t> applyHalftoneOrdered(const std::vector<uint8_t>& raster,
                                               int width, int height, int channels,
                                               int matrixSize);

    RasterImage compositeOver(const RasterImage& fg, const RasterImage& bg);
    RasterImage applyIccTransform(const RasterImage& src,
                                   const float* srcProfile, int srcProfileSize,
                                   const float* dstProfile, int dstProfileSize);

    int pageCount() const;
    std::string pdfVersion() const;
    int pageWidth(int pageIndex) const;
    int pageHeight(int pageIndex) const;

    bool hasError() const;
    std::string lastError() const;

private:
    struct Impl;
    std::unique_ptr<Impl> impl_;
};

} // namespace titan::rippen
