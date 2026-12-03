#!/usr/bin/env node
// ── Performance Regression Checker ─────────────────────────────────────────────
// Checks for performance regressions in benchmark results
// ─────────────────────────────────────────────────────────────────────────────

const fs = require('fs');
const path = require('path');
const { REGRESSION_THRESHOLD } = require('./parse-benchmarks');

function checkPerformanceRegression() {
  const resultsPath = path.join(process.cwd(), 'benchmark-results.json');

  if (!fs.existsSync(resultsPath)) {
    throw new Error('Benchmark results not found');
  }

  const content = fs.readFileSync(resultsPath, 'utf8').trim();
  if (!content) throw new Error('Benchmark results file is empty');

  const output = JSON.parse(content);
  if (!output || !Array.isArray(output.results)) {
    throw new TypeError('Benchmark results must contain a results array');
  }

  const expected = Object.keys(require('./parse-benchmarks').BASELINE_METRICS);
  const actual = output.results.map((result) => result?.operation);
  const missing = expected.filter((operation) => !actual.includes(operation));
  const duplicates = actual.filter((operation, index) => actual.indexOf(operation) !== index);
  if (missing.length || duplicates.length || actual.length !== expected.length) {
    throw new Error(`Benchmark results incomplete; missing=[${missing.join(', ')}], duplicates=[${duplicates.join(', ')}]`);
  }

  const invalid = output.results.find((result) =>
    !Number.isFinite(result.opsPerSecond) ||
    result.opsPerSecond <= 0 ||
    !Number.isFinite(result.changePercent) ||
    !['pass', 'fail'].includes(result.status)
  );
  if (invalid) throw new TypeError(`Invalid benchmark result for ${invalid.operation}`);

  const regressions = output.results.filter((result) => result.status === 'fail');
  if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(process.env.GITHUB_OUTPUT, `has_regression=${regressions.length > 0}\n`);
  }

  if (regressions.length > 0) {
    console.error('Performance regressions detected:');
    for (const result of regressions) {
      console.error(`  ${result.operation}: ${result.changePercent.toFixed(1)}% degradation (threshold: ${REGRESSION_THRESHOLD}%)`);
    }
    process.exitCode = 1;
    return false;
  }

  console.log('No performance regressions detected');
  return true;
}

if (require.main === module) {
  checkPerformanceRegression();
}

module.exports = { checkPerformanceRegression };