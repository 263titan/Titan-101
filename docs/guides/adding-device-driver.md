# Adding a New Device Driver

This guide walks through creating a new device driver for Titan DeviceSync using the Titan C++ SDK.

## Prerequisites

- Titan C++ SDK installed (see [`sdk/cpp/README.md`](../../sdk/cpp/README.md))
- Device communication protocol documentation from the manufacturer
- Physical access to the device for testing

## Step 1 — Create the Driver Project

```bash
# From the SDK directory
titan-sdk create-driver --name "my-printer" --type printer
cd my-printer
```

## Step 2 — Implement the IDeviceDriver Interface

```cpp
#include <titan/devicesync/driver.hpp>
#include <titan/devicesync/job_stream.hpp>

class MyPrinterDriver : public titan::IDeviceDriver {
public:
    // Return device metadata
    titan::DeviceInfo getInfo() const override {
        return {
            .vendor = "MyBrand",
            .model = "MyPrinter Pro 64",
            .type = titan::DeviceType::Printer,
            .protocols = {titan::Protocol::USB, titan::Protocol::Ethernet},
        };
    }

    // Connect to the device
    titan::Result<void> connect(const titan::ConnectionParams& params) override {
        // Open USB/TCP connection
    }

    // Stream a print job to the device
    titan::Result<void> sendJob(titan::JobStream& stream) override {
        // Read raster chunks from stream and write to device
    }

    // Return current device status
    titan::DeviceStatus getStatus() const override {
        // Query device for ink levels, errors, etc.
    }

    // Cancel an in-progress job
    titan::Result<void> cancelJob() override { ... }
};

TITAN_EXPORT_DRIVER(MyPrinterDriver)
```

## Step 3 — Build the Driver

```bash
cmake -B build -S . -DCMAKE_BUILD_TYPE=Release
cmake --build build
# Output: build/my-printer.ttd (unsigned)
```

## Step 4 — Test Locally

```bash
# Load the unsigned driver into a dev DeviceSync instance
pnpm nx serve devicesync -- --dev-driver=./build/my-printer.ttd

# Run the driver test suite
pnpm nx run tests-hardware:driver -- --driver=my-printer
```

## Step 5 — Submit for Certification

Once all tests pass, submit for Titan Device Certified™ review:

```bash
titan-sdk submit-driver --package=build/my-printer.ttd --email=you@company.com
```

Titan will review, run the certification test suite, and return a signed `.ttd` package within 10 business days.
