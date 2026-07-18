# Titan Device SDK — C++ Reference

> **Version 2.0.0** — Header-only C++17 interface for building Titan-certified device drivers.

The Titan Device SDK defines the public C API that hardware partners implement to create device drivers. Drivers are compiled as WASM modules and loaded by the DeviceSync service at runtime.

## Installation

This is a header-only SDK. Copy `include/titan_device_sdk.h` into your project and include it:

```cpp
#include "titan_device_sdk.h"
```

No linking or build system changes are required. Your driver must be compiled to `wasm32-wasi` (or via Emscripten) to be loaded by Titan DeviceSync.

## Quick Start

```cpp
#include "titan_device_sdk.h"
#include <cstdio>

// Implement the required driver entry points.
// Titan DeviceSync calls these functions on your WASM module.

uint32_t titan_get_version(void) {
    return (TITAN_SDK_VERSION_MAJOR << 16)
         | (TITAN_SDK_VERSION_MINOR << 8)
         | TITAN_SDK_VERSION_PATCH;
}

TitanStatus titan_init(void) {
    // Initialize hardware, open serial ports, etc.
    return TITAN_OK;
}

TitanStatus titan_shutdown(void) {
    // Release resources.
    return TITAN_OK;
}

TitanStatus titan_get_device_info(TitanDeviceInfo* info) {
    std::snprintf(info->vendor, sizeof(info->vendor), "Acme Corp");
    std::snprintf(info->model, sizeof(info->model), "PrintJet 9000");
    std::snprintf(info->serialNumber, sizeof(info->serialNumber), "PJ9K-0042");
    std::snprintf(info->firmwareVersion, sizeof(info->firmwareVersion), "3.2.1");
    info->deviceType = TITAN_DEVICE_PRINTER;
    info->maxWidthMm = 610;
    info->maxHeightMm = 915;
    info->maxSpeedMmPerSec = 300;
    info->dpi = 1440;
    info->colorChannels = 8;
    info->supportsDuplex = 0;
    info->supportsAutoSheetFeed = 1;
    return TITAN_OK;
}

TitanStatus titan_get_status(void) {
    return TITAN_OK; // TITAN_OK = ready
}

int main() {
    uint32_t ver = titan_get_version();
    std::printf("Driver version: %d.%d.%d\n",
        (ver >> 16) & 0xFF, (ver >> 8) & 0xFF, ver & 0xFF);

    titan_init();

    TitanDeviceInfo info{};
    titan_get_device_info(&info);
    std::printf("Device: %s %s (S/N: %s)\n", info.vendor, info.model, info.serialNumber);
    std::printf("Print area: %d x %d mm @ %d dpi\n", info.maxWidthMm, info.maxHeightMm, info.dpi);

    TitanStatus status = titan_get_status();
    if (status != TITAN_OK) {
        std::fprintf(stderr, "Device not ready: %d\n", status);
    }

    titan_shutdown();
    return 0;
}
```

## Submitting and Monitoring Jobs

```cpp
#include "titan_device_sdk.h"
#include <cstdio>
#include <thread>
#include <chrono>

// Callback invoked by DeviceSync for asynchronous events.
static void on_event(uint32_t jobId, const char* event, const char* data) {
    std::printf("[Job %u] event=%s data=%s\n", jobId, event, data);
}

void print_example() {
    titan_register_event_callback(on_event);

    // Build a print job request.
    // In practice, `data` points to rasterized bitmap data managed by DeviceSync.
    TitanJobRequest request{};
    request.type      = TITAN_JOB_PRINT;
    request.widthMm   = 300;
    request.heightMm  = 200;
    request.resolution = 720;
    request.passCount = 4;
    request.doubleSided = 0;
    // request.data and request.dataSize are set by DeviceSync before calling titan_start_job.

    uint32_t jobId = 0;
    TitanStatus rc = titan_start_job(&request, &jobId);
    if (rc != TITAN_OK) {
        std::fprintf(stderr, "Failed to start job: %d\n", rc);
        return;
    }
    std::printf("Job %u started\n", jobId);

    // Poll status until completion.
    TitanJobStatus status{};
    do {
        std::this_thread::sleep_for(std::chrono::seconds(1));
        rc = titan_get_job_status(jobId, &status);
        if (rc != TITAN_OK) break;

        std::printf("  [%u%%] state=%d pass=%s ETA=%us\n",
            status.progressPercent, status.state,
            status.currentPass, status.estimatedSecondsRemaining);

        if (status.state == TITAN_JOB_PAUSED) {
            titan_resume_job(jobId);
        }
    } while (status.state == TITAN_JOB_RUNNING || status.state == TITAN_JOB_QUEUED);

    if (status.state == TITAN_JOB_FAILED) {
        std::fprintf(stderr, "Job %u failed\n", jobId);
    } else if (status.state == TITAN_JOB_COMPLETED) {
        std::printf("Job %u completed in %us\n", jobId, status.elapsedSeconds);
    }
}
```

