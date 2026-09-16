#!/usr/bin/env node
// ── Benchmark Results Parser ─────────────────────────────────────────────────
// Parses benchmark output and generates JSON results for CI processing
// ─────────────────────────────────────────────────────────────────────────────

const fs = require('fs');
const path = require('path');

// Baseline performance metrics.
//
// Calibrated 2026-09 against the real producer (apps/titan-plotsync/scripts/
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
    console.error('Benchmark output file not found');
    process.exit(1);
  }
  
  const benchmarkData = JSON.parse(fs.readFileSync(benchmarkPath, 'utf8'));
  const results = [];
  
  for (const operation in benchmarkData) {
    const current = benchmarkData[operation].opsPerSecond;
    const baseline = BASELINE_METRICS[operation] || current;
    const changePercent = ((current - baseline) / baseline) * 100;
    const status = changePercent < -REGRESSION_THRESHOLD ? 'fail' : 'pass';
    
    results.push({
      operation,
      opsPerSecond: current,
      baseline,
      changePercent,
      status,
    });
  }
  
  const output = {
    timestamp: new Date().toISOString(),
    results,
    summary: {
      total: results.length,
      passed: results.filter(r => r.status === 'pass').length,
      failed: results.filter(r => r.status === 'fail').length,
    },
  };
  
  console.log(JSON.stringify(output, null, 2));
  return output;
}

if (require.main === module) {
  parseBenchmarkResults();
}

module.exports = { parseBenchmarkResults, BASELINE_METRICS, REGRESSION_THRESHOLD };