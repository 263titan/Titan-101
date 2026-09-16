#!/usr/bin/env node
// ── PlotSync benchmark producer (perf gate) ────────────────────────────────────
// Exercises the REAL geometry pipeline (plotsync engine-bridge JS fallback —
// the same code path the renderer uses when the native bridge is unavailable)
// across the six canonical operations tracked by scripts/parse-benchmarks.js,
// and writes `benchmark-output.json` ({ op: { opsPerSecond } }) to the repo
// root. Every op carries a sanity assertion so the gate fails loudly instead
// of benchmarking an empty result. Workloads are seeded and deterministic.
// ─────────────────────────────────────────────────────────────────────────────

const { performance } = require('perf_hooks');
const lib = require('./lib/titan-spool');

const bridge = lib.loadEngineBridge();

function assertNonEmpty(name, value, minLength) {
  const len = Array.isArray(value) ? value.length : 0;
  if (len < minLength) {
    throw new Error(`benchmark sanity check failed: ${name} produced ${len} items (min ${minLength})`);
  }
  return value;
}

function timeIt(label, iters, fn) {
  const warmup = Math.max(1, Math.floor(iters / 10));
  for (let i = 0; i < warmup; i++) fn();
  const start = performance.now();
  for (let i = 0; i < iters; i++) fn();
  const seconds = (performance.now() - start) / 1000;
  const opsPerSecond = Math.round(iters / Math.max(seconds, 1e-9));
  console.log(`  ${label}: ${opsPerSecond.toLocaleString('en-US')} ops/sec (${iters} iters)`);
  return opsPerSecond;
}

async function timeAsyncIt(label, iters, fn) {
  for (let i = 0; i < Math.min(3, iters); i++) await fn();
  const start = performance.now();
  let units = 0;
  for (let i = 0; i < iters; i++) units += await fn();
  const seconds = (performance.now() - start) / 1000;
  const opsPerSecond = Math.round(units / Math.max(seconds, 1e-9));
  console.log(`  ${label}: ${opsPerSecond.toLocaleString('en-US')} ops/sec (${units} units)`);
  return opsPerSecond;
}

async function main() {
  console.log('plotSync benchmark suite (real engine-bridge workloads)');
  const results = {};

  // 1) Cubic bezier flattening — the cut-path tessellation hot loop.
  const cubic = [
    { x: 0, y: 0 },
    { x: 30, y: 80 },
    { x: 70, y: -20 },
    { x: 100, y: 50 },
  ];
  results.flatten_bezier = {
    opsPerSecond: timeIt('flatten_bezier     ', 20000, () =>
      assertNonEmpty(
        'flattenBezier',
        bridge.flattenBezier(cubic[0], cubic[1], cubic[2], cubic[3], 0.05),
        8,
      ),
    ),
  };

  // 2) Bounding box over a 200-point scatter (layout/nesting input).
  const scatter = lib.randomPoints(200, 500, 400, 1337);
  results.compute_bounding_box = {
    opsPerSecond: timeIt('compute_bounding_box', 20000, () => {
      const box = bridge.computeBoundingBox(scatter);
      if (!box || !(box[1].x > box[0].x && box[1].y > box[0].y)) {
        throw new Error('benchmark sanity check failed: computeBoundingBox degenerate');
      }
      return box;
    }),
  };

  // 3) Convex hull (Andrew monotone chain) over the same scatter.
  results.convex_hull = {
    opsPerSecond: timeIt('convex_hull        ', 2000, () =>
      assertNonEmpty('convexHull', bridge.convexHull(scatter), 3),
    ),
  };

  // 4) Boolean union of two overlapping 40-vertex stars (weld hot loop).
  const subject = lib.starPolygon(100, 100, 60, 28, 40);
  const clip = lib.starPolygon(120, 100, 45, 22, 40);
  results.boolean_operation = {
    opsPerSecond: timeIt('boolean_operation  ', 500, () =>
      assertNonEmpty('booleanOperation', bridge.booleanOperation(subject, clip, 'union'), 1),
    ),
  };

  // 5) Round-join polygon offset (contour/weed path generation).
  results.offset_polygon = {
    opsPerSecond: timeIt('offset_polygon     ', 500, () =>
      assertNonEmpty('offsetPolygon', bridge.offsetPolygon(subject, 2.5, 'round', 0.1), 1),
    ),
  };

  // 6) Row-based nesting throughput, measured in shapes/second.
  const rand = lib.mulberry32(4242);
  const shapes = Array.from({ length: 24 }, () => {
    const w = 20 + rand() * 60;
    const h = 15 + rand() * 40;
    return [
      { x: 0, y: 0 },
      { x: w, y: 0 },
      { x: w, y: h },
      { x: 0, y: h },
    ];
  });
  results.nest_shapes = {
    opsPerSecond: await timeAsyncIt('nest_shapes        ', 25, async () => {
      const res = await bridge.nestShapes(shapes, 600, 400, { spacing: 3 });
      if (!res || res.positions.length !== shapes.length) {
        throw new Error('benchmark sanity check failed: nestShapes dropped shapes');
      }
      return res.positions.length;
    }),
  };

  const target = lib.writeRootJson('benchmark-output.json', results);
  console.log(`benchmark output written to ${target}`);
}

main().catch((err) => {
  console.error(`benchmark suite failed: ${err && err.message ? err.message : err}`);
  process.exit(1);
});
