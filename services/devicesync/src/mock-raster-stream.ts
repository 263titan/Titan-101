// ─────────────────────────────────────────────────────────────────────────────
// mock-raster-stream.ts — Generates realistic multi-bit raster tile data
// for testing the devicesync streaming pipeline without hardware I/O.
// Produces CMYK tile buffers with configurable patterns and metadata.
// ─────────────────────────────────────────────────────────────────────────────

import { EventEmitter } from 'events';
import { generateId } from '@titan/common';

export interface RasterTileMetadata {
  tileId: string;
  jobId: string;
  pageIndex: number;
  tileIndex: number;
  x: number;
  y: number;
  widthPx: number;
  heightPx: number;
  channels: number;
  bitsPerSample: number;
  dpi: number;
  totalTiles: number;
}

export interface RasterStreamConfig {
  /** Tile width in pixels. Default 2560. */
  tileWidthPx: number;
  /** Tile height in pixels. Default 256. */
  tileHeightPx: number;
  /** Color channels (4 = CMYK, 8 = CMYK+Lc+Lm+Or+Gr). Default 4. */
  channelCount: number;
  /** Bits per sample per channel. Default 8. */
  bitsPerSample: number;
  /** DPI for metadata. Default 720. */
  dpi: number;
  /** Milliseconds between tiles. Default 50 (20 tiles/sec). */
  tileIntervalMs: number;
}

const DEFAULT_CONFIG: RasterStreamConfig = {
  tileWidthPx: 2560,
  tileHeightPx: 256,
  channelCount: 4,
  bitsPerSample: 8,
  dpi: 720,
  tileIntervalMs: 50,
};

/**
 * Generates a synthetic raster tile buffer with deterministic patterns.
 * Pattern varies by tile position — useful for visual verification.
 */
function generateTileBuffer(config: RasterStreamConfig, tileIndex: number): Buffer {
  const { tileWidthPx, tileHeightPx, channelCount, bitsPerSample } = config;
  const bytesPerSample = bitsPerSample <= 8 ? 1 : 2;
  const tileSize = tileWidthPx * tileHeightPx * channelCount * bytesPerSample;
  const buf = Buffer.alloc(tileSize);

  const maxVal = bitsPerSample <= 8 ? 255 : 65535;

  // Fill with a gradient pattern that shifts per tile index
  for (let row = 0; row < tileHeightPx; row++) {
    for (let col = 0; col < tileWidthPx; col++) {
      const pixelOffset = (row * tileWidthPx + col) * channelCount * bytesPerSample;

      for (let ch = 0; ch < channelCount; ch++) {
        // Create a diagonal gradient + channel offset pattern
        const base = ((col + tileIndex * 64 + ch * 40) % tileWidthPx) / tileWidthPx;
        const rowMod = row / tileHeightPx;
        const value = Math.floor(base * 0.7 + rowMod * 0.3) * maxVal;
        const clamped = Math.max(0, Math.min(maxVal, Math.round(value)));
        const offset = pixelOffset + ch * bytesPerSample;

        if (bytesPerSample === 1) {
          buf[offset] = clamped & 0xFF;
        } else {
          buf.writeUInt16LE(clamped, offset);
        }
      }
    }
  }

  return buf;
}

/**
 * MockRasterStream simulates a production tile-streaming session.
 * Emits tile buffers at a configurable rate, mimicking a RIP engine
 * feeding multi-bit raster data to a printer driver.
 */
export class MockRasterStream extends EventEmitter {
  private readonly config: RasterStreamConfig;
  private readonly jobId: string;
  private timer: ReturnType<typeof setInterval> | null = null;
  private tileIndex = 0;
  private readonly totalTiles: number;

  constructor(config: Partial<RasterStreamConfig> = {}, totalTiles = 120) {
    super();
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.jobId = `mock-raster-${generateId()}`;
    this.totalTiles = totalTiles;
  }

  /** Begin streaming tiles at the configured interval. */
  start(): void {
    if (this.timer) return;

    this.emit('stream:start', {
      jobId: this.jobId,
      totalTiles: this.totalTiles,
      config: this.config,
    });

    this.timer = setInterval(() => {
      if (this.tileIndex >= this.totalTiles) {
        this.stop();
        this.emit('stream:complete', {
          jobId: this.jobId,
          totalTiles: this.totalTiles,
        });
        return;
      }

      const metadata: RasterTileMetadata = {
        tileId: `${this.jobId}-t${this.tileIndex}`,
        jobId: this.jobId,
        pageIndex: 0,
        tileIndex: this.tileIndex,
        x: 0,
        y: this.tileIndex * this.config.tileHeightPx,
        widthPx: this.config.tileWidthPx,
        heightPx: this.config.tileHeightPx,
        channels: this.config.channelCount,
        bitsPerSample: this.config.bitsPerSample,
        dpi: this.config.dpi,
        totalTiles: this.totalTiles,
      };

      const buffer = generateTileBuffer(this.config, this.tileIndex);

      this.emit('tile', { metadata, buffer });
      this.tileIndex++;
    }, this.config.tileIntervalMs);
  }

  /** Stop the stream. */
  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /** Progress 0–1. */
  progress(): number {
    return this.tileIndex / this.totalTiles;
  }

  getJobId(): string {
    return this.jobId;
  }
}

/**
 * Creates a mock raster stream suitable for integration testing.
 * The stream simulates a 120-tile wide-format print job at 720 DPI.
 */
export function createMockPrintJob(totalTiles = 120): MockRasterStream {
  return new MockRasterStream({}, totalTiles);
}
