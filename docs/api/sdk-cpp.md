# Titan C++ SDK — API Reference

## IDeviceDriver Interface

```cpp
namespace titan {

class IDeviceDriver {
public:
    virtual ~IDeviceDriver() = default;

    virtual DeviceInfo getInfo() const = 0;
    virtual Result<void> connect(const ConnectionParams& params) = 0;
    virtual Result<void> disconnect() = 0;
    virtual Result<void> sendJob(JobStream& stream) = 0;
    virtual Result<void> cancelJob() = 0;
    virtual DeviceStatus getStatus() const = 0;
};

} // namespace titan
```

## Core Types

```cpp
struct DeviceInfo {
    std::string vendor;
    std::string model;
    DeviceType type;
    std::vector<Protocol> protocols;
};

enum class DeviceType { Printer, Cutter, PrintAndCut };
enum class Protocol { USB, Ethernet, WiFi };

struct ConnectionParams {
    std::string address;     // IP, serial port, or USB VID:PID
    Protocol protocol;
    std::map<std::string, std::string> options;
};

struct DeviceStatus {
    DeviceState state;
    float inkLevelsPercent;
    std::optional<std::string> currentJobId;
    float jobProgress;
    std::vector<std::string> errorCodes;
};

enum class DeviceState { Idle, Busy, Error, Offline };

template <typename T>
class Result {
public:
    static Result<T> Ok(T value);
    static Result<T> Err(std::string error);
    bool isOk() const;
    T& value();
    const std::string& error() const;
};
```

## Driver Export Macro

```cpp
// Required at the bottom of your driver implementation file
TITAN_EXPORT_DRIVER(YourDriverClass)
```

This macro generates the C ABI entry points that DeviceSync's driver loader calls to instantiate your driver.

## JobStream

```cpp
class JobStream {
public:
    // Read the next chunk of job data (raster tiles, vector path data, etc.)
    std::optional<std::vector<uint8_t>> nextChunk();
    bool isFinal() const;
    size_t totalSize() const;
};
```

## Building Your Driver

See [`sdk/cpp/README.md`](../../sdk/cpp/README.md) and [`docs/guides/adding-device-driver.md`](../guides/adding-device-driver.md).
