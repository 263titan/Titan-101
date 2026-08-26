#!/usr/bin/env node
// ── Memory Statistics Checker ─────────────────────────────────────────────────
// Analyzes buffer pool statistics for memory safety issues
// ─────────────────────────────────────────────────────────────────────────────

const fs = require('fs');
const path = require('path');

// Memory safety thresholds
const MEMORY_THRESHOLDS = {
  leak_threshold: 100, // unreleased buffers
  critical_leak_threshold: 1000, // critical leak threshold
  hit_rate_minimum: 70, // minimum buffer pool hit rate percentage
  max_bytes_per_operation: 10 * 1024 * 1024, // 10MB per operation
};

function checkMemoryStats() {
  const memoryPath = path.join(process.cwd(), 'memory-profile.json');
  
  if (!fs.existsSync(memoryPath)) {
    console.log('Memory profile not found; skipping memory stats check');
    process.exit(0);
  }
  
  const memoryData = JSON.parse(fs.readFileSync(memoryPath, 'utf8'));
  const issues = [];
  
  // Check for memory leaks
  if (memoryData.unreleasedBuffers > MEMORY_THRESHOLDS.leak_threshold) {
    const severity = memoryData.unreleasedBuffers > MEMORY_THRESHOLDS.critical_leak_threshold 
      ? 'CRITICAL' 
      : 'WARNING';
    issues.push({
      type: 'memory_leak',
      severity,
      value: memoryData.unreleasedBuffers,
      threshold: MEMORY_THRESHOLDS.leak_threshold,
    });
  }
  
  // Check buffer pool hit rate
  if (memoryData.hitRate < MEMORY_THRESHOLDS.hit_rate_minimum) {
    issues.push({
      type: 'low_hit_rate',
      severity: 'WARNING',
      value: memoryData.hitRate,
      threshold: MEMORY_THRESHOLDS.hit_rate_minimum,
    });
  }
  
  // Check memory usage per operation
  if (memoryData.totalBytesAllocated > MEMORY_THRESHOLDS.max_bytes_per_operation) {
    issues.push({
      type: 'high_memory_usage',
      severity: 'WARNING',
      value: memoryData.totalBytesAllocated,
      threshold: MEMORY_THRESHOLDS.max_bytes_per_operation,
    });
  }
  
  // Generate report
  const report = {
    timestamp: new Date().toISOString(),
    memoryData,
    issues,
    summary: {
      critical: issues.filter(i => i.severity === 'CRITICAL').length,
      warning: issues.filter(i => i.severity === 'WARNING').length,
      total: issues.length,
    },
    status: issues.some(i => i.severity === 'CRITICAL') ? 'FAIL' : 'PASS',
  };
  
  console.log(JSON.stringify(report, null, 2));
  
  // Exit with error if critical issues found
  if (report.status === 'FAIL') {
    process.exit(1);
  }
  
  process.exit(0);
}

if (require.main === module) {
  checkMemoryStats();
}

module.exports = { checkMemoryStats, MEMORY_THRESHOLDS };