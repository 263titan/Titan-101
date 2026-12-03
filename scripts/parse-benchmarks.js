#!/usr/bin/env node
// ── Benchmark Results Parser ─────────────────────────────────────────────────
// Parses benchmark output and generates JSON results for CI processing
// ─────────────────────────────────────────────────────────────────────────────

const fs = require('fs');
const path = require('path');

// Baseline performance metrics.
//
// Calibrated 2026-09 against the JavaScript fallback producer (apps/titan-plotsync/scripts/
// run-benchmarks.js) on the reference runner. Reference measurements
// (ops/sec): flatten_bezier ~1,020,000; compute_bounding_box ~1,205,000;
// convex_hull ~20,800; boolean_operation ~27,500; offset_polygon ~187,600;
// nest_shapes ~1,200,000 shapes/sec. Baselines sit ~4-6x below the reference
// so shared CI runners (slower, noisier) stay green while genuine >10%
// regressions still trip REGRESSION_THRESHOLD. Re-tune if the runner class
// or workloads change materially.
const BASELINE_METRICS = {
  flatten_bezier: 200000, // ops/sec
  compute_bounding_box: 200000, // ops/sec
  convex_hull: 4000, // ops/sec
  boolean_operation: 5000, // ops/sec
  offset_polygon: 40000, // ops/sec
  nest_shapes: 100, // shapes/sec
};

// Performance regression threshold (percentage)
const REGRESSION_THRESHOLD = 10; // 10% degradation is considered regression

function parseBenchmarkResults() {
  const benchmarkPath = path.join(process.cwd(), 'benchmark-output.json');

  if (!fs.existsSync(benchmarkPath)) {
    throw new Error('Benchmark output file not found');
  }

  const benchmarkData = JSON.parse(fs.readFileSync(benchmarkPath, 'utf8'));
  if (!benchmarkData || typeof benchmarkData !== 'object' || Array.isArray(benchmarkData)) {
    throw new TypeError('Benchmark output must be an operation map');
  }

  const expectedOperations = Object.keys(BASELINE_METRICS);
  const actualOperations = Object.keys(benchmarkData);
  const missing = expectedOperations.filter((operation) => !Object.hasOwn(benchmarkData, operation));
  const unexpected = actualOperations.filter((operation) => !Object.hasOwn(BASELINE_METRICS, operation));
  if (missing.length || unexpected.length) {
    throw new Error(`Benchmark operation mismatch; missing=[${missing.join(', ')}], unexpected=[${unexpected.join(', ')}]`);
  }

  const results = expectedOperations.map((operation) => {
    const current = benchmarkData[operation]?.opsPerSecond;
    if (typeof current !== 'number' || !Number.isFinite(current) || current <= 0) {
      throw new TypeError(`Benchmark ${operation} must report a positive finite opsPerSecond value`);
    }
    const baseline = BASELINE_METRICS[operation];
    const changePercent = ((current - baseline) / baseline) * 100;
    return {
      operation,
      opsPerSecond: current,
      baseline,
      changePercent,
      status: changePercent < -REGRESSION_THRESHOLD ? 'fail' : 'pass',
    };
  });

  const output = {
    timestamp: new Date().toISOString(),
    results,
    summary: {
      total: results.length,
      passed: results.filter((result) => result.status === 'pass').length,
      failed: results.filter((result) => result.status === 'fail').length,
    },
  };

  console.log(JSON.stringify(output, null, 2));
  return output;
}

if (require.main === module) {
  parseBenchmarkResults();
}

module.exports = { parseBenchmarkResults, BASELINE_METRICS, REGRESSION_THRESHOLD };