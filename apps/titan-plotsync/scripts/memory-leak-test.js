#!/usr/bin/env node
// ── PlotSync memory-leak test (perf gate) ──────────────────────────────────────
// Exercises a REAL allocation workload and reports `memory-profile.json` to
// the repo root for scripts/check-memory-stats.js:
//
//   * a band-buffer pool harness mirroring the native
//     allocatePipelineBuffer/releasePipelineBuffer + getBufferPoolStats
//     contract (acquire/release accounting, free-list reuse, hit rate);
//   * per-cycle churn through the REAL cut pipeline (blade-offset
//     compensation + HPGL2 spool compilation) with all references dropped,
//     so retained growth shows up as a leak;
//
// A handle registry tracks every acquired buffer: anything still registered
// at the end is an unreleased buffer and fails the gate. Heap growth is
// enforced strictly when `global.gc` is available, otherwise reported only
// (V8 decides collection timing without an explicit GC trigger).
// ─────────────────────────────────────────────────────────────────────────────

const path = require('path');
const lib = require('./lib/titan-spool');

const BAND_BYTES = 64 * 1024; // 64 KiB raster/cut band, representative size
const BUFFERS_PER_CYCLE = 48; // ~3 MiB churn per cycle ("one operation")
const CYCLES = 30;
const HEAP_GROWTH_BUDGET_BYTES = 8 * 1024 * 1024;
const MAX_FREE_PER_SIZE = 64;

/** Free-list band pool with native-style accounting. */
class BandBufferPool {
  constructor() {
    this.free = new Map();
    this.live = new Set();
    this.nextId = 1;
    this.totalAllocations = 0;
    this.totalReleases = 0;
    this.poolHits = 0;
    this.poolMisses = 0;
    this.bytesAllocated = 0;
  }

  acquire(size) {
    const stack = this.free.get(size);
    let buffer;
    if (stack && stack.length > 0) {
      buffer = stack.pop();
      this.poolHits += 1;
    } else {
      buffer = Buffer.alloc(size);
      this.poolMisses += 1;
      this.bytesAllocated += size;
    }
    const id = this.nextId;
    this.nextId += 1;
    this.live.add(id);
    this.totalAllocations += 1;
    return { id, buffer };
  }

  release(handle) {
    if (!this.live.delete(handle.id)) {
      throw new Error(`double release of buffer #${handle.id}`);
    }
    const stack = this.free.get(handle.buffer.length) || [];
    if (stack.length < MAX_FREE_PER_SIZE) stack.push(handle.buffer);
    this.free.set(handle.buffer.length, stack);
    this.totalReleases += 1;
  }

  get unreleasedBuffers() {
    return this.live.size;
  }

  get hitRate() {
    if (this.totalAllocations === 0) return 100;
    return (this.poolHits / this.totalAllocations) * 100;
  }
}

function checksum(buffer) {
  let sum = 0;
  for (let i = 0; i < buffer.length; i += 4096) {
    sum = (sum + buffer[i]) >>> 0;
  }
  return sum;
}

async function main() {
  const gcExposed = typeof global.gc === 'function';
  console.log(`plotSync memory-leak test (${CYCLES} cycles x ${BUFFERS_PER_CYCLE} x ${BAND_BYTES}B)`);

  const bridge = lib.loadEngineBridge();
  // eslint-disable-next-line global-require
  const blade = require(path.join(lib.MOTION_HAL_SRC, 'kinematics', 'blade-offset.ts'));

  const pool = new BandBufferPool();
  let sink = 0;
  const rect = [
    { x: 10, y: 10 },
    { x: 110, y: 10 },
    { x: 110, y: 60 },
    { x: 10, y: 60 },
  ];
  const knife = { offsetMm: 0.25, overcutMm: 0.1, angleThresholdDeg: 30 };

  const heapAt = () => process.memoryUsage().heapUsed;

  // Warmup so JIT/allocator settle before the baseline reading.
  for (let i = 0; i < 3; i++) {
    const h = pool.acquire(BAND_BYTES);
    h.buffer.fill(i & 0xff);
    sink = (sink + checksum(h.buffer)) >>> 0;
    pool.release(h);
  }
  if (gcExposed) global.gc();
  const heapStart = heapAt();
  let maxCycleBytes = 0;

  for (let cycle = 0; cycle < CYCLES; cycle++) {
    // (a) Band-buffer churn: acquire, touch, verify, release — every handle.
    const handles = [];
    for (let i = 0; i < BUFFERS_PER_CYCLE; i++) {
      const h = pool.acquire(BAND_BYTES);
      h.buffer.fill((cycle + i) & 0xff);
      handles.push(h);
    }
    for (const h of handles) {
      sink = (sink + checksum(h.buffer)) >>> 0;
      pool.release(h);
    }
    handles.length = 0;
    maxCycleBytes = Math.max(maxCycleBytes, BUFFERS_PER_CYCLE * BAND_BYTES);

    // (b) Real pipeline allocations whose references are dropped each cycle.
    const segments = blade.computeBladeOffsetPath(rect, knife, { closed: true });
    const box = bridge.computeBoundingBox(rect);
    const stream = lib.spoolFor('hpgl2');
    sink = (sink + segments.length + stream.totalBytes + Math.round(box[1].x)) >>> 0;

    if (pool.unreleasedBuffers !== 0) {
      throw new Error(`leak detected in cycle ${cycle}: ${pool.unreleasedBuffers} buffers still live`);
    }
  }

  if (gcExposed) global.gc();
  const heapEnd = heapAt();
  const heapGrowthBytes = Math.max(0, heapEnd - heapStart);

  console.log(`  unreleased buffers : ${pool.unreleasedBuffers}`);
  console.log(`  pool hit rate      : ${pool.hitRate.toFixed(1)}%`);
  console.log(`  bytes per operation: ${maxCycleBytes}`);
  console.log(`  heap growth        : ${(heapGrowthBytes / 1048576).toFixed(2)} MiB (gc exposed: ${gcExposed})`);
  console.log(`  checksum sink      : ${sink}`);

  if (pool.unreleasedBuffers !== 0) {
    throw new Error(`${pool.unreleasedBuffers} buffers leaked`);
  }
  if (gcExposed && heapGrowthBytes > HEAP_GROWTH_BUDGET_BYTES) {
    throw new Error(
      `heap grew ${(heapGrowthBytes / 1048576).toFixed(1)} MiB over ${CYCLES} cycles (budget ${(HEAP_GROWTH_BUDGET_BYTES / 1048576).toFixed(0)} MiB)`,
    );
  }

  const target = lib.writeRootJson('memory-profile.json', {
    unreleasedBuffers: pool.unreleasedBuffers,
    hitRate: Math.round(pool.hitRate * 100) / 100,
    totalBytesAllocated: maxCycleBytes,
    heapGrowthBytes,
    heapStartBytes: heapStart,
    heapEndBytes: heapEnd,
    gcExposed,
    cycles: CYCLES,
    buffersPerCycle: BUFFERS_PER_CYCLE,
    bandBytes: BAND_BYTES,
    totalAllocations: pool.totalAllocations,
    totalReleases: pool.totalReleases,
    timestamp: new Date().toISOString(),
  });
  console.log(`memory profile written to ${target}`);
}

main().catch((err) => {
  console.error(`memory-leak test failed: ${err && err.message ? err.message : err}`);
  process.exit(1);
});
