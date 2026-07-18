// ─────────────────────────────────────────────────────────────────────────────
// windows_spooler.cc — N-API Direct-to-Printer spooling via Win32 WinSpool.
// Streams binary raster buffers straight down USB/Ethernet without disk I/O.
// Built as a Node.js native addon via node-gyp or cmake-js.
// ─────────────────────────────────────────────────────────────────────────────

#include <napi.h>
#include <windows.h>
#include <winspool.h>
#include <string>
#include <vector>
#include <mutex>
#include <atomic>

// ── Spooler state ─────────────────────────────────────────────────────────────

static std::atomic<uint64_t> g_totalBytesSpooled{0};
static std::atomic<uint32_t> g_totalJobsSpooled{0};
static std::atomic<uint32_t> g_connectionErrors{0};
static std::mutex g_statsMutex;

// ── Async spooler worker ─────────────────────────────────────────────────────

class SpoolerWorker : public Napi::AsyncWorker {
public:
    SpoolerWorker(
        Napi::Function& callback,
        const std::wstring& printerName,
        const uint8_t* data,
        size_t dataSize,
        const std::wstring& jobName
    ) : Napi::AsyncWorker(callback),
        printer_name(printerName),
        job_name(jobName),
        data_size(dataSize),
        success(false),
        bytes_written(0)
    {
        raw_buffer = new uint8_t[dataSize];
        std::memcpy(raw_buffer, data, dataSize);
    }

    ~SpoolerWorker() {
        delete[] raw_buffer;
    }

    void Execute() override {
        HANDLE hPrinter = nullptr;

        if (!OpenPrinterW(const_cast<LPWSTR>(printer_name.c_str()), &hPrinter, nullptr)) {
            g_connectionErrors++;
            SetError("Failed to open printer: " + printer_name);
            return;
        }

        DOC_INFO_1W docInfo;
        docInfo.pDocName = const_cast<LPWSTR>(job_name.c_str());
        docInfo.pOutputFile = nullptr;
        docInfo.pDatatype = const_cast<LPWSTR>(L"RAW");

        if (!StartDocPrinterW(hPrinter, 1, reinterpret_cast<LPBYTE>(&docInfo))) {
            ClosePrinter(hPrinter);
            g_connectionErrors++;
            SetError("StartDocPrinter failed");
            return;
        }

        if (!StartPagePrinter(hPrinter)) {
            EndDocPrinter(hPrinter);
            ClosePrinter(hPrinter);
            g_connectionErrors++;
            SetError("StartPagePrinter failed");
            return;
        }

        // Stream the multi-bit binary raster pattern directly to the device port
        DWORD written = 0;
        BOOL ok = WritePrinter(hPrinter, raw_buffer, static_cast<DWORD>(data_size), &written);
        bytes_written = written;

        EndPagePrinter(hPrinter);
        EndDocPrinter(hPrinter);
        ClosePrinter(hPrinter);

        if (!ok) {
            g_connectionErrors++;
            SetError("WritePrinter failed");
            return;
        }

        g_totalBytesSpooled += bytes_written;
        g_totalJobsSpooled++;
        success = true;
    }

    void OnOK() override {
        Napi::HandleScope scope(Env());
        Napi::Object result = Napi::Object::New(Env());
        result.Set("success", Napi::Boolean::New(Env(), success));
        result.Set("bytesWritten", Napi::Number::New(Env(), static_cast<double>(bytes_written)));
        result.Set("printerName", Napi::String::New(Env(), printer_name.begin(), printer_name.end()));
        Callback().Call({Env().Null(), result});
    }

    void OnError(const Napi::Error& err) override {
        Napi::HandleScope scope(Env());
        Napi::Object result = Napi::Object::New(Env());
        result.Set("success", Napi::Boolean::New(Env(), false));
        result.Set("error", Napi::String::New(Env(), err.Message()));
        Callback().Call({Env().Null(), result});
    }

private:
    std::wstring printer_name;
    std::wstring job_name;
    uint8_t* raw_buffer;
    size_t data_size;
    bool success;
    DWORD bytes_written;
};

// ── N-API exported functions ──────────────────────────────────────────────────

/// Spool a buffer directly to a Windows printer (async, non-blocking).
Napi::Value SpoolDirectToPrinter(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();

    if (info.Length() < 3) {
        Napi::TypeError::New(env, "Expected (printerName, buffer, callback)")
            .ThrowAsJavaScriptException();
        return env.Undefined();
    }

    // Arg 0: printer name (UTF-16 string)
    std::wstring printerName;
    if (info[0].IsString()) {
        std::string utf8 = info[0].As<Napi::String>().Utf8Value();
        printerName = std::wstring(utf8.begin(), utf8.end());
    } else {
        Napi::TypeError::New(env, "printerName must be a string").ThrowAsJavaScriptException();
        return env.Undefined();
    }

    // Arg 1: data buffer
    if (!info[1].IsBuffer()) {
        Napi::TypeError::New(env, "buffer must be a Buffer").ThrowAsJavaScriptException();
        return env.Undefined();
    }
    Napi::Buffer<uint8_t> buffer = info[1].As<Napi::Buffer<uint8_t>>();

    // Arg 2: callback
    if (!info[2].IsFunction()) {
        Napi::TypeError::New(env, "callback must be a function").ThrowAsJavaScriptException();
        return env.Undefined();
    }
    Napi::Function callback = info[2].As<Napi::Function>();

    // Arg 3 (optional): job name
    std::wstring jobName = L"Titan PrintSync Job";
    if (info.Length() > 3 && info[3].IsString()) {
        std::string jn = info[3].As<Napi::String>().Utf8Value();
        jobName = std::wstring(jn.begin(), jn.end());
    }

    SpoolerWorker* worker = new SpoolerWorker(
        callback, printerName, buffer.Data(), buffer.Length(), jobName
    );
    worker->Queue();

    return env.Undefined();
}

/// List available Windows printers (sync, fast).
Napi::Value ListAvailablePrinters(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();

    DWORD needed = 0;
    DWORD returned = 0;

    // First call to get required buffer size
    EnumPrintersW(PRINTER_ENUM_LOCAL | PRINTER_ENUM_CONNECTIONS,
                  nullptr, 2, nullptr, 0, &needed, &returned);

    if (needed == 0) {
        return Napi::Array::New(env, 0);
    }

    std::vector<uint8_t> buffer(needed);
    if (!EnumPrintersW(PRINTER_ENUM_LOCAL | PRINTER_ENUM_CONNECTIONS,
                       nullptr, 2, buffer.data(), needed, &needed, &returned)) {
        return Napi::Array::New(env, 0);
    }

    PRINTER_INFO_2W* printers = reinterpret_cast<PRINTER_INFO_2W*>(buffer.data());
    Napi::Array result = Napi::Array::New(env, returned);

    for (DWORD i = 0; i < returned; i++) {
        Napi::Object printer = Napi::Object::New(env);
        std::wstring name(printers[i].pPrinterName);
        std::wstring port(printers[i].pPortName);
        std::wstring driver(printers[i].pDriverName);

        printer.Set("name", Napi::String::New(env, name.begin(), name.end()));
        printer.Set("port", Napi::String::New(env, port.begin(), port.end()));
        printer.Set("driver", Napi::String::New(env, driver.begin(), driver.end()));
        printer.Set("status", Napi::Number::New(env, printers[i].Status));
        printer.Set("isDefault", Napi::Boolean::New(env, printers[i].Attributes & PRINTER_ATTRIBUTE_DEFAULT));

        result.Set(i, printer);
    }

    return result;
}

/// Get spooler statistics (sync).
Napi::Value GetSpoolerStats(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();
    Napi::Object stats = Napi::Object::New(env);
    stats.Set("totalBytesSpooled", Napi::Number::New(env, static_cast<double>(g_totalBytesSpooled.load())));
    stats.Set("totalJobsSpooled", Napi::Number::New(env, g_totalJobsSpooled.load()));
    stats.Set("connectionErrors", Napi::Number::New(env, g_connectionErrors.load()));
    return stats;
}

/// Module initialization
Napi::Object InitSpooler(Napi::Env env, Napi::Object exports) {
    exports.Set(Napi::String::New(env, "spoolDirectToPrinter"),
                Napi::Function::New(env, SpoolDirectToPrinter));
    exports.Set(Napi::String::New(env, "listAvailablePrinters"),
                Napi::Function::New(env, ListAvailablePrinters));
    exports.Set(Napi::String::New(env, "getSpoolerStats"),
                Napi::Function::New(env, GetSpoolerStats));
    return exports;
}

NODE_API_MODULE(devicesync, InitSpooler)
