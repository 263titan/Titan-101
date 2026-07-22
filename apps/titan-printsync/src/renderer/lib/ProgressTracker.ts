// ─────────────────────────────────────────────────────────────────────────────
// ProgressTracker — EMA-smoothed speed & ETA metrics
// Exponential Moving Average (α=0.15) prevents wild MB/s fluctuations.
// Minimum 200ms delta between recalculations avoids micro-jitter.
// ─────────────────────────────────────────────────────────────────────────────

const TILE_RGBA_BYTES = 512 * 512 * 4; // 1,048,576 bytes per tile

export class ProgressTracker {
  private alpha: number;
  private smoothedSpeed: number; // bytes/sec
  private lastBytes: number;
  private lastTime: number;
  private startTime: number;
  private isWarmup: boolean;

  constructor(smoothingFactor = 0.15) {
    this.alpha = smoothingFactor;
    this.smoothedSpeed = 0;
    this.lastBytes = 0;
    this.lastTime = 0;
    this.startTime = 0;
    this.isWarmup = true;
  }

  reset() {
    this.smoothedSpeed = 0;
    this.lastBytes = 0;
    this.lastTime = performance.now();
    this.startTime = this.lastTime;
    this.isWarmup = true;
  }

  /**
   * Update metrics from tile count progress.
   * Returns smoothed speed string and ETA string.
   */
  update(loadedTiles: number, totalTiles: number): { speedStr: string; etaStr: string; speedBytes: number } {
    const now = performance.now();
    const dt = (now - this.lastTime) / 1000;
    const totalElapsed = (now - this.startTime) / 1000;

    const currentBytes = loadedTiles * TILE_RGBA_BYTES;
    const totalBytes = totalTiles * TILE_RGBA_BYTES;

    // Only recalculate speed every ~200ms to avoid micro-jitter
    if (dt >= 0.2 && currentBytes > this.lastBytes) {
      const deltaBytes = currentBytes - this.lastBytes;
      const instantSpeed = deltaBytes / dt;

      if (this.isWarmup) {
        this.smoothedSpeed = instantSpeed;
        if (totalElapsed > 0.5) this.isWarmup = false;
      } else {
        this.smoothedSpeed = this.alpha * instantSpeed + (1 - this.alpha) * this.smoothedSpeed;
      }

      this.lastBytes = currentBytes;
      this.lastTime = now;
    }

    const remainingBytes = Math.max(0, totalBytes - currentBytes);

    return {
      speedStr: this.formatSpeed(this.smoothedSpeed),
      etaStr: this.formatEta(remainingBytes, this.smoothedSpeed, totalElapsed),
      speedBytes: this.smoothedSpeed,
    };
  }

  private formatSpeed(bytesPerSec: number): string {
    if (bytesPerSec <= 0 || this.isWarmup) return '—';
    const mbps = bytesPerSec / (1024 * 1024);
    if (mbps >= 1000) return `${(mbps / 1024).toFixed(1)} GB/s`;
    return `${mbps.toFixed(0)} MB/s`;
  }

  private formatEta(remainingBytes: number, bytesPerSec: number, _totalElapsed: number): string {
    if (this.isWarmup || bytesPerSec <= 0 || remainingBytes === 0) return 'Calculating…';

    const secondsRemaining = Math.ceil(remainingBytes / bytesPerSec);
    if (secondsRemaining < 1) return '< 1s remaining';
    if (secondsRemaining < 60) return `${secondsRemaining}s remaining`;

    const mins = Math.floor(secondsRemaining / 60);
    const secs = secondsRemaining % 60;
    return `${mins}m ${secs}s remaining`;
  }
}