## Color Management

```cpp
#include "titan_device_sdk.h"
#include <cstdio>

// Example: query ink levels to determine if color calibration is feasible.
void color_management_example() {
    TitanInkLevel levels[12];
    uint32_t count = 12;

    TitanStatus rc = titan_get_ink_levels(levels, &count);
    if (rc != TITAN_OK) {
        std::fprintf(stderr, "Cannot read ink levels: %d\n", rc);
        return;
    }

    std::printf("Ink channels (%u):\n", count);
    bool lowInk = false;
    for (uint32_t i = 0; i < count; i++) {
        std::printf("  %-12s %3u%% remaining  (%u/%u ml)\n",
            levels[i].channelName,
            levels[i].percentRemaining,
            levels[i].capacityMl - levels[i].consumedMl,
            levels[i].capacityMl);

        if (levels[i].percentRemaining < 10) {
            lowInk = true;
        }
    }

    if (lowInk) {
        std::fprintf(stderr, "Warning: one or more channels below 10%%\n");
        return;
    }

    // Run color calibration once ink levels are confirmed.
    rc = titan_calibrate_color();
    if (rc == TITAN_OK) {
        std::printf("Color calibration complete\n");
    } else {
        std::fprintf(stderr, "Color calibration failed: %d\n", rc);
    }
}

// Example: retrieve an embedded media profile.
void media_profile_example() {
    char profileId[128];
    TitanStatus rc = titan_get_media_profile(profileId, sizeof(profileId));
    if (rc == TITAN_OK) {
        std::printf("Detected media profile: %s\n", profileId);
    } else {
        std::printf("No embedded media profile available\n");
    }
}
```

## Cutter Configuration

```cpp
#include "titan_device_sdk.h"
#include <cstdio>
#include <vector>

void cutter_example() {
    // Home the blade to origin.
    TitanStatus rc = titan_home_blade();
    if (rc != TITAN_OK) {
        std::fprintf(stderr, "Home failed: %d\n", rc);
        return;
    }

    // Calibrate the cutting origin against registration marks.
    rc = titan_calibrate_origin();
    if (rc != TITAN_OK) {
        std::fprintf(stderr, "Origin calibration failed: %d\n", rc);
        return;
    }

    // Set blade parameters.
    rc = titan_set_cut_force(250); // 250gf — suitable for vinyl
    if (rc != TITAN_OK) {
        std::fprintf(stderr, "Set force failed: %d\n", rc);
        return;
    }

    rc = titan_set_cut_speed(100); // 100 mm/s
    if (rc != TITAN_OK) {
        std::fprintf(stderr, "Set speed failed: %d\n", rc);
        return;
    }

    // Submit a cut job.
    TitanJobRequest request{};
    request.type     = TITAN_JOB_CUT;
    request.widthMm  = 400;
    request.heightMm = 300;
    // DeviceSync populates request.data with the cut path data.

    uint32_t jobId = 0;
    rc = titan_start_job(&request, &jobId);
    if (rc != TITAN_OK) {
        std::fprintf(stderr, "Cut job start failed: %d\n", rc);
        return;
    }

    std::printf("Cut job %u started (250gf, 100mm/s)\n", jobId);
}

// Example: retrieve scan-and-cut contour data (optional method).
void contour_cut_example() {
    TitanPath contour{};
    TitanStatus rc = titan_get_contour_data(&contour);
    if (rc == TITAN_OK) {
        std::printf("Contour has %u points (closed=%u)\n", contour.count, contour.closed);
        for (uint32_t i = 0; i < contour.count; i++) {
            std::printf("  [%.2f, %.2f]\n", contour.points[i].x, contour.points[i].y);
        }
        // Pass contour data into a cut job request via DeviceSync.
    } else {
        std::printf("Contour scan not supported on this device\n");
    }
}
```

## Calibration and Maintenance

```cpp
#include "titan_device_sdk.h"
#include <cstdio>

void calibration_example() {
    // Run head cleaning to clear dried ink.
    std::printf("Running head cleaning...\n");
    TitanStatus rc = titan_clean_heads();
    if (rc != TITAN_OK) {
        std::fprintf(stderr, "Head cleaning failed: %d\n", rc);
        return;
    }
    std::printf("Head cleaning complete\n");

    // Run full color calibration.
    std::printf("Running color calibration...\n");
    rc = titan_calibrate_color();
    if (rc != TITAN_OK) {
        std::fprintf(stderr, "Color calibration failed: %d\n", rc);
        return;
    }
    std::printf("Color calibration complete\n");

    // Check device is ready after calibration.
    rc = titan_get_status();
    switch (rc) {
        case TITAN_OK:
            std::printf("Device ready\n");
            break;
        case TITAN_ERROR_NOT_READY:
            std::fprintf(stderr, "Device still warming up\n");
            break;
        case TITAN_ERROR_LOW_INK:
            std::fprintf(stderr, "Cannot calibrate — ink too low\n");
            break;
        default:
            std::fprintf(stderr, "Device error: %d\n", rc);
            break;
    }
}
```

## Telemetry and Ink Monitoring

```cpp
#include "titan_device_sdk.h"
#include <cstdio>

static void telemetry_callback(uint32_t jobId, const char* event, const char* data) {
    if (std::strcmp(event, "ink_low") == 0) {
        std::fprintf(stderr, "ALERT: ink low on channel %s\n", data);
    } else if (std::strcmp(event, "temperature") == 0) {
        std::printf("Printhead temperature: %s C\n", data);
    } else if (std::strcmp(event, "progress") == 0) {
        std::printf("Progress: %s%%\n", data);
    }
}

void telemetry_example() {
    titan_register_event_callback(telemetry_callback);

    // Poll ink levels periodically.
    TitanInkLevel levels[12];
    uint32_t count = 12;

    titan_get_ink_levels(levels, &count);

    for (uint32_t i = 0; i < count; i++) {
        if (levels[i].percentRemaining < 15) {
            std::fprintf(stderr, "LOW: %s at %u%%\n",
                levels[i].channelName, levels[i].percentRemaining);
        }
    }
}
```

## Error Handling

The SDK uses `TitanStatus` return codes. Always check the return value:

```cpp
TitanStatus rc = titan_start_job(&request, &jobId);
switch (rc) {
    case TITAN_OK:                /* success */                    break;
    case TITAN_ERROR:             /* generic error */              break;
    case TITAN_ERROR_NOT_READY:   /* device initializing */        break;
    case TITAN_ERROR_BUSY:        /* another job is running */     break;
    case TITAN_ERROR_INVALID_ARG: /* bad request parameters */     break;
    case TITAN_ERROR_NO_MEDIA:    /* no media loaded */            break;
    case TITAN_ERROR_LOW_INK:     /* ink too low to proceed */     break;
    case TITAN_ERROR_COMM:        /* communication failure */      break;
    case TITAN_ERROR_HARDWARE:    /* hardware fault */             break;
    default:
        std::fprintf(stderr, "Unknown status: %d\n", rc);
        break;
}
```

## API Reference

### Constants

| Constant | Value | Description |
|----------|-------|-------------|
| `TITAN_SDK_VERSION_MAJOR` | `2` | Major version |
| `TITAN_SDK_VERSION_MINOR` | `0` | Minor version |
| `TITAN_SDK_VERSION_PATCH` | `0` | Patch version |

### Enumerations

| Type | Values |
|------|--------|
| `TitanStatus` | `TITAN_OK (0)`, `TITAN_ERROR (-1)`, `TITAN_ERROR_NOT_READY (-2)`, `TITAN_ERROR_BUSY (-3)`, `TITAN_ERROR_INVALID_ARG (-4)`, `TITAN_ERROR_NO_MEDIA (-5)`, `TITAN_ERROR_LOW_INK (-6)`, `TITAN_ERROR_COMM (-7)`, `TITAN_ERROR_HARDWARE (-8)` |
| `TitanDeviceType` | `TITAN_DEVICE_PRINTER (0)`, `TITAN_DEVICE_CUTTER (1)`, `TITAN_DEVICE_PRINT_AND_CUT (2)`, `TITAN_DEVICE_SCANNER (3)`, `TITAN_DEVICE_LAMINATOR (4)` |
| `TitanJobType` | `TITAN_JOB_PRINT (0)`, `TITAN_JOB_CUT (1)`, `TITAN_JOB_SCAN (2)`, `TITAN_JOB_CLEAN (3)`, `TITAN_JOB_CALIBRATE (4)` |
| `TitanJobState` | `TITAN_JOB_IDLE (0)`, `TITAN_JOB_QUEUED (1)`, `TITAN_JOB_RUNNING (2)`, `TITAN_JOB_PAUSED (3)`, `TITAN_JOB_COMPLETED (4)`, `TITAN_JOB_FAILED (5)`, `TITAN_JOB_CANCELLED (6)` |

