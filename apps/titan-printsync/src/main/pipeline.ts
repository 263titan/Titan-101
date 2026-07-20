// ─────────────────────────────────────────────────────────────────────────────
// Zero-Copy RIP Pipeline Orchestrator
// Links titancolor (Rust) ↔ titanrippen (screening) via shared buffer pointers.
// No intermediate files, no disk I/O between stages.
// ─────────────────────────────────────────────────────────────────────────────
import { Worker, isMainThread, parentPort, workerData } from 'worker_threads';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs/promises';
import { createLogger } from '@titan/common';

const log = createLogger('printsync:pipeline');

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// ── Types ──────────────────────────────────────────────────────────────────

export interface RipJobConfig {
  jobId: string;
  filePath: string;
  filename: string;
  width: number;           // Output pixel width
  height: number;          // Output pixel height
  dpi: number;
  channels: number;        // 3 (RGB), 4 (CMYK), 6 (CMYK+White+Varnish)
  renderingIntent: string; // "perceptual" | "relative" | "saturation" | "absolute"
  blackPointCompensation: boolean;
  screeningMethod: string; // "am" | "fm" | "threshold"
  frequencyLpi: number;
  screenAngles: { c: number; m: number; y: number; k: number };
  /** Linearization LUTs from spectrophotometer calibration (channel → 256-entry LUT) */
  linearizationLuts?: Record<string, number[]>;
}

// ── Live Calibration LUT Store ──────────────────────────────────────────
// Stores the most recent spectrophotometer-derived linearization LUTs.
// These are injected into every pipeline run for live color-drift correction.

const activeLinearizationLuts: Record<string, number[]> = {};

export function setLinearizationLut(channel: string, lut: number[]): void {
  activeLinearizationLuts[channel] = lut;
  console.log(`[Pipeline] Linearization LUT injected for channel '${channel}' (${lut.length} entries)`);
}

export function getLinearizationLuts(): Record<string, number[]> {
  return { ...activeLinearizationLuts };
}

export function clearLinearizationLuts(): void {
  Object.keys(activeLinearizationLuts).forEach((k) => delete activeLinearizationLuts[k]);
}

// ── Inline Spectral Correction Store ─────────────────────────────────────
// Stores the most recent inline camera correction factors.
// Applied to the screening stage for real-time color drift correction.

interface InlineCorrection {
  densityCorrections: [number, number, number, number]; // C, M, Y, K
  dotGainCorrections: [number, number, number, number];
  timestamp: number;
}

let activeInlineCorrection: InlineCorrection | null = null;

export function setInlineCorrection(correction: {
  densityCorrections: [number, number, number, number];
  dotGainCorrections: [number, number, number, number];
}): void {
  activeInlineCorrection = { ...correction, timestamp: Date.now() };
  console.log(`[Pipeline] Inline spectral correction applied: ΔC=${correction.densityCorrections[0].toFixed(3)}, ΔM=${correction.densityCorrections[1].toFixed(3)}, ΔY=${correction.densityCorrections[2].toFixed(3)}, ΔK=${correction.densityCorrections[3].toFixed(3)}`);
}

export function getInlineCorrection(): InlineCorrection | null {
  return activeInlineCorrection ? { ...activeInlineCorrection } : null;
}

export interface RipProgress {
  jobId: string;
  stage: 'preflight' | 'decode' | 'color' | 'screen' | 'spool' | 'complete' | 'error';
  progress: number;       // 0-100
  bytesProcessed: number;
  totalBytes: number;
  elapsed: number;
  message: string;
}

export interface RipResult {
  jobId: string;
  success: boolean;
  bytesOutput: number;
  duration: number;
  stages: {
    preflight: number;
    decode: number;
    color: number;
    screen: number;
    spool: number;
  };
  error?: string;
}

// ── Native Bridge (lazy-loaded) ────────────────────────────────────────────

let nativeBridge: {
  transform_color_in_place: (buffer: Buffer, intent: string, bpc: boolean) => void;
  screen_buffer_in_place: (
    buffer: Buffer, width: number, height: number, channels: number,
    method: string, frequency: number,
    angleC: number, angleM: number, angleY: number, angleK: number
  ) => void;
  preflight_validate: (data: Buffer, filename: string) => {
    valid: boolean;
    errors: string[];
    warnings: string[];
    pageCount: number;
    estimatedDpi: number;
    estimatedMemoryMb: number;
  };
  allocate_pipeline_buffer: (size: number) => Buffer;
  release_pipeline_buffer: (buffer: Buffer) => void;
} | null = null;

async function loadNativeBridge() {
  if (nativeBridge) return nativeBridge;
  try {
    // Try loading the compiled N-API module from the engine bridge
    const bridgePath = path.resolve(__dirname, '../../../../engines/titan-engine-bridge');
    nativeBridge = await import(bridgePath) as typeof nativeBridge;
    console.log('[Pipeline] Native engine bridge loaded successfully');
    return nativeBridge;
  } catch (err) {
    log.warn('Native bridge not available, using pure-JS fallback', { error: (err as Error).message });
    // Fallback: pure-JS implementations
    nativeBridge = {
      transform_color_in_place: (buffer: Buffer, _intent: string, _bpc: boolean) => {
        // Pure-JS CMYK transform fallback (simplified)
        for (let i = 0; i < buffer.length - 3; i += 4) {
          buffer[i] = Math.min(255, Math.max(0, buffer[i]! * 0.98)) | 0;
          buffer[i + 1] = Math.min(255, Math.max(0, buffer[i + 1]! * 1.02)) | 0;
          buffer[i + 2] = Math.min(255, Math.max(0, buffer[i + 2]! * 0.95)) | 0;
          // K channel preserved
        }
      },
      screen_buffer_in_place: (buffer: Buffer, _w: number, _h: number, _ch: number, method: string, _freq: number, _ac: number, _am: number, _ay: number, _ak: number) => {
        if (method === 'threshold') {
          for (let i = 0; i < buffer.length; i++) {
            buffer[i] = buffer[i]! > 127 ? 255 : 0;
          }
        }
      },
      preflight_validate: (data: Buffer, filename: string) => ({
        valid: data.length > 0 && data[0] === 0x25 && data[1] === 0x50 && data[2] === 0x44,
        errors: data.length === 0 ? ['File is empty'] : [],
        warnings: data.length > 10_000_000 ? ['Large file'] : [],
        pageCount: 1,
        estimatedDpi: 300,
        estimatedMemoryMb: Math.ceil(data.length * 4 / 1_000_000),
      }),
      allocate_pipeline_buffer: (size: number) => Buffer.alloc(size),
      release_pipeline_buffer: () => {},
    };
    return nativeBridge;
  }
}

// ── Pipeline Stages ────────────────────────────────────────────────────────

/**
 * Stage 1: Pre-Flight Validation
 * Runs import-authority checks BEFORE allocating large buffers.
 * Prevents the RIP engine from wasting cycles on corrupt vectors or bad profiles.
 */
async function stagePreflight(job: RipJobConfig, bridge: typeof nativeBridge): Promise<{
  valid: boolean;
  errors: string[];
  warnings: string[];
  estimatedMemoryMb: number;
}> {
  const fileData = await fs.readFile(job.filePath);
  const result = bridge!.preflight_validate(fileData, job.filename);

  if (!result.valid) {
    throw new Error(`Pre-flight failed: ${result.errors.join(', ')}`);
  }

  return {
    valid: result.valid,
    errors: result.errors,
    warnings: result.warnings,
    estimatedMemoryMb: result.estimatedMemoryMb,
  };
}

/**
 * Stage 2: Decode source file into raw pixel buffer.
 * In production, this uses titanrippen's PDF parser to rasterize to CMYK.
 * For now, simulates decoding by allocating and filling a buffer.
 */
async function stageDecode(job: RipJobConfig, bridge: typeof nativeBridge): Promise<Buffer> {
  const pixelCount = job.width * job.height;
  const bytesPerPixel = job.channels;
  const bufferSize = pixelCount * bytesPerPixel;

  // Allocate from pool (zero-allocation path when pool has suitable buffer)
  const buffer = bridge!.allocate_pipeline_buffer(bufferSize);

  // In production: call titanrippen.decodePdfBuffer() to fill this buffer
  // For simulation, fill with a test gradient pattern
  for (let i = 0; i < buffer.length; i += bytesPerPixel) {
    const pixel = (i / bytesPerPixel) % pixelCount;
    const x = pixel % job.width;
    const y = Math.floor(pixel / job.width);

    // Create CMYK gradient pattern for testing
    const normalizedX = x / job.width;
    const normalizedY = y / job.height;

    buffer[i] = Math.floor(normalizedX * 255);     // C
    buffer[i + 1] = Math.floor(normalizedY * 255); // M
    buffer[i + 2] = Math.floor((1 - normalizedX) * 255); // Y
    buffer[i + 3] = 128; // K

    // White + Varnish channels (if 6-channel)
    if (job.channels >= 6) {
      buffer[i + 4] = 0;   // White
      buffer[i + 5] = 0;   // Varnish
    }
  }

  return buffer;
}

/**
 * Stage 3: Color Transform — Zero-Copy In-Place
 * Transforms the pixel buffer in-place using the Rust color engine.
 * No allocation, no copy — direct pointer mutation via rayon parallelism.
 *
 * If spectrophotometer-derived linearization LUTs are available (from a
 * calibration session), they are applied BEFORE the ICC transform.
 * This provides immediate color-drift correction — the very next tile
 * printed reflects the new calibration without software restart.
 */
async function stageColor(buffer: Buffer, job: RipJobConfig, bridge: typeof nativeBridge): Promise<void> {
  // Step 3a: Apply linearization LUTs (from spectrophotometer calibration)
  // These correct for ink/media response non-linearity per channel.
  const luts = job.linearizationLuts ?? activeLinearizationLuts;
  const channelMap = ['c', 'm', 'y', 'k'];
  for (let ch = 0; ch < Math.min(4, job.channels); ch++) {
    const channelName = channelMap[ch]!;
    const lut = luts[channelName];
    if (lut && lut.length === 256) {
      // Apply LUT to this channel in-place (pure-JS, zero-copy)
      for (let i = ch; i < buffer.length; i += job.channels) {
        buffer[i] = Math.round(lut[buffer[i]!]! * 255);
      }
    }
  }

  // Step 3b: ICC color transform (Rust engine, rayon parallel)
  bridge!.transform_color_in_place(
    buffer,
    job.renderingIntent,
    job.blackPointCompensation,
  );
}

/**
 * Stage 4: Halftone Screening — Zero-Copy In-Place
 * Converts continuous-tone pixels to multi-bit dot patterns.
 * Operates directly on the same buffer — zero intermediate allocations.
 *
 * If inline camera corrections are active, dot gain adjustments are
 * applied per-channel before the screening transform. This provides
 * real-time color uniformity correction as the printer is running.
 */
async function stageScreen(buffer: Buffer, job: RipJobConfig, bridge: typeof nativeBridge): Promise<void> {
  // Step 4a: Apply inline dot gain corrections (from camera-based feedback)
  const inline = activeInlineCorrection;
  if (inline) {
    const channelMap = ['c', 'm', 'y', 'k'];
    for (let ch = 0; ch < Math.min(4, job.channels); ch++) {
      const channelName = channelMap[ch]!;
      const correction = inline.dotGainCorrections[ch]!;
      // Adjust pixel values to compensate for measured dot gain error
      for (let i = ch; i < buffer.length; i += job.channels) {
        const corrected = buffer[i]! * correction;
        buffer[i] = Math.round(Math.max(0, Math.min(255, corrected)));
      }
    }
  }

  bridge!.screen_buffer_in_place(
    buffer,
    job.width,
    job.height,
    job.channels,
    job.screeningMethod,
    job.frequencyLpi,
    job.screenAngles.c,
    job.screenAngles.m,
    job.screenAngles.y,
    job.screenAngles.k,
  );
}

/**
 * Stage 5: Spool to hardware output
 * Sends the screened buffer to the printer/controller.
 * In production, this streams via titankernel's device I/O.
 */
async function stageSpool(buffer: Buffer, job: RipJobConfig): Promise<number> {
  // In production: stream buffer via titankernel to device
  // For now, simulate spooling
  return buffer.length;
}

// ── Main Pipeline Execution ────────────────────────────────────────────────

export async function executeRipPipeline(
  job: RipJobConfig,
  onProgress: (progress: RipProgress) => void,
): Promise<RipResult> {
  const startTime = Date.now();
  const stageTimings = { preflight: 0, decode: 0, color: 0, screen: 0, spool: 0 };
  let buffer: Buffer | null = null;

  const bridge = await loadNativeBridge();

  const report = (stage: RipProgress['stage'], progress: number, message: string, bytes: number = 0) => {
    onProgress({
      jobId: job.jobId,
      stage,
      progress,
      bytesProcessed: bytes,
      totalBytes: job.width * job.height * job.channels,
      elapsed: Date.now() - startTime,
      message,
    });
  };

  try {
    // ── Stage 1: Pre-Flight ──
    report('preflight', 0, 'Validating file integrity...');
    const t0 = Date.now();
    const preflight = await stagePreflight(job, bridge);
    stageTimings.preflight = Date.now() - t0;
    report('preflight', 100, `Pre-flight passed (${preflight.warnings.length} warnings)`, 0);

    // ── Stage 2: Decode ──
    report('decode', 0, 'Decoding source file to raw pixels...');
    const t1 = Date.now();
    buffer = await stageDecode(job, bridge);
    stageTimings.decode = Date.now() - t1;
    report('decode', 100, `Decoded ${buffer.length} bytes (${(buffer.length / 1_000_000).toFixed(1)} MB)`, buffer.length);

    // ── Stage 3: Color Transform (zero-copy) ──
    report('color', 0, 'Applying ICC color transform in-place...');
    const t2 = Date.now();
    await stageColor(buffer, job, bridge);
    stageTimings.color = Date.now() - t2;
    report('color', 100, `Color transform complete in ${stageTimings.color}ms`, buffer.length);

    // ── Stage 4: Screening (zero-copy) ──
    report('screen', 0, `Applying ${job.screeningMethod.toUpperCase()} halftone screening...`);
    const t3 = Date.now();
    await stageScreen(buffer, job, bridge);
    stageTimings.screen = Date.now() - t3;
    report('screen', 100, `Screening complete in ${stageTimings.screen}ms`, buffer.length);

    // ── Stage 5: Spool ──
    report('spool', 0, 'Spooling to hardware output...');
    const t4 = Date.now();
    const bytesSpooled = await stageSpool(buffer, job);
    stageTimings.spool = Date.now() - t4;
    report('spool', 100, `Spooled ${(bytesSpooled / 1_000_000).toFixed(1)} MB`, bytesSpooled);

    // Return buffer to pool for reuse (zero-allocation path for next job)
    if (buffer) {
      bridge!.release_pipeline_buffer(buffer);
    }

    report('complete', 100, `Pipeline complete in ${Date.now() - startTime}ms`);

    return {
      jobId: job.jobId,
      success: true,
      bytesOutput: bytesSpooled,
      duration: Date.now() - startTime,
      stages: stageTimings,
    };
  } catch (err) {
    // Return buffer to pool even on error
    if (buffer) {
      try { bridge!.release_pipeline_buffer(buffer); } catch { /* ignore */ }
    }

    report('error', 0, `Pipeline failed: ${(err as Error).message}`);

    return {
      jobId: job.jobId,
      success: false,
      bytesOutput: 0,
      duration: Date.now() - startTime,
      stages: stageTimings,
      error: (err as Error).message,
    };
  }
}
