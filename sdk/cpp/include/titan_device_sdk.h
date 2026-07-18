/**
 * @file titan_device_sdk.h
 * @brief Titan Device SDK — Public API for hardware partner drivers
 *
 * This header defines the public interface that device manufacturers implement
 * to create Titan-certified drivers. Drivers are compiled as WASM modules
 * loaded by the DeviceSync service.
 *
 * @version 2.0.0
 * @date 2026-07-15
 *
 * @section requirements Requirements
 * - C++17 or later
 * - WASM target (wasm32-wasi or emscripten)
 * - Titan Device SDK v2.0 API surface
 *
 * @section certification Certification
 * Drivers must implement all required methods and pass the Titan Device Certified™
 * test suite before being published to the driver registry.
 */

#ifndef TITAN_DEVICE_SDK_H
#define TITAN_DEVICE_SDK_H

#include <cstdint>
#include <cstddef>
#include <cstring>

#ifdef __cplusplus
extern "C" {
#endif

// ── Version ────────────────────────────────────────────────────────────────

#define TITAN_SDK_VERSION_MAJOR 2
#define TITAN_SDK_VERSION_MINOR 0
#define TITAN_SDK_VERSION_PATCH 0

// ── Status Codes ───────────────────────────────────────────────────────────

typedef enum {
    TITAN_OK                = 0,
    TITAN_ERROR             = -1,
    TITAN_ERROR_NOT_READY   = -2,
    TITAN_ERROR_BUSY        = -3,
    TITAN_ERROR_INVALID_ARG = -4,
    TITAN_ERROR_NO_MEDIA    = -5,
    TITAN_ERROR_LOW_INK     = -6,
    TITAN_ERROR_COMM        = -7,
    TITAN_ERROR_HARDWARE    = -8,
} TitanStatus;

// ── Device Types ───────────────────────────────────────────────────────────

typedef enum {
    TITAN_DEVICE_PRINTER       = 0,
    TITAN_DEVICE_CUTTER        = 1,
    TITAN_DEVICE_PRINT_AND_CUT = 2,
    TITAN_DEVICE_SCANNER       = 3,
    TITAN_DEVICE_LAMINATOR     = 4,
} TitanDeviceType;

// ── Job Types ──────────────────────────────────────────────────────────────

typedef enum {
    TITAN_JOB_PRINT    = 0,
    TITAN_JOB_CUT      = 1,
    TITAN_JOB_SCAN     = 2,
    TITAN_JOB_CLEAN    = 3,
    TITAN_JOB_CALIBRATE = 4,
} TitanJobType;

// ── Job States ─────────────────────────────────────────────────────────────

typedef enum {
    TITAN_JOB_IDLE       = 0,
    TITAN_JOB_QUEUED     = 1,
    TITAN_JOB_RUNNING    = 2,
    TITAN_JOB_PAUSED     = 3,
    TITAN_JOB_COMPLETED  = 4,
    TITAN_JOB_FAILED     = 5,
    TITAN_JOB_CANCELLED  = 6,
} TitanJobState;

// ── Data Structures ────────────────────────────────────────────────────────

typedef struct {
    char vendor[64];
    char model[64];
    char serialNumber[64];
    char firmwareVersion[32];
    TitanDeviceType deviceType;
    uint32_t maxWidthMm;
    uint32_t maxHeightMm;
    uint32_t maxSpeedMmPerSec;
    uint32_t dpi;
    uint32_t colorChannels;
    uint8_t  supportsDuplex;
    uint8_t  supportsAutoSheetFeed;
} TitanDeviceInfo;

typedef struct {
    char     channelName[32];
    uint8_t  percentRemaining;
    uint32_t capacityMl;
    uint32_t consumedMl;
} TitanInkLevel;

typedef struct {
    uint32_t jobId;
    TitanJobType type;
    TitanJobState state;
    uint32_t progressPercent;
    uint32_t estimatedSecondsRemaining;
    uint32_t elapsedSeconds;
    char     currentPass[64];
} TitanJobStatus;

typedef struct {
    uint32_t jobId;
    TitanJobType type;
    const void* data;
    uint32_t dataSize;
    uint32_t widthMm;
    uint32_t heightMm;
    uint32_t resolution;
    uint32_t passCount;
    uint8_t  doubleSided;
} TitanJobRequest;

typedef struct {
    float x;
    float y;
} TitanPoint;

typedef struct {
    TitanPoint* points;
    uint32_t    count;
    uint8_t     closed;
} TitanPath;

// ── Event Callbacks ────────────────────────────────────────────────────────

typedef void (*TitanEventCallback)(uint32_t jobId, const char* event, const char* data);

// ── Driver Interface (Required Methods) ────────────────────────────────────

/**
 * @brief Get SDK version
 * @return Packed version: (major << 16) | (minor << 8) | patch
 */
uint32_t titan_get_version(void);

/**
 * @brief Initialize the driver
 * @return TITAN_OK on success
 */
TitanStatus titan_init(void);

/**
 * @brief Shutdown the driver and release resources
 * @return TITAN_OK on success
 */
TitanStatus titan_shutdown(void);

/**
 * @brief Get device information
 * @param info Pointer to device info struct to fill
 * @return TITAN_OK on success
 */
TitanStatus titan_get_device_info(TitanDeviceInfo* info);

/**
 * @brief Get current device status
 * @return TITAN_OK if ready, TITAN_ERROR_NOT_READY if busy, etc.
 */
TitanStatus titan_get_status(void);

// ── Job Management (Required) ─────────────────────────────────────────────

/**
 * @brief Start a new job
 * @param request Job request parameters
 * @param jobId Output: assigned job ID
 * @return TITAN_OK on success
 */
TitanStatus titan_start_job(const TitanJobRequest* request, uint32_t* jobId);

/**
 * @brief Pause the current job
 * @param jobId Job to pause
 * @return TITAN_OK on success
 */
TitanStatus titan_pause_job(uint32_t jobId);

/**
 * @brief Resume a paused job
 * @param jobId Job to resume
 * @return TITAN_OK on success
 */
TitanStatus titan_resume_job(uint32_t jobId);

/**
 * @brief Cancel the current job
 * @param jobId Job to cancel
 * @return TITAN_OK on success
 */
TitanStatus titan_cancel_job(uint32_t jobId);

/**
 * @brief Get job status and progress
 * @param jobId Job to query
 * @param status Output: current status
 * @return TITAN_OK on success
 */
TitanStatus titan_get_job_status(uint32_t jobId, TitanJobStatus* status);

// ── Ink Levels (Required for printers) ────────────────────────────────────

/**
 * @brief Get ink levels for all channels
 * @param levels Output: array of ink levels
 * @param count Input/output: array size
 * @return TITAN_OK on success
 */
TitanStatus titan_get_ink_levels(TitanInkLevel* levels, uint32_t* count);

// ── Cutter Methods (Required for cutters) ─────────────────────────────────

/**
 * @brief Set cutting force (0-500gf)
 * @param forceGrams Force in grams
 * @return TITAN_OK on success
 */
TitanStatus titan_set_cut_force(uint32_t forceGrams);

/**
 * @brief Set cutting speed (mm/sec)
 * @param speedMmPerSec Speed in mm/s
 * @return TITAN_OK on success
 */
TitanStatus titan_set_cut_speed(uint32_t speedMmPerSec);

/**
 * @brief Home the blade to origin
 * @return TITAN_OK on success
 */
TitanStatus titan_home_blade(void);

/**
 * @brief Calibrate the cutting origin
 * @return TITAN_OK on success
 */
TitanStatus titan_calibrate_origin(void);

// ── Calibration (Required) ────────────────────────────────────────────────

/**
 * @brief Run head cleaning cycle
 * @return TITAN_OK on success
 */
TitanStatus titan_clean_heads(void);

/**
 * @brief Run color calibration
 * @return TITAN_OK on success
 */
TitanStatus titan_calibrate_color(void);

// ── Telemetry Events (Required) ───────────────────────────────────────────

/**
 * @brief Register an event callback
 * @param callback Function to call on events
 */
void titan_register_event_callback(TitanEventCallback callback);

// ── Optional Methods ───────────────────────────────────────────────────────

/**
 * @brief Get contour data for scan-and-cut (optional)
 * @param path Output: contour path
 * @return TITAN_OK if supported, TITAN_ERROR otherwise
 */
TitanStatus titan_get_contour_data(TitanPath* path);

/**
 * @brief Get embedded media profile (optional)
 * @param profileId Output: profile identifier string
 * @param maxLen Maximum buffer length
 * @return TITAN_OK if supported
 */
TitanStatus titan_get_media_profile(char* profileId, uint32_t maxLen);

#ifdef __cplusplus
}
#endif

#endif /* TITAN_DEVICE_SDK_H */
