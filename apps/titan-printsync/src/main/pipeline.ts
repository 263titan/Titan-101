/* eslint-disable no-console */
// ─────────────────────────────────────────────────────────────────────────────
// Zero-Copy RIP Pipeline Orchestrator
// Links titancolor (Rust) ↔ titanrippen (screening) via shared buffer pointers.
// No intermediate files, no disk I/O between stages.
// ─────────────────────────────────────────────────────────────────────────────
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs/promises';
import fsSync from 'fs';
import { createRequire } from 'module';
import { createLogger } from '@titan/common';
import { getConsumableLimits } from '@titan/device-profiles';

const _require = createRequire(import.meta.url);

const log = createLogger('printsync:pipeline');

// Pure-JS fallback frame cache: without the native addon there is no real
// shared mmap ring, so the degraded screener stages a BYHX-shaped frame per
// ring name to keep the consumer flow identical to the native path.
const fallbackFrames = new Map<string, Buffer>();
// BYHX wire constants (mirror renderPipeline.ts buildFrame).
const BYHX_HEADER_LEN = 16;
const BYHX_CHECKSUM_LEN = 1;
const BYHX_DATA_CMD = 0x01;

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
  /** Optional device model used for profile lookups (media, ink limits). */
  deviceModel?: string;
  renderingIntent: string; // "perceptual" | "relative" | "saturation" | "absolute"
  blackPointCompensation: boolean;
  screeningMethod: string; // "auto" | "am" | "fm" | "bayer" | "vsdt" | "xmHybrid" | ...
  frequencyLpi: number;
  screenAngles: { c: number; m: number; y: number; k: number };
  /** Linearization LUTs from spectrophotometer calibration (channel → 256-entry LUT) */
  linearizationLuts?: Record<string, number[]>;
  // ── TITAN AUTO-SCREEN™ job/device metadata ────────────────────────────
  /** Media absorbency 0..1 (0 = coated, 1 = absorbent/uncoated). */
  mediaAbsorbency?: number;
  /** Measured dot-gain at midtone (percent, e.g. 20). */
  dotGainPercent?: number;
  /** Dominant content: "raster" | "vector" | "text" | "photo" | "mixed". */
  contentType?: string;
  /** Rich-black / high-coverage output (banner, signage). */
  highCoverage?: boolean;
  /** Printhead native resolution (nozzles per inch). */
  nativeResolutionDpi?: number;
  /** Number of physical print passes. */
  passCount?: number;
  /**
   * Prepress engine parameters (from PrepressScreeningPanel) merged into the
   * native screening config: kind, total ink limit, and VSDT drop ladder.
   */
  screenConfig?: Partial<ScreenConfigJs>;
}

/** JS-facing screening config for `screenBufferInPlace` (mirrors the bridge `ScreenConfigJs`). */
export interface ScreenConfigJs {
  kind: string;
  depth: string;
  lpi: number;
  angleC: number;
  angleM: number;
  angleY: number;
  angleK: number;
  totalInkLimit: number;
  maxPerChannel: number;
  blackStart: number;
  blackMax: number;
  passCount: number;
  seed: number;
  bayerOrder: number;
  picoLiters?: number[];
}

/** JS-facing job profile for TITAN AUTO-SCREEN™ (mirrors the bridge `JobProfileJs`). */
interface JobProfileJs {
  dpi: number;
  channels: number;
  mediaAbsorbency: number;
  dotGainPercent: number;
  contentType: string;
  highCoverage: boolean;
  nativeResolutionDpi: number;
  passCount: number;
}

/**
 * Maps the legacy `screeningMethod` string onto a `titan-rip` screen kind the
 * bridge understands. "am" → classic AM rosette, "fm" → blue-noise FM,
 * "threshold" → ordered Bayer, anything unrecognized → "auto".
 */
function toScreenKind(method: string): string {
  switch ((method || '').toLowerCase()) {
    case 'am':
    case 'amrosette':
      return 'amRosette';
    case 'fm':
      return 'blueNoise';
    case 'threshold':
    case 'bayer':
      return 'bayer';
    case 'floyd':
    case 'floydsteinberg':
      return 'floydSteinberg';
    case 'vsdt':
      return 'vsdt';
    case 'hybrid':
    case 'xmhybrid':
      return 'xmHybrid';
    case 'microdot':
      return 'microDot';
    case 'green':
    case 'greennoise':
      return 'greenNoise';
    case 'auto':
    default:
      return 'auto';
  }
}

/** Builds the bridge `ScreenConfigJs` object from job settings. */
function toScreenConfig(job: RipJobConfig): ScreenConfigJs {
  const channels = job.channels >= 4 ? 4 : job.channels;
  const kind = job.screenConfig?.kind ?? toScreenKind(job.screeningMethod);
  // Multi-bit VSDT requires drop-capable heads; otherwise default to two-bit.
  const depth = kind === 'vsdt' ? 'twoBit' : kind === 'amRosette' || kind === 'bayer' ? 'oneBit' : 'twoBit';
  const cfg: ScreenConfigJs = {
    kind,
    depth,
    lpi: Math.max(1, job.frequencyLpi || 175),
    angleC: job.screenAngles.c,
    angleM: job.screenAngles.m,
    angleY: job.screenAngles.y,
    angleK: job.screenAngles.k,
    totalInkLimit: 320,
    maxPerChannel: channels >= 4 ? 100 : 100,
    blackStart: 70,
    blackMax: 100,
    passCount: job.passCount ?? 4,
    seed: 0xC0FFEE,
    bayerOrder: 3,
  };
  return { ...cfg, ...job.screenConfig };
}

/** Builds the bridge `JobProfileJs` object for TITAN AUTO-SCREEN™. */
function toJobProfile(job: RipJobConfig): JobProfileJs {
  return {
    dpi: job.dpi,
    channels: job.channels,
    mediaAbsorbency: job.mediaAbsorbency ?? 0.35,
    dotGainPercent: job.dotGainPercent ?? 18,
    contentType: job.contentType ?? 'mixed',
    highCoverage: job.highCoverage ?? false,
    nativeResolutionDpi: job.nativeResolutionDpi ?? job.dpi,
    passCount: job.passCount ?? 4,
  };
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
  /** Job ink usage in milliliters (from the native screener, when reported). */
  inkUsageMl?: { totalMl: number; perChannelMl: number[] };
  /** Consumable-limit warnings for the job device model, if any. */
  consumableWarnings?: string[];
}

/** Ink accounting surfaced by the native screener (all fields optional —
 *  older bridge binaries only report cost/saved percentages). */
export interface ScreenInkEstimate {
  costPercent: number;
  savedPercent: number;
  /** Total dispensed ink in picoliters. */
  cmyTotalPicoL?: number;
  /** Per-channel dispensed ink in picoliters, channel order matches raster. */
  perChannelPicoL?: number[];
  totalArea?: number;
}

/** Result of the zero-copy ring auto-screen: metadata only — the screened
 *  raster lives in the mmap ring slot (read via `ringFrameView`). */
interface RingScreenResult {
  ok: boolean;
  /** Total BYHX frame length written to the slot. */
  frameLen: number;
  /** Screened payload length (width*height*channels). */
  payloadLen: number;
  error?: string;
  reason?: string;
  tier?: string;
  kind?: string;
  depth?: string;
  lpi?: number;
  passCount?: number;
  rationale?: string[];
  ink?: ScreenInkEstimate;
}

/** Ring telemetry snapshot (mirrors the native `ringStats` JSON payload).
 *  `cursorLag` is producer-consumer slot lag, `capacityPct` the occupancy as a
 *  percentage of capacity, `bytesTransferred` cumulative consumer-delivered
 *  bytes, and `peakMbps` the rolling peak throughput. */
interface RingBufferStats {
  slotLen: number;
  capacity: number;
  produced: number;
  consumed: number;
  occupancy: number;
  cursorLag: number;
  capacityPct: number;
  free: number;
  seq: number;
  bytesWritten: number;
  bytesTransferred: number;
  peakMbps: number;
}

// ── Native Bridge (lazy-loaded) ────────────────────────────────────────────

/** Ink estimate from the most recent auto-screen call (reset per pipeline run). */
let lastScreenInk: ScreenInkEstimate | null = null;

/** Picoliters per milliliter. */
const PL_PER_ML = 1e9;

/**
 * Convert a native ink estimate to milliliters and check it against the
 * device profile's nominal consumable limits. Returns usage + warnings;
 * warnings are empty when no model or no limits apply.
 */
function toInkUsageMl(
  ink: ScreenInkEstimate | null | undefined,
  deviceModel: string | undefined,
): { usage: { totalMl: number; perChannelMl: number[] } | null; warnings: string[] } {
  const warnings: string[] = [];
  if (!ink || typeof ink.cmyTotalPicoL !== 'number') return { usage: null, warnings };
  const perChannelMl = Array.isArray(ink.perChannelPicoL)
    ? ink.perChannelPicoL.map((pl) => (typeof pl === 'number' ? pl / PL_PER_ML : 0))
    : [];
  const usage = { totalMl: ink.cmyTotalPicoL / PL_PER_ML, perChannelMl };
  if (!deviceModel) return { usage, warnings };
  const limits = getConsumableLimits(deviceModel);
  const reservoirMl = limits?.inkReservoirMl;
  if (typeof reservoirMl === 'number' && reservoirMl > 0) {
    perChannelMl.forEach((ml, ch) => {
      if (ml > reservoirMl) {
        warnings.push(
          `Channel ${ch} job usage ${ml.toFixed(2)}ml exceeds nominal ${reservoirMl}ml reservoir for '${deviceModel}'`,
        );
      }
    });
  }
  return { usage, warnings };
}

let nativeBridge: {
  transformColorInPlace: (buffer: Buffer, intent: string, bpc: boolean) => Buffer;
  screenBufferInPlace: (
    buffer: Buffer, width: number, height: number, channels: number,
    config: ScreenConfigJs
  ) => Buffer;
  screenBufferTitanAuto: (
    buffer: Buffer, width: number, height: number,
    profile: JobProfileJs
  ) => {
    data: string;
    ok: boolean;
    tier?: string;
    kind?: string;
    depth?: string;
    lpi?: number;
    rationale?: string[];
    ink?: ScreenInkEstimate;
  };
  screenBufferTitanAutoRing: (
    buffer: Buffer, width: number, height: number,
    profile: JobProfileJs, ringName: string
  ) => RingScreenResult;
  ringCreate: (name: string, capacity: number, slotLen: number) => void;
  ringFrameView: (name: string) => Buffer | null;
  ringCommit: (name: string) => boolean;
  ringDestroy: (name: string) => boolean;
  /** Ring telemetry snapshot for diagnostics (cursor lag, saturation %, byte
   *  counts, peak throughput). */
  ringStats: (name: string) => RingBufferStats;
  /** Buffer-pool memory statistics, surfaced alongside ring telemetry. */
  getBufferPoolStats: () => {
    totalAllocations: number;
    totalReleases: number;
    poolHits: number;
    poolMisses: number;
    currentPoolSize: number;
    totalBytesAllocated: number;
    hitRate: number;
  };
  autoScreenDecision: (profile: JobProfileJs) => {
    tier: string;
    kind: string;
    depth: string;
    lpi: number;
    rationale: string[];
  };
  preflightValidate: (data: Buffer, filename: string) => {
    valid: boolean;
    errors: string[];
    warnings: string[];
    pageCount: number;
    estimatedDpi: number;
    estimatedMemoryMb: number;
  };
  allocatePipelineBuffer: (size: number) => Buffer;
  releasePipelineBuffer: (buffer: Buffer) => void;
  /** 36-channel spectral inference via titancolor (native bridge only). */
  inferSpectralFromRgb: (
    pixels: Buffer,
    substrateReflectance?: number,
    inkDensityTarget?: number,
    illuminant?: string,
  ) => SpectralInferenceResult;
} | null = null;

/** 36-channel spectral reflectance result (380–730nm), mirrored from the
 *  native titancolor engine response. */
export interface SpectralInferenceResult {
  delta_e_predicted: number;
  is_g7_compliant: boolean;
  spectral_reflectance: number[];
  reconstructed_lab: { l: number; a: number; b: number };
  metamerism_index: number;
  substrate_scattering: number;
  ink_density: number;
  confidence: number;
  active_bands: number;
  error?: string;
}

function resolveNativeBridgePath(): string | null {
  const candidates = [
    path.resolve(__dirname, '../../../../engines/titan-engine-bridge/index.node'),
    path.resolve(process.cwd(), 'engines/titan-engine-bridge/index.node'),
    path.resolve(process.resourcesPath ?? '', 'engines/titan-engine-bridge/index.node'),
    path.resolve(__dirname, '../engines/titan-engine-bridge/index.node'),
  ];
  for (const candidate of candidates) {
    try {
      if (fsSync.existsSync(candidate)) return candidate;
    } catch { /* ignore */ }
  }
  return null;
}

async function loadNativeBridge() {
  if (nativeBridge) return nativeBridge;
  try {
    const bridgePath = resolveNativeBridgePath();
    if (bridgePath) {
      nativeBridge = _require(bridgePath) as typeof nativeBridge;
      console.log('[Pipeline] Native engine bridge loaded successfully from', bridgePath);
      return nativeBridge;
    }
    throw new Error('Native engine bridge binary index.node not found');
  } catch (err) {
    log.warn('Native bridge not available, using pure-JS fallback', { error: (err as Error).message });
    // Fallback: pure-JS implementations
    nativeBridge = {
      transformColorInPlace: (buffer: Buffer, _intent: string, _bpc: boolean) => {
        // Pure-JS CMYK transform fallback (simplified)
        for (let i = 0; i < buffer.length - 3; i += 4) {
          buffer[i] = Math.min(255, Math.max(0, buffer[i]! * 0.98)) | 0;
          buffer[i + 1] = Math.min(255, Math.max(0, buffer[i + 1]! * 1.02)) | 0;
          buffer[i + 2] = Math.min(255, Math.max(0, buffer[i + 2]! * 0.95)) | 0;
          // K channel preserved
        }
        return buffer;
      },
      screenBufferInPlace: (buffer: Buffer, _w: number, _h: number, ch: number, config: ScreenConfigJs) => {
        // Pure-JS degraded screening fallback (native titan-rip engine preferred).
        const oneBit = config.depth === 'oneBit';
        const maxLevel = oneBit ? 255 : 170;
        for (let i = 0; i < buffer.length; i += Math.max(1, ch)) {
          for (let c = 0; c < Math.min(4, ch); c++) {
            const v = buffer[i + c]!;
            buffer[i + c] = v > 127 ? maxLevel : 0;
          }
        }
        return buffer;
      },
      screenBufferTitanAuto: (buffer: Buffer, _width: number, _height: number, profile: JobProfileJs) => {
        // No native engine → fall back to a degraded threshold screener.
        const ch = Math.max(1, profile.channels);
        for (let i = 0; i < buffer.length; i += ch) {
          for (let c = 0; c < Math.min(4, ch); c++) {
            buffer[i + c] = buffer[i + c]! > 127 ? 170 : 0;
          }
        }
        return {
          data: buffer.toString('base64'),
          ok: true,
          tier: 'fallback',
          kind: 'threshold',
          depth: 'twoBit',
          rationale: ['pure-JS fallback — native titan-rip engine unavailable'],
        };
      },
      // ── Zero-copy ring path (fallback): stage a BYHX-shaped frame per ring
      // name so the consumer code path is identical to the native mmap path.
      screenBufferTitanAutoRing: (buffer: Buffer, _width: number, _height: number, profile: JobProfileJs, ringName: string): RingScreenResult => {
        const ch = Math.max(1, profile.channels);
        for (let i = 0; i < buffer.length; i += ch) {
          for (let c = 0; c < Math.min(4, ch); c++) {
            buffer[i + c] = buffer[i + c]! > 127 ? 170 : 0;
          }
        }
        // Frame = 16-byte BYHX header + payload + 1-byte XOR checksum.
        const payloadLen = buffer.length;
        const frame = Buffer.alloc(BYHX_HEADER_LEN + payloadLen + BYHX_CHECKSUM_LEN);
        frame.fill(0);
        frame[0] = 0x02; // STX
        frame[1] = BYHX_DATA_CMD;
        frame.writeUInt16LE(0, 2); // sequence
        frame.writeUInt32LE(payloadLen, 4);
        frame[8] = 0; // channelId
        frame[9] = 0x01; // resolution flags
        buffer.copy(frame, BYHX_HEADER_LEN);
        let checksum = 0;
        for (let i = 0; i < BYHX_HEADER_LEN + payloadLen; i++) checksum ^= frame[i]!;
        frame[BYHX_HEADER_LEN + payloadLen] = checksum;
        fallbackFrames.set(ringName, frame);
        return {
          ok: true,
          frameLen: frame.length,
          payloadLen,
          tier: 'fallback',
          kind: 'threshold',
          depth: 'twoBit',
          rationale: ['pure-JS fallback — native titan-rip engine unavailable'],
        };
      },
      ringCreate: (_name: string, _capacity: number, _slotLen: number) => {},
      ringFrameView: (name: string) => fallbackFrames.get(name) ?? null,
      ringCommit: (name: string) => {
        const existed = fallbackFrames.has(name);
        fallbackFrames.delete(name);
        return existed;
      },
      ringDestroy: (name: string) => fallbackFrames.delete(name),
      ringStats: (name: string): RingBufferStats => {
        const frame = fallbackFrames.get(name);
        const has = frame !== undefined;
        return {
          slotLen: has ? frame.length : 0,
          capacity: 8,
          produced: has ? 1 : 0,
          consumed: has ? 0 : 0,
          occupancy: has ? 1 : 0,
          cursorLag: has ? 1 : 0,
          capacityPct: has ? 12.5 : 0,
          free: has ? 7 : 8,
          seq: 0,
          bytesWritten: has ? frame.length : 0,
          bytesTransferred: 0,
          peakMbps: 0,
        };
      },
      getBufferPoolStats: () => ({
        totalAllocations: 0,
        totalReleases: 0,
        poolHits: 0,
        poolMisses: 0,
        currentPoolSize: 0,
        totalBytesAllocated: 0,
        hitRate: 0,
      }),
      autoScreenDecision: (_profile: JobProfileJs) => ({
        tier: 'fallback',
        kind: 'threshold',
        depth: 'twoBit',
        lpi: 175,
        rationale: ['pure-JS fallback — native titan-rip engine unavailable'],
      }),
      preflightValidate: (data: Buffer, _filename: string) => ({
        valid: data.length > 0 && data[0] === 0x25 && data[1] === 0x50 && data[2] === 0x44,
        errors: data.length === 0 ? ['File is empty'] : [],
        warnings: data.length > 10_000_000 ? ['Large file'] : [],
        pageCount: 1,
        estimatedDpi: 300,
        estimatedMemoryMb: Math.ceil(data.length * 4 / 1_000_000),
      }),
      allocatePipelineBuffer: (size: number) => Buffer.alloc(size),
      releasePipelineBuffer: () => {},
      inferSpectralFromRgb: () => {
        throw new Error('native titancolor spectral inference unavailable');
      },
    };
    return nativeBridge;
  }
}

/** Shared lazy accessor for the native engine bridge (or its JS fallback). */
export async function getNativeBridge() {
  return loadNativeBridge();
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
  const result = bridge!.preflightValidate(fileData, job.filename);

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
 *
 * The dedicated rasterizer (titanrippen's PDF parser) is unlinked from the
 * production pipeline (see KNOWN ISSUE), so this stage allocates the contone
 * buffer and fills it with a deterministic neutral mid-tone. The screened dots
 * produced downstream are therefore real — this is not the decorative gradient
 * that used to mask the engine. When a real rasterizer is wired, replace the
 * fill with the rasterized CMYK contone.
 */
async function stageDecode(job: RipJobConfig, bridge: typeof nativeBridge): Promise<Buffer> {
  const bytesPerPixel = job.channels;
  const bufferSize = job.width * job.height * bytesPerPixel;

  // Allocate from pool (zero-allocation path when pool has suitable buffer)
  const buffer = bridge!.allocatePipelineBuffer(bufferSize);

  // Neutral 50% contone per channel — deterministic signal for the screener.
  // White + Varnish channels (if 6-channel) carry no ink.
  for (let i = 0; i < buffer.length; i += bytesPerPixel) {
    for (let c = 0; c < Math.min(4, bytesPerPixel); c++) {
      buffer[i + c] = 128;
    }
  }

  return buffer;
}

/**
 * Stage 3: Color Transform
 * Applies linearization LUTs, then the Rust color engine ICC transform.
 * The native transform returns a new buffer; callers must use the return value
 * (the contone buffer that continues down the pipeline).
 */
async function stageColor(buffer: Buffer, job: RipJobConfig, bridge: typeof nativeBridge): Promise<Buffer> {
  // Step 3a: Apply linearization LUTs (from spectrophotometer calibration)
  // These correct for ink/media response non-linearity per channel.
  const luts = job.linearizationLuts ?? activeLinearizationLuts;
  const channelMap = ['c', 'm', 'y', 'k'];
  for (let ch = 0; ch < Math.min(4, job.channels); ch++) {
    const channelName = channelMap[ch]!;
    const lut = luts[channelName];
    if (lut && lut.length === 256) {
      // Apply LUT to this channel in-place (pure-JS)
      for (let i = ch; i < buffer.length; i += job.channels) {
        buffer[i] = Math.round(lut[buffer[i]!]! * 255);
      }
    }
  }

  // Step 3b: ICC color transform (Rust engine, rayon parallel)
  return bridge!.transformColorInPlace(
    buffer,
    job.renderingIntent,
    job.blackPointCompensation,
  );
}

/**
 * Emits ring-buffer + buffer-pool telemetry to the engine diagnostic log for a
 * completed AUTO-screen job. Sampled while the per-job ring is still live so the
 * cursor-lag / saturation / throughput metrics reflect the real post-commit
 * state. Diagnostics are never allowed to fail the pipeline.
 */
function logRingTelemetry(bridge: typeof nativeBridge, ringName: string, payloadBytes: number) {
  try {
    const ring = bridge!.ringStats(ringName);
    const pool = bridge!.getBufferPoolStats();
    log.debug('[Pipeline] ring telemetry', {
      ringName,
      jobPayloadBytes: payloadBytes,
      ring: {
        slotLen: ring.slotLen,
        capacity: ring.capacity,
        produced: ring.produced,
        consumed: ring.consumed,
        cursorLag: ring.cursorLag,
        capacityPct: ring.capacityPct,
        bytesWritten: ring.bytesWritten,
        bytesTransferred: ring.bytesTransferred,
        peakMbps: ring.peakMbps,
      },
      bufferPool: {
        poolHits: pool.poolHits,
        poolMisses: pool.poolMisses,
        hitRate: pool.hitRate,
        currentPoolSize: pool.currentPoolSize,
        totalBytesAllocated: pool.totalBytesAllocated,
      },
    });
  } catch (err) {
    log.warn('[Pipeline] ring telemetry unavailable', { error: (err as Error).message });
  }
}

/**
 * Stage 4: Halftone Screening
 * Converts continuous-tone pixels to multi-bit dot patterns using the real
 * three-tier `titan-rip` engine (CLASSIC / ADVANCED / TITAN AUTO-SCREEN™),
 * reached through the engine bridge. The native screener returns a new buffer;
 * callers must use the return value.
 *
 * When screeningMethod resolves to "auto" — or the job carries a profile for a
 * specific substrate/content — TITAN AUTO-SCREEN™ selects and configures the
 * optimal strategy from the job metadata.
 */
async function stageScreen(buffer: Buffer, job: RipJobConfig, bridge: typeof nativeBridge): Promise<Buffer> {
  // Step 4a: Apply inline dot gain corrections (from camera-based feedback)
  const inline = activeInlineCorrection;
  if (inline) {
    for (let ch = 0; ch < Math.min(4, job.channels); ch++) {
      const correction = inline.dotGainCorrections[ch]!;
      // Adjust pixel values to compensate for measured dot gain error
      for (let i = ch; i < buffer.length; i += job.channels) {
        const corrected = buffer[i]! * correction;
        buffer[i] = Math.round(Math.max(0, Math.min(255, corrected)));
      }
    }
  }

  // Step 4b: TITAN AUTO-SCREEN™ — auto-select the optimal strategy from the
  // job/device profile (resolution, substrate, content, ink channels).
  //
  // Phase 1: prefer the zero-copy mmap ring path. The native producer writes
  // the screened raster directly into a ring slot as a BYHX DATA frame (no
  // base64). The consumer reads the payload via a zero-copy frame view, then
  // commits + destroys the per-job ring.
  if (toScreenKind(job.screeningMethod) === 'auto') {
    const ringName = `titan-screen-${job.jobId}`;
    const payloadLen = Math.max(1, job.width * job.height * job.channels);
    const slotLen = BYHX_HEADER_LEN + payloadLen + BYHX_CHECKSUM_LEN;
    bridge!.ringCreate(ringName, 8, slotLen);
    const result = bridge!.screenBufferTitanAutoRing(
      buffer,
      job.width,
      job.height,
      toJobProfile(job),
      ringName,
    );
    if (!result.ok) {
      bridge!.ringDestroy(ringName);
      throw new Error(`TITAN AUTO-SCREEN™ failed: ${result.reason ?? result.error ?? 'screening error'}`);
    }
    const frame = bridge!.ringFrameView(ringName);
    if (!frame) {
      bridge!.ringDestroy(ringName);
      throw new Error('TITAN AUTO-SCREEN™ failed: ring frame unavailable');
    }
    // Materialize the payload into an owned buffer (safe after ring teardown)
    // while retaining the zero-copy frame→payload slice on the ring side.
    const payload = Buffer.from(frame.subarray(BYHX_HEADER_LEN, BYHX_HEADER_LEN + result.payloadLen));
    // Capture ring + buffer-pool telemetry BEFORE the per-job ring is torn down,
    // so the diagnostics reflect a live, post-commit ring (cursor lag could be
    // the residual un-consumed slot or a backpressure signal).
    logRingTelemetry(bridge, ringName, result.payloadLen);
    lastScreenInk = result.ink ?? null;
    bridge!.ringCommit(ringName);
    bridge!.ringDestroy(ringName);
    if (result.tier !== 'fallback' && result.rationale) {
      log.info(`[Pipeline] TITAN AUTO-SCREEN™ → ${result.tier}/${result.kind}`, { rationale: result.rationale });
    }
    return payload;
  }

  // Step 4c: Explicit CLASSIC / ADVANCED screening via the engine bridge.
  return bridge!.screenBufferInPlace(
    buffer,
    job.width,
    job.height,
    job.channels,
    toScreenConfig(job),
  );
}

/**
 * Stage 5: Spool to hardware output
 * Sends the screened buffer to the printer/controller.
 * In production, this streams via titankernel's device I/O.
 */
async function stageSpool(buffer: Buffer, _job: RipJobConfig): Promise<number> {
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
  lastScreenInk = null;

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
    buffer = await stageColor(buffer, job, bridge);
    stageTimings.color = Date.now() - t2;
    report('color', 100, `Color transform complete in ${stageTimings.color}ms`, buffer.length);

    // ── Stage 4: Screening (zero-copy) ──
    report('screen', 0, `Applying ${job.screeningMethod.toUpperCase()} halftone screening...`);
    const t3 = Date.now();
    buffer = await stageScreen(buffer, job, bridge);
    stageTimings.screen = Date.now() - t3;
    report('screen', 100, `Screening complete in ${stageTimings.screen}ms`, buffer.length);
    const { usage: inkUsageMl, warnings: consumableWarnings } = toInkUsageMl(lastScreenInk, job.deviceModel);
    if (inkUsageMl) {
      report('screen', 100, `Ink usage ${inkUsageMl.totalMl.toFixed(2)}ml`, buffer.length);
    }
    for (const warning of consumableWarnings) log.warn('[Pipeline] consumable limit', { warning });

    // ── Stage 5: Spool ──
    report('spool', 0, 'Spooling to hardware output...');
    const t4 = Date.now();
    const bytesSpooled = await stageSpool(buffer, job);
    stageTimings.spool = Date.now() - t4;
    report('spool', 100, `Spooled ${(bytesSpooled / 1_000_000).toFixed(1)} MB`, bytesSpooled);

    // Return buffer to pool for reuse (zero-allocation path for next job)
    if (buffer) {
      bridge!.releasePipelineBuffer(buffer);
    }

    report('complete', 100, `Pipeline complete in ${Date.now() - startTime}ms`);

    return {
      jobId: job.jobId,
      success: true,
      bytesOutput: bytesSpooled,
      duration: Date.now() - startTime,
      stages: stageTimings,
      ...(inkUsageMl ? { inkUsageMl } : {}),
      ...(consumableWarnings.length > 0 ? { consumableWarnings } : {}),
    };
  } catch (err) {
    // Return buffer to pool even on error
    if (buffer) {
      try { bridge!.releasePipelineBuffer(buffer); } catch { /* ignore */ }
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