### Structures

| Struct | Fields | Description |
|--------|--------|-------------|
| `TitanDeviceInfo` | `vendor[64]`, `model[64]`, `serialNumber[64]`, `firmwareVersion[32]`, `deviceType`, `maxWidthMm`, `maxHeightMm`, `maxSpeedMmPerSec`, `dpi`, `colorChannels`, `supportsDuplex`, `supportsAutoSheetFeed` | Static device information |
| `TitanInkLevel` | `channelName[32]`, `percentRemaining`, `capacityMl`, `consumedMl` | Per-channel ink level |
| `TitanJobStatus` | `jobId`, `type`, `state`, `progressPercent`, `estimatedSecondsRemaining`, `elapsedSeconds`, `currentPass[64]` | Job progress snapshot |
| `TitanJobRequest` | `jobId`, `type`, `data`, `dataSize`, `widthMm`, `heightMm`, `resolution`, `passCount`, `doubleSided` | Job submission parameters |
| `TitanPoint` | `x`, `y` | 2D coordinate (float) |
| `TitanPath` | `points` (TitanPoint*), `count`, `closed` | Ordered point list for cut/scan paths |

### Callback Type

| Type | Signature | Description |
|------|-----------|-------------|
| `TitanEventCallback` | `void (*)(uint32_t jobId, const char* event, const char* data)` | Asynchronous event handler registered via `titan_register_event_callback` |

### Required Functions

| Function | Signature | Returns | Description |
|----------|-----------|---------|-------------|
| `titan_get_version` | `uint32_t titan_get_version(void)` | Packed version | SDK version: `(major << 16) \| (minor << 8) \| patch` |
| `titan_init` | `TitanStatus titan_init(void)` | `TITAN_OK` | Initialize the driver and hardware |
| `titan_shutdown` | `TitanStatus titan_shutdown(void)` | `TITAN_OK` | Shut down and release resources |
| `titan_get_device_info` | `TitanStatus titan_get_device_info(TitanDeviceInfo* info)` | `TITAN_OK` | Fill device info struct |
| `titan_get_status` | `TitanStatus titan_get_status(void)` | `TITAN_OK` or error | Check if device is ready |
| `titan_start_job` | `TitanStatus titan_start_job(const TitanJobRequest* request, uint32_t* jobId)` | `TITAN_OK` | Submit a new job |
| `titan_pause_job` | `TitanStatus titan_pause_job(uint32_t jobId)` | `TITAN_OK` | Pause a running job |
| `titan_resume_job` | `TitanStatus titan_resume_job(uint32_t jobId)` | `TITAN_OK` | Resume a paused job |
| `titan_cancel_job` | `TitanStatus titan_cancel_job(uint32_t jobId)` | `TITAN_OK` | Cancel a job |
| `titan_get_job_status` | `TitanStatus titan_get_job_status(uint32_t jobId, TitanJobStatus* status)` | `TITAN_OK` | Query job progress |
| `titan_get_ink_levels` | `TitanStatus titan_get_ink_levels(TitanInkLevel* levels, uint32_t* count)` | `TITAN_OK` | Read all ink channel levels |
| `titan_set_cut_force` | `TitanStatus titan_set_cut_force(uint32_t forceGrams)` | `TITAN_OK` | Set blade force (0–500gf) |
| `titan_set_cut_speed` | `TitanStatus titan_set_cut_speed(uint32_t speedMmPerSec)` | `TITAN_OK` | Set cutting speed (mm/s) |
| `titan_home_blade` | `TitanStatus titan_home_blade(void)` | `TITAN_OK` | Return blade to origin |
| `titan_calibrate_origin` | `TitanStatus titan_calibrate_origin(void)` | `TITAN_OK` | Calibrate cutting origin |
| `titan_clean_heads` | `TitanStatus titan_clean_heads(void)` | `TITAN_OK` | Run printhead cleaning cycle |
| `titan_calibrate_color` | `TitanStatus titan_calibrate_color(void)` | `TITAN_OK` | Run color calibration |
| `titan_register_event_callback` | `void titan_register_event_callback(TitanEventCallback callback)` | — | Register async event handler |

### Optional Functions

| Function | Signature | Returns | Description |
|----------|-----------|---------|-------------|
| `titan_get_contour_data` | `TitanStatus titan_get_contour_data(TitanPath* path)` | `TITAN_OK` or `TITAN_ERROR` | Get contour path for scan-and-cut |
| `titan_get_media_profile` | `TitanStatus titan_get_media_profile(char* profileId, uint32_t maxLen)` | `TITAN_OK` or `TITAN_ERROR` | Read embedded media profile ID |
