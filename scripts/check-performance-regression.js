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
    console.error('Benchmark results not found');
    process.exit(1);
  }

  const content = fs.readFileSync(resultsPath, 'utf8').trim();
  if (!content) {
    console.log('Benchmark results file is empty; skipping regression check');
    process.exit(0);
  }

  const results = JSON.parse(content);
  const regressions = results.results.filter(r => r.status === 'fail');
  
  if (regressions.length > 0) {
    console.error('Performance regressions detected:');
    regressions.forEach(r => {
      console.error(`  ${r.operation}: ${r.changePercent.toFixed(1)}% degradation (threshold: ${REGRESSION_THRESHOLD}%)`);
    });
    
    // Set output for GitHub Actions
    if (process.env.GITHUB_OUTPUT) {
      fs.appendFileSync(process.env.GITHUB_OUTPUT, `has_regression=true\n`);
    }
    
    process.exit(1);
  } else {
    console.log('No performance regressions detected');
    
    if (process.env.GITHUB_OUTPUT) {
      fs.appendFileSync(process.env.GITHUB_OUTPUT, `has_regression=false\n`);
    }
    
    process.exit(0);
  }
}

if (require.main === module) {
  checkPerformanceRegression();
}

module.exports = { checkPerformanceRegression };