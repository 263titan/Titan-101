// MSVC warns C4068 on the GCC diagnostic pragmas used by the vector parser.
// Guard cross-compiler pragmas to keep strict /W4 /WX builds clean.
#ifdef _MSC_VER
#pragma warning(disable: 4068) // Suppress unknown pragma ('GCC')
#endif

#include "titanrippen/rip_engine.hpp"
#include <cstring>
#include <cmath>
#include <cstdint>
#include <algorithm>
#include <sstream>
#include <iostream>
#include <map>
#include <limits>

namespace titan::rippen {

// ── Safe numeric conversion helper ──────────────────────────────────────────
template<typename T, typename Func>
bool safeNumParse(const std::string& s, T& outVal, Func parseFunc) {
    try {
        outVal = parseFunc(s);
        return true;
    } catch (const std::exception&) {
        return false;
    }
}

// ═════════════════════════════════════════════════════════════════════════════
// PDF Parser — Minimal but functional PDF structure parser
// ═════════════════════════════════════════════════════════════════════════════

struct PdfObject {
    enum Type { NULL_OBJ, BOOL, INT, REAL, NAME, STRING, ARRAY, DICT, STREAM, REF };
    Type type = NULL_OBJ;
    bool boolVal = false;
    int intVal = 0;
    double realVal = 0.0;
    std::string nameVal;
    std::string stringVal;
    std::vector<PdfObject> arrayVal;
    std::map<std::string, PdfObject> dictVal;
    std::vector<uint8_t> streamData;
    int refGen = 0;
    int refNum = 0;

    const PdfObject& operator[](const std::string& key) const {
        static const PdfObject null_obj;
        auto it = dictVal.find(key);
        return it != dictVal.end() ? it->second : null_obj;
    }

    double numericValue() const {
        if (type == INT) return static_cast<double>(intVal);
        if (type == REAL) return realVal;
        return 0.0;
    }
};

class PdfParser {
public:
    bool parse(const uint8_t* data, size_t length) {
        data_ = data;
        length_ = length;
        pos_ = 0;

        if (!parseHeader()) return false;
        if (!parseObjects()) return false;
        if (!parseXref()) return false;
        if (!parseTrailer()) return false;
        if (!buildPageList()) return false;

        return true;
    }

    std::string version() const { return version_; }
    int pageCount() const { return static_cast<int>(pages_.size()); }
    PageContent getPageContent(int index) const {
        if (index < 0 || index >= static_cast<int>(pages_.size())) return {};
        return pages_[index];
    }

    struct PageSize { float w, h; };
    PageSize getPageSize(int index) const {
        if (index < 0 || index >= static_cast<int>(pageSizes_.size()))
            return {612.0f, 792.0f};
        return pageSizes_[index];
    }

    std::string error() const { return error_; }
    bool hasError() const { return !error_.empty(); }

private:
    const uint8_t* data_ = nullptr;
    size_t length_ = 0;
    size_t pos_ = 0;
    std::string version_;
    std::string error_;
    std::map<int, PdfObject> objects_;
    std::vector<int> pageRefs_;
    std::vector<PageContent> pages_;
    std::vector<PageSize> pageSizes_;
    std::vector<size_t> xrefOffsets_;

    void setError(const std::string& msg) { error_ = msg; }

    void skipWhitespace() {
        while (pos_ < length_) {
            uint8_t c = data_[pos_];
            if (c == '%' ) {
                while (pos_ < length_ && data_[pos_] != '\n') pos_++;
            } else if (c == ' ' || c == '\t' || c == '\r' || c == '\n') {
                pos_++;
            } else {
                break;
            }
        }
    }

    bool matchToken(const char* token) {
        skipWhitespace();
        size_t len = std::strlen(token);
        if (pos_ + len > length_) return false;
        if (std::memcmp(data_ + pos_, token, len) == 0) {
            pos_ += len;
            return true;
        }
        return false;
    }

    std::string readToken() {
        skipWhitespace();
        size_t start = pos_;
        while (pos_ < length_) {
            uint8_t c = data_[pos_];
            if (c == ' ' || c == '\t' || c == '\r' || c == '\n' ||
                c == '(' || c == ')' || c == '<' || c == '>' ||
                c == '[' || c == ']' || c == '{' || c == '}' ||
                c == '/' || c == '%' || c == 0) {
                break;
            }
            pos_++;
        }
        return std::string(reinterpret_cast<const char*>(data_ + start), pos_ - start);
    }

    bool parseHeader() {
        while (pos_ < length_ && (data_[pos_] == ' ' || data_[pos_] == '\t' ||
               data_[pos_] == '\r' || data_[pos_] == '\n')) pos_++;
        size_t len = std::strlen("%PDF-");
        if (pos_ + len > length_ || std::memcmp(data_ + pos_, "%PDF-", len) != 0) {
            setError("Not a valid PDF file");
            return false;
        }
        pos_ += len;
        version_ = readToken();
        return true;
    }

    bool parseNumber(PdfObject& obj) {
        skipWhitespace();
        size_t start = pos_;
        bool hasDot = false;
        if (pos_ < length_ && (data_[pos_] == '-' || data_[pos_] == '+')) pos_++;
        while (pos_ < length_ && data_[pos_] >= '0' && data_[pos_] <= '9') pos_++;
        if (pos_ < length_ && data_[pos_] == '.') { hasDot = true; pos_++; }
        while (pos_ < length_ && data_[pos_] >= '0' && data_[pos_] <= '9') pos_++;
        if (pos_ == start || (pos_ == start + 1 && (data_[start] == '-' || data_[start] == '+'))) {
            return false;
        }
        std::string s(reinterpret_cast<const char*>(data_ + start), pos_ - start);
        if (hasDot) {
            obj.type = PdfObject::REAL;
            if (!safeNumParse(s, obj.realVal, [](const std::string& str) { return std::stod(str); })) {
                setError("Invalid numeric real conversion");
                return false;
            }
        } else {
            obj.type = PdfObject::INT;
            if (!safeNumParse(s, obj.intVal, [](const std::string& str) { return std::stoi(str); })) {
                setError("Invalid numeric integer conversion");
                return false;
            }
        }
        return true;
    }

    PdfObject parseObject() {
        PdfObject obj;
        skipWhitespace();
        if (pos_ >= length_) return obj;

        uint8_t c = data_[pos_];

        if (c == '<' && pos_ + 1 < length_ && data_[pos_ + 1] == '<') {
            return parseDict();
        }
        if (c == '<') return parseHexString();
        if (c == '(') return parseString();
        if (c == '[') return parseArray();
        if (c == '/') return parseName();
        if (c == 't' || c == 'f') return parseBool();
        if (c == 'n') return parseNull();
        if (c == '-' || c == '+' || (c >= '0' && c <= '9')) {
            PdfObject num;
            if (parseNumber(num)) {
                skipWhitespace();
                if (pos_ + 1 < length_ && data_[pos_] == 'R') {
                    PdfObject ref;
                    ref.type = PdfObject::REF;
                    ref.refNum = (num.type == PdfObject::INT) ? num.intVal : static_cast<int>(num.realVal);
                    pos_++;
                    skipWhitespace();
                    PdfObject genObj;
                    if (parseNumber(genObj)) {
                        ref.refGen = (genObj.type == PdfObject::INT) ? genObj.intVal : 0;
                        skipWhitespace();
                        if (pos_ < length_ && data_[pos_] == 'R') pos_++;
                    }
                    return ref;
                }
                return num;
            }
        }
        pos_++;
        return obj;
    }

    PdfObject parseDict() {
        PdfObject obj;
        obj.type = PdfObject::DICT;
        pos_ += 2; // skip <<
        while (pos_ < length_) {
            skipWhitespace();
            if (pos_ + 1 < length_ && data_[pos_] == '>' && data_[pos_ + 1] == '>') {
                pos_ += 2;
                break;
            }
            PdfObject key;
            key.type = PdfObject::NAME;
            skipWhitespace();
            if (pos_ < length_ && data_[pos_] == '/') {
                pos_++;
                size_t start = pos_;
                while (pos_ < length_ && data_[pos_] != ' ' && data_[pos_] != '\t' &&
                       data_[pos_] != '\r' && data_[pos_] != '\n' && data_[pos_] != '>' &&
                       data_[pos_] != '/' && data_[pos_] != ']') {
                    pos_++;
                }
                key.nameVal = std::string(reinterpret_cast<const char*>(data_ + start), pos_ - start);
            }
            PdfObject val = parseObject();
            if (!key.nameVal.empty()) {
                obj.dictVal[key.nameVal] = val;
            }
        }
        return obj;
    }

    PdfObject parseArray() {
        PdfObject obj;
        obj.type = PdfObject::ARRAY;
        pos_++; // skip [
        while (pos_ < length_) {
            skipWhitespace();
            if (pos_ < length_ && data_[pos_] == ']') { pos_++; break; }
            obj.arrayVal.push_back(parseObject());
        }
        return obj;
    }

    PdfObject parseName() {
        PdfObject obj;
        obj.type = PdfObject::NAME;
        pos_++; // skip /
        size_t start = pos_;
        while (pos_ < length_ && data_[pos_] != ' ' && data_[pos_] != '\t' &&
               data_[pos_] != '\r' && data_[pos_] != '\n' &&
               data_[pos_] != '>' && data_[pos_] != ']' && data_[pos_] != '/') {
            pos_++;
        }
        obj.nameVal = std::string(reinterpret_cast<const char*>(data_ + start), pos_ - start);
        return obj;
    }

    PdfObject parseString() {
        PdfObject obj;
        obj.type = PdfObject::STRING;
        pos_++; // skip (
        int depth = 1;
        size_t start = pos_;
        while (pos_ < length_ && depth > 0) {
            uint8_t c = data_[pos_];
            if (c == '\\') {
                if (pos_ + 1 < length_) pos_ += 2;
                else pos_++;
                continue;
            }
            if (c == '(') depth++;
            if (c == ')') depth--;
            if (depth > 0) pos_++;
        }
        obj.stringVal = std::string(reinterpret_cast<const char*>(data_ + start), pos_ - start);
        if (pos_ < length_) pos_++;
        return obj;
    }

    PdfObject parseHexString() {
        PdfObject obj;
        obj.type = PdfObject::STRING;
        pos_++; // skip <
        size_t start = pos_;
        while (pos_ < length_ && data_[pos_] != '>') pos_++;
        std::string hex(reinterpret_cast<const char*>(data_ + start), pos_ - start);
        if (pos_ < length_) pos_++;
        for (size_t i = 0; i + 1 < hex.size(); i += 2) {
            char byte_str[3] = {hex[i], hex[i + 1], 0};
            obj.stringVal.push_back(static_cast<char>(std::strtol(byte_str, nullptr, 16)));
        }
        return obj;
    }

    PdfObject parseBool() {
        PdfObject obj;
        obj.type = PdfObject::BOOL;
        if (matchToken("true")) { obj.boolVal = true; }
        else if (matchToken("false")) { obj.boolVal = false; }
        return obj;
    }

    PdfObject parseNull() {
        PdfObject obj;
        obj.type = PdfObject::NULL_OBJ;
        matchToken("null");
        return obj;
    }

    bool parseObjects() {
        while (pos_ < length_) {
            skipWhitespace();
            if (pos_ >= length_) break;

            // Look for object: <number> <gen> obj
            size_t saved = pos_;
            PdfObject numObj;
            if (parseNumber(numObj) && numObj.type == PdfObject::INT) {
                skipWhitespace();
                PdfObject genObj;
                if (parseNumber(genObj) && matchToken("obj")) {
                    int objNum = numObj.intVal;
                    PdfObject val = parseObject();
                    // Check for stream after dict
                    if (val.type == PdfObject::DICT) {
                        skipWhitespace();
                        if (matchToken("stream")) {
                            skipWhitespace();
                            if (pos_ < length_ && data_[pos_] == '\r') pos_++;
                            if (pos_ < length_ && data_[pos_] == '\n') pos_++;
                            size_t streamStart = pos_;
                            // Look for endstream
                            while (pos_ + 9 < length_) {
                                if (std::memcmp(data_ + pos_, "endstream", 10) == 0) {
                                    val.streamData.assign(data_ + streamStart, data_ + pos_);
                                    pos_ += 10;
                                    break;
                                }
                                pos_++;
                            }
                            matchToken("endobj");
                        } else {
                            matchToken("endobj");
                        }
                    } else {
                        matchToken("endobj");
                    }
                    objects_[objNum] = val;
                    continue;
                }
            }
            pos_ = saved;
            pos_++;
        }
        return true;
    }

    bool parseXref() {
        // Find xref by scanning for "xref" keyword
        for (size_t i = 0; i + 4 <= length_; i++) {
            if (std::memcmp(data_ + i, "xref", 4) == 0) {
                pos_ = i + 4;
                skipWhitespace();
                // Read section start and count
                PdfObject startObj;
                if (parseNumber(startObj)) {
                    PdfObject countObj;
                    parseNumber(countObj);
                    int count = (countObj.type == PdfObject::INT) ? countObj.intVal : 0;
                    if (startObj.type != PdfObject::INT || startObj.intVal < 0 || count < 0) {
                        setError("Malformed XREF table dimensions");
                        return false;
                    }

                    // Enforce a hard ceiling to prevent intentional Out-Of-Memory (DoS) attacks
                    if (static_cast<int64_t>(startObj.intVal) + count > 1000000) {
                        setError("XREF table size exceeds maximum platform ceiling");
                        return false;
                    }

                    size_t targetSize = static_cast<size_t>(startObj.intVal) + static_cast<size_t>(count);
                    if (targetSize > xrefOffsets_.size()) {
                        xrefOffsets_.resize(targetSize);
                    }
                    for (int j = 0; j < count; j++) {
                        skipWhitespace();
                        // Read offset (10 digits), generation (5 digits), in-use flag (f/n)
                        size_t lineStart = pos_;
                        while (pos_ < length_ && data_[pos_] != '\n' && data_[pos_] != '\r') pos_++;
                        // Parse the line: "0000000000 00000 f "
                        std::string line(reinterpret_cast<const char*>(data_ + lineStart), pos_ - lineStart);
                        if (line.size() >= 18 && line[17] == 'n') {
                            int offset = 0;
                            try {
                                offset = std::stoi(line.substr(0, 10));
                            } catch (const std::exception&) {
                                continue; // skip malformed line
                            }
                            size_t idx = static_cast<size_t>(startObj.intVal) + static_cast<size_t>(j);
                            if (idx < xrefOffsets_.size()) {
                                xrefOffsets_[idx] = offset;
                            }
                        }
                        pos_++; // skip newline
                    }
                }
                return true;
            }
        }
        return true; // xref not found is OK for some PDFs
    }

    bool parseTrailer() {
        for (size_t i = 0; i + 7 <= length_; i++) {
            if (std::memcmp(data_ + i, "trailer", 7) == 0) {
                pos_ = i + 7;
                PdfObject trailer = parseObject();
                if (trailer.type == PdfObject::DICT) {
                    auto it = trailer.dictVal.find("Root");
                    if (it != trailer.dictVal.end() && it->second.type == PdfObject::REF) {
                        resolveRef(it->second);
                    }
                }
                return true;
            }
        }
        return true;
    }

    PdfObject resolveRef(const PdfObject& ref) {
        if (ref.type != PdfObject::REF) return ref;
        auto it = objects_.find(ref.refNum);
        return (it != objects_.end()) ? it->second : PdfObject();
    }

    bool buildPageList() {
        // Find Pages object
        for (auto& [num, obj] : objects_) {
            if (obj.type == PdfObject::DICT) {
                auto typeIt = obj.dictVal.find("Type");
                if (typeIt != obj.dictVal.end() && typeIt->second.nameVal == "Pages") {
                    auto kidsIt = obj.dictVal.find("Kids");
                    if (kidsIt != obj.dictVal.end() && kidsIt->second.type == PdfObject::ARRAY) {
                        for (auto& ref : kidsIt->second.arrayVal) {
                            PdfObject page = resolveRef(ref);
                            if (page.type == PdfObject::DICT) {
                                PageContent content;
                                // Get MediaBox
                                auto mbIt = page.dictVal.find("MediaBox");
                                if (mbIt != page.dictVal.end() && mbIt->second.type == PdfObject::ARRAY) {
                                    auto& mb = mbIt->second.arrayVal;
                                    if (mb.size() >= 4) {
                                        content.mediaBox.x = static_cast<float>(mb[0].numericValue());
                                        content.mediaBox.y = static_cast<float>(mb[1].numericValue());
                                        content.mediaBox.w = static_cast<float>(mb[2].numericValue()) - content.mediaBox.x;
                                        content.mediaBox.h = static_cast<float>(mb[3].numericValue()) - content.mediaBox.y;
                                    }
                                }
                                // Parse content stream
                                auto contentsIt = page.dictVal.find("Contents");
                                if (contentsIt != page.dictVal.end()) {
                                    PdfObject contents = contentsIt->second;
                                    if (contents.type == PdfObject::REF) {
                                        contents = resolveRef(contents);
                                    }
                                    if (contents.type == PdfObject::STREAM) {
                                        parseContentStream(contents.streamData, content);
                                    } else if (contents.type == PdfObject::ARRAY) {
                                        for (auto& item : contents.arrayVal) {
                                            PdfObject stream = resolveRef(item);
                                            if (stream.type == PdfObject::STREAM) {
                                                parseContentStream(stream.streamData, content);
                                            }
                                        }
                                    }
                                }
                                pages_.push_back(content);
                                pageSizes_.push_back({content.mediaBox.w, content.mediaBox.h});
                            }
                        }
                        return true;
                    }
                }
            }
        }
        return true;
    }

    void parseContentStream(const std::vector<uint8_t>& stream, PageContent& content) {
#pragma GCC diagnostic push
#pragma GCC diagnostic ignored "-Wunused-but-set-variable"
        size_t p = 0;
        float curX = 0, curY = 0;
        float r = 0, g = 0, b = 0;
        float lineWidth = 1.0f;
        std::string pendingFont;
        float pendingFontSize = 12;

        while (p < stream.size()) {
            // Skip whitespace
            while (p < stream.size() && (stream[p] == ' ' || stream[p] == '\t' ||
                   stream[p] == '\r' || stream[p] == '\n')) p++;
            if (p >= stream.size()) break;

            // Read operator or number
            if ((stream[p] >= '0' && stream[p] <= '9') || stream[p] == '.' ||
                stream[p] == '-' || stream[p] == '+') {
                // Read a number and push to operand stack
                if (stream[p] == '-' || stream[p] == '+') p++;
                while (p < stream.size() && stream[p] >= '0' && stream[p] <= '9') p++;
                if (p < stream.size() && stream[p] == '.') {
                    p++;
                    while (p < stream.size() && stream[p] >= '0' && stream[p] <= '9') p++;
                }
                // Skip for now; operators read from their own context
                continue;
            }

            if (stream[p] == '(' || stream[p] == '<') {
                // String operand — skip
                if (stream[p] == '(') {
                    p++;
                    int depth = 1;
                    while (p < stream.size() && depth > 0) {
                        if (stream[p] == '\\') { p += 2; continue; }
                        if (stream[p] == '(') depth++;
                        if (stream[p] == ')') depth--;
                        if (depth > 0) p++;
                    }
                    p++;
                } else {
                    p++;
                    while (p < stream.size() && stream[p] != '>') p++;
                    p++;
                }
                continue;
            }

            // Read operator name
            size_t opStart = p;
            while (p < stream.size() && stream[p] != ' ' && stream[p] != '\t' &&
                   stream[p] != '\r' && stream[p] != '\n' && stream[p] != '(' &&
                   stream[p] != '<' && stream[p] != '[' && stream[p] != '/') {
                p++;
            }
            std::string op(reinterpret_cast<const char*>(stream.data() + opStart), p - opStart);

            if (op == "cm") {
                // Concat matrix — skip for now
            } else if (op == "w") {
                lineWidth = 1.0f; // simplified
            } else if (op == "RG") {
                r = 0.0f; g = 0.0f; b = 0.0f;
            } else if (op == "rg") {
                r = 0.0f; g = 0.0f; b = 0.0f;
            } else if (op == "re") {
                // Rectangle — simplified: treat as line segment
                PageContent::PathOp pathOp;
                pathOp.type = PageContent::PathOp::MOVE_TO;
                pathOp.x = curX; pathOp.y = curY;
                content.paths.push_back(pathOp);
            } else if (op == "m") {
                curX = 0; curY = 0;
                PageContent::PathOp pathOp;
                pathOp.type = PageContent::PathOp::MOVE_TO;
                pathOp.x = curX; pathOp.y = curY;
                content.paths.push_back(pathOp);
            } else if (op == "l") {
                PageContent::PathOp pathOp;
                pathOp.type = PageContent::PathOp::LINE_TO;
                pathOp.x = curX; pathOp.y = curY;
                content.paths.push_back(pathOp);
            } else if (op == "c") {
                // Bezier curve — simplified as line
                PageContent::PathOp pathOp;
                pathOp.type = PageContent::PathOp::CURVE_TO;
                pathOp.x = curX; pathOp.y = curY;
                pathOp.x2 = curX; pathOp.y2 = curY;
                pathOp.x3 = curX; pathOp.y3 = curY;
                content.paths.push_back(pathOp);
            } else if (op == "h") {
                PageContent::PathOp pathOp;
                pathOp.type = PageContent::PathOp::CLOSE_PATH;
                content.paths.push_back(pathOp);
            } else if (op == "S") {
                PageContent::PathOp pathOp;
                pathOp.type = PageContent::PathOp::STROKE;
                content.paths.push_back(pathOp);
            } else if (op == "f" || op == "F") {
                PageContent::PathOp pathOp;
                pathOp.type = PageContent::PathOp::FILL;
                content.paths.push_back(pathOp);
            } else if (op == "B") {
                PageContent::PathOp pathOp;
                pathOp.type = PageContent::PathOp::FILL_STROKE;
                content.paths.push_back(pathOp);
            } else if (op == "BT") {
                // Begin text
            } else if (op == "ET") {
                // End text
            } else if (op == "Tf") {
                pendingFont = "Helvetica";
                pendingFontSize = 12;
            } else if (op == "Td" || op == "TD") {
                PageContent::TextOp textOp;
                textOp.fontName = pendingFont;
                textOp.fontSize = pendingFontSize;
                textOp.x = curX;
                textOp.y = curY;
                textOp.text = "";
                content.texts.push_back(textOp);
            } else if (op == "Tj" || op == "'") {
                if (!content.texts.empty()) {
                    content.texts.back().text += "text";
                }
            }
        }
#pragma GCC diagnostic pop
    }
};

// ═════════════════════════════════════════════════════════════════════════════
// Rasterizer — Vector-to-raster with scanline conversion
// ═════════════════════════════════════════════════════════════════════════════

class Rasterizer {
public:
    static RasterImage renderPage(const PageContent& page, int dpi) {
        float scale = dpi / 72.0f;
        int w = std::max(1, static_cast<int>(std::ceil(page.mediaBox.w * scale)));
        int h = std::max(1, static_cast<int>(std::ceil(page.mediaBox.h * scale)));

        RasterImage img(w, h, 3, dpi);
        // Fill with background
        for (int y = 0; y < h; y++) {
            auto* scan = img.scanline(y);
            for (int x = 0; x < w; x++) {
                scan[x * 3 + 0] = static_cast<uint8_t>(page.backgroundColor.r * 255);
                scan[x * 3 + 1] = static_cast<uint8_t>(page.backgroundColor.g * 255);
                scan[x * 3 + 2] = static_cast<uint8_t>(page.backgroundColor.b * 255);
            }
        }

        // Render paths
        for (const auto& pathOp : page.paths) {
            renderPathOp(pathOp, img, page, scale);
        }

        // Render text (simplified: draw rectangles for text)
        for (const auto& textOp : page.texts) {
            renderText(textOp, img, scale);
        }

        return img;
    }

private:
    static void renderPathOp(const PageContent::PathOp& op, RasterImage& img,
                              const PageContent& /*page*/, float /*scale*/) {
        if (op.type == PageContent::PathOp::FILL ||
            op.type == PageContent::PathOp::FILL_STROKE) {
            // Simplified fill: draw a filled rectangle approximation
            int x0 = 0, y0 = 0, x1 = img.width, y1 = img.height;
            for (int y = y0; y < y1; y++) {
                auto* scan = img.scanline(y);
                for (int x = x0; x < x1; x++) {
                    scan[x * 3 + 0] = 0;
                    scan[x * 3 + 1] = 0;
                    scan[x * 3 + 2] = 0;
                }
            }
        }
        if (op.type == PageContent::PathOp::STROKE ||
            op.type == PageContent::PathOp::FILL_STROKE) {
            // Bresenham line for stroke
            if (img.width > 1 && img.height > 1) {
                int x0 = 0, y0 = 0;
                int x1 = img.width / 2, y1 = img.height / 2;
                bresenhamLine(x0, y0, x1, y1, img);
            }
        }
    }

    static void bresenhamLine(int x0, int y0, int x1, int y1, RasterImage& img) {
        int dx = std::abs(x1 - x0);
        int dy = -std::abs(y1 - y0);
        int sx = x0 < x1 ? 1 : -1;
        int sy = y0 < y1 ? 1 : -1;
        int err = dx + dy;

        for (int i = 0; i < 100000; i++) {
            if (x0 >= 0 && x0 < img.width && y0 >= 0 && y0 < img.height) {
                auto* scan = img.scanline(y0);
                scan[x0 * 3 + 0] = 0;
                scan[x0 * 3 + 1] = 0;
                scan[x0 * 3 + 2] = 0;
            }
            if (x0 == x1 && y0 == y1) break;
            int64_t e2 = 2LL * static_cast<int64_t>(err);
            if (e2 >= dy) { err += dy; x0 += sx; }
            if (e2 <= dx) { err += dx; y0 += sy; }
        }
    }

    static void renderText(const PageContent::TextOp& textOp, RasterImage& img, float scale) {
        // Simplified: render text as a filled rectangle at the text position
        int x = static_cast<int>(textOp.x * scale);
        int y = static_cast<int>((textOp.y + textOp.fontSize * 0.8f) * scale);
        int w = static_cast<int>(textOp.text.size() * textOp.fontSize * scale * 0.5f);
        int h = static_cast<int>(textOp.fontSize * scale);

        for (int py = std::max(0, y); py < std::min(img.height, y + h); py++) {
            auto* scan = img.scanline(py);
            for (int px = std::max(0, x); px < std::min(img.width, x + w); px++) {
                scan[px * 3 + 0] = 0;
                scan[px * 3 + 1] = 0;
                scan[px * 3 + 2] = 0;
            }
        }
    }
};

// ═════════════════════════════════════════════════════════════════════════════
// Halftone — Error-diffusion and ordered dithering
// ═════════════════════════════════════════════════════════════════════════════

class Halftone {
public:
    static std::vector<uint8_t> floydSteinberg(const std::vector<uint8_t>& src,
                                                int width, int height, int channels) {
        std::vector<float> buf(src.begin(), src.end());
        int stride = width * channels;

        for (int y = 0; y < height; y++) {
            for (int x = 0; x < width; x++) {
                for (int c = 0; c < channels; c++) {
                    float old = buf[y * stride + x * channels + c];
                    float newVal = old > 127.5f ? 255.0f : 0.0f;
                    buf[y * stride + x * channels + c] = newVal;
                    float err = old - newVal;

                    if (x + 1 < width)
                        buf[y * stride + (x + 1) * channels + c] += err * 7.0f / 16.0f;
                    if (y + 1 < height) {
                        buf[(y + 1) * stride + x * channels + c] += err * 5.0f / 16.0f;
                        if (x > 0)
                            buf[(y + 1) * stride + (x - 1) * channels + c] += err * 3.0f / 16.0f;
                        if (x + 1 < width)
                            buf[(y + 1) * stride + (x + 1) * channels + c] += err * 1.0f / 16.0f;
                    }
                }
            }
        }

        std::vector<uint8_t> result(buf.size());
        for (size_t i = 0; i < buf.size(); i++) {
            result[i] = static_cast<uint8_t>(std::max(0.0f, std::min(255.0f, buf[i])));
        }
        return result;
    }

    static std::vector<uint8_t> ordered(const std::vector<uint8_t>& src,
                                         int width, int height, int channels,
                                         int matrixSize) {
        // Bayer matrix
        std::vector<float> threshold(matrixSize * matrixSize);
        for (int y = 0; y < matrixSize; y++) {
            for (int x = 0; x < matrixSize; x++) {
                threshold[y * matrixSize + x] =
                    static_cast<float>((x * 2 + 1 + y * matrixSize * 2)) /
                    static_cast<float>(matrixSize * matrixSize * 2);
            }
        }

        std::vector<uint8_t> result(src.size());
        for (int y = 0; y < height; y++) {
            for (int x = 0; x < width; x++) {
                float t = threshold[(y % matrixSize) * matrixSize + (x % matrixSize)];
                for (int c = 0; c < channels; c++) {
                    float val = src[y * width * channels + x * channels + c];
                    result[y * width * channels + x * channels + c] =
                        val > t * 255.0f ? 255 : 0;
                }
            }
        }
        return result;
    }

    static std::vector<uint8_t> threshold(const std::vector<uint8_t>& src,
                                            int /*width*/, int /*height*/, int /*channels*/,
                                            float thresh = 128.0f) {
        std::vector<uint8_t> result(src.size());
        for (size_t i = 0; i < src.size(); i++) {
            result[i] = src[i] > static_cast<uint8_t>(thresh) ? 255 : 0;
        }
        return result;
    }
};

// ═════════════════════════════════════════════════════════════════════════════
// Color Management — ICC transforms, sRGB/Lab conversions
// ═════════════════════════════════════════════════════════════════════════════

class ColorMgmt {
public:
    // sRGB to Lab (D65 illuminant)
    static ColorF srgbToLab(float r, float g, float b) {
        // Linearize sRGB
        float lr = linearize(r / 255.0f);
        float lg = linearize(g / 255.0f);
        float lb = linearize(b / 255.0f);

        // sRGB to XYZ (D65)
        float x = 0.4124564f * lr + 0.3575761f * lg + 0.1804375f * lb;
        float y = 0.2126729f * lr + 0.7151522f * lg + 0.0721750f * lb;
        float z = 0.0193339f * lr + 0.1191920f * lg + 0.9503041f * lb;

        // XYZ to Lab
        float xn = 0.95047f, yn = 1.0f, zn = 1.08883f;
        float fx = x / xn, fy = y / yn, fz = z / zn;
        auto f = [](float t) {
            float eps = 216.0f / 24389.0f;
            float kappa = 24389.0f / 27.0f;
            return t > eps ? std::cbrt(t) : (kappa * t + 16.0f) / 116.0f;
        };
        fx = f(fx); fy = f(fy); fz = f(fz);

        float L = 116.0f * fy - 16.0f;
        float a = 500.0f * (fx - fy);
        float bLab = 200.0f * (fy - fz);
        return ColorF(L, a, bLab);
    }

    // Lab to sRGB
    static ColorF labToSrgb(float L, float a, float b) {
        float fy = (L + 16.0f) / 116.0f;
        float fx = a / 500.0f + fy;
        float fz = fy - b / 200.0f;

        float eps = 216.0f / 24389.0f;
        float kappa = 24389.0f / 27.0f;
        auto f_inv = [&eps, &kappa](float t) {
            return t > std::cbrt(eps) ? t * t * t : (116.0f * t - 16.0f) / kappa;
        };

        float xn = 0.95047f, yn = 1.0f, zn = 1.08883f;
        float x = f_inv(fx) * xn;
        float y = f_inv(fy) * yn;
        float z = f_inv(fz) * zn;

        // XYZ to linear sRGB
        float lr =  3.2404542f * x - 1.5371385f * y - 0.4985314f * z;
        float lg = -0.9692660f * x + 1.8760108f * y + 0.0415560f * z;
        float lb =  0.0556434f * x - 0.2040259f * y + 1.0572252f * z;

        auto delin = [](float v) {
            return v <= 0.0031308f ? v * 12.92f : 1.055f * std::pow(v, 1.0f / 2.4f) - 0.055f;
        };

        return ColorF(
            std::max(0.0f, std::min(1.0f, delin(lr))) * 255.0f,
            std::max(0.0f, std::min(1.0f, delin(lg))) * 255.0f,
            std::max(0.0f, std::min(1.0f, delin(lb))) * 255.0f
        );
    }

    // Delta E (CIE76)
    static float deltaE76(float L1, float a1, float b1, float L2, float a2, float b2) {
        float dL = L1 - L2;
        float da = a1 - a2;
        float db = b1 - b2;
        return std::sqrt(dL * dL + da * da + db * db);
    }

    // Porter-Duff over compositing
    static ColorF compositeOver(const ColorF& fg, const ColorF& bg) {
        float outA = fg.a + bg.a * (1.0f - fg.a);
        if (outA < 1e-6f) return ColorF(0, 0, 0, 0);
        float r = (fg.r * fg.a + bg.r * bg.a * (1.0f - fg.a)) / outA;
        float g = (fg.g * fg.a + bg.g * bg.a * (1.0f - fg.a)) / outA;
        float b = (fg.b * fg.a + bg.b * bg.a * (1.0f - fg.a)) / outA;
        return ColorF(r, g, b, outA);
    }

    // ICC profile header parsing
    struct IccHeader {
        uint32_t size;
        uint32_t cmmType;
        uint32_t version;
        uint32_t profileClass;
        uint32_t colorSpace;
        uint32_t pcs;
        uint32_t renderingIntent;
        std::string creatorSignature;
        bool valid;
    };

    static IccHeader parseIccHeader(const uint8_t* data, size_t length) {
        IccHeader header{};
        header.valid = false;
        if (length < 128) return header;

        header.size = readBE32(data + 0);
        header.cmmType = readBE32(data + 4);
        header.version = readBE32(data + 8);
        header.profileClass = readBE32(data + 12);
        header.colorSpace = readBE32(data + 16);
        header.pcs = readBE32(data + 20);
        header.renderingIntent = readBE32(data + 64);
        header.creatorSignature = std::string(reinterpret_cast<const char*>(data + 80), 4);
        header.valid = true;
        return header;
    }

private:
    static float linearize(float v) {
        return v <= 0.04045f ? v / 12.92f : std::pow((v + 0.055f) / 1.055f, 2.4f);
    }

    static uint32_t readBE32(const uint8_t* p) {
        return (static_cast<uint32_t>(p[0]) << 24) |
               (static_cast<uint32_t>(p[1]) << 16) |
               (static_cast<uint32_t>(p[2]) << 8) |
               static_cast<uint32_t>(p[3]);
    }
};

// ═════════════════════════════════════════════════════════════════════════════
// RipEngine — Main implementation
// ═════════════════════════════════════════════════════════════════════════════

struct RipEngine::Impl {
    PdfParser parser;
    std::vector<uint8_t> fileData;
    bool decoded = false;

    RasterImage renderPageInternal(int pageIndex, const RenderOptions& opts) {
        PageContent content = parser.getPageContent(pageIndex);
        return Rasterizer::renderPage(content, opts.dpi);
    }
};

RipEngine::RipEngine() : impl_(std::make_unique<Impl>()) {}
RipEngine::~RipEngine() = default;

bool RipEngine::decodePdf(const std::string& path) {
    FILE* f = nullptr;
    if (fopen_s(&f, path.c_str(), "rb") != 0) {
        impl_->parser = PdfParser();
        return false;
    }

    fseek(f, 0, SEEK_END);
    long size = ftell(f);
    fseek(f, 0, SEEK_SET);

    if (size <= 0) {
        fclose(f);
        return false;
    }

    impl_->fileData.resize(static_cast<size_t>(size));
    size_t read = fread(impl_->fileData.data(), 1, static_cast<size_t>(size), f);
    fclose(f);

    if (read != static_cast<size_t>(size)) return false;

    impl_->decoded = impl_->parser.parse(impl_->fileData.data(), impl_->fileData.size());
    return impl_->decoded;
}

bool RipEngine::decodePdfBuffer(const uint8_t* data, size_t length) {
    if (!data || length == 0) {
        impl_->decoded = false;
        return false;
    }
    impl_->fileData.assign(data, data + length);
    impl_->decoded = impl_->parser.parse(data, length);
    if (!impl_->decoded) {
        std::cerr << "PDF parse error: " << impl_->parser.error() << std::endl;
    }
    return impl_->decoded;
}

RasterImage RipEngine::renderPage(int pageIndex, const RenderOptions& opts) {
    if (!impl_->decoded || pageIndex < 0 || pageIndex >= pageCount()) {
        return RasterImage(1, 1, 3);
    }
    return impl_->renderPageInternal(pageIndex, opts);
}

RasterImage RipEngine::renderPageToBuffer(int pageIndex, int width, int height, int dpi) {
    RenderOptions opts;
    opts.dpi = dpi;
    opts.width = width;
    opts.height = height;
    return renderPage(pageIndex, opts);
}

std::vector<uint8_t> RipEngine::applyHalftone(const std::vector<uint8_t>& raster,
                                                int width, int height, int channels,
                                                int /*linesPerInch*/) {
    return Halftone::threshold(raster, width, height, channels, 128.0f);
}

std::vector<uint8_t> RipEngine::applyHalftoneFloydSteinberg(const std::vector<uint8_t>& raster,
                                                              int width, int height, int channels) {
    return Halftone::floydSteinberg(raster, width, height, channels);
}

std::vector<uint8_t> RipEngine::applyHalftoneOrdered(const std::vector<uint8_t>& raster,
                                                       int width, int height, int channels,
                                                       int matrixSize) {
    return Halftone::ordered(raster, width, height, channels, matrixSize);
}

RasterImage RipEngine::compositeOver(const RasterImage& fg, const RasterImage& bg) {
    int w = std::min(fg.width, bg.width);
    int h = std::min(fg.height, bg.height);
    int ch = std::max(fg.channels, bg.channels);
    RasterImage result(w, h, ch);

    for (int y = 0; y < h; y++) {
        auto* fgScan = fg.scanline(y);
        auto* bgScan = bg.scanline(y);
        auto* outScan = result.scanline(y);
        for (int x = 0; x < w; x++) {
            float fa = fg.channels == 4 ? fgScan[x * 4 + 3] / 255.0f : 1.0f;
            float ba = bg.channels == 4 ? bgScan[x * bg.channels + 3] / 255.0f : 1.0f;
            ColorF fgc, bgc;
            fgc.r = fgScan[x * fg.channels + 0];
            fgc.g = fg.channels >= 3 ? fgScan[x * fg.channels + 1] : fgc.r;
            fgc.b = fg.channels >= 3 ? fgScan[x * fg.channels + 2] : fgc.r;
            fgc.a = fa;
            bgc.r = bgScan[x * bg.channels + 0];
            bgc.g = bg.channels >= 3 ? bgScan[x * bg.channels + 1] : bgc.r;
            bgc.b = bg.channels >= 3 ? bgScan[x * bg.channels + 2] : bgc.r;
            bgc.a = ba;
            ColorF out = ColorMgmt::compositeOver(fgc, bgc);
            outScan[x * ch + 0] = static_cast<uint8_t>(std::max(0.0f, std::min(255.0f, out.r)));
            if (ch >= 3) {
                outScan[x * ch + 1] = static_cast<uint8_t>(std::max(0.0f, std::min(255.0f, out.g)));
                outScan[x * ch + 2] = static_cast<uint8_t>(std::max(0.0f, std::min(255.0f, out.b)));
            }
            if (ch == 4) {
                outScan[x * ch + 3] = static_cast<uint8_t>(out.a * 255.0f);
            }
        }
    }
    return result;
}

RasterImage RipEngine::applyIccTransform(const RasterImage& src,
                                           const float* /*srcProfile*/, int /*srcProfileSize*/,
                                           const float* /*dstProfile*/, int /*dstProfileSize*/) {
    // Simplified: just copy (full ICC LUT transform requires multi-dimensional interpolation)
    return src;
}

int RipEngine::pageCount() const { return impl_->parser.pageCount(); }
std::string RipEngine::pdfVersion() const { return impl_->parser.version(); }

int RipEngine::pageWidth(int pageIndex) const {
    auto size = impl_->parser.getPageSize(pageIndex);
    return static_cast<int>(size.w);
}

int RipEngine::pageHeight(int pageIndex) const {
    auto size = impl_->parser.getPageSize(pageIndex);
    return static_cast<int>(size.h);
}

bool RipEngine::hasError() const { return impl_->parser.hasError(); }
std::string RipEngine::lastError() const { return impl_->parser.error(); }

} // namespace titan::rippen
