#!/usr/bin/env node
// ── Protocol Compliance Report Generator ───────────────────────────────────────
// Generates compliance reports for hardware protocol validation
// ─────────────────────────────────────────────────────────────────────────────

const fs = require('fs');
const path = require('path');

// Protocol compliance thresholds
const COMPLIANCE_THRESHOLDS = {
  hpgl2: {
    initialization_required: true,
    termination_required: true,
    minimum_compliance_rate: 95, // percentage
  },
  gcode: {
    minimum_compliance_rate: 90, // percentage
  },
  gpgl: {
    minimum_compliance_rate: 90, // percentage
  },
};

function generateProtocolComplianceReport() {
  const protocolPath = path.join(process.cwd(), 'protocol-results.json');
  
  if (!fs.existsSync(protocolPath)) {
    console.log('Protocol validation results not found; skipping compliance report');
    process.exit(0);
  }
  
  const protocolData = JSON.parse(fs.readFileSync(protocolPath, 'utf8'));
  const results = [];
  
  // Process HP-GL/2 results
  if (protocolData.hpgl2) {
    const hpgl2 = protocolData.hpgl2;
    const hasInit = hpgl2.hasInitialization;
    const hasTerm = hpgl2.hasTermination;
    const complianceRate = hpgl2.complianceRate;
    
    const issues = [];
    if (!hasInit) issues.push('Missing IN; initialization command');
    if (!hasTerm) issues.push('Missing PG; termination command');
    if (complianceRate < COMPLIANCE_THRESHOLDS.hpgl2.minimum_compliance_rate) {
      issues.push(`Compliance rate below threshold: ${complianceRate.toFixed(1)}% < ${COMPLIANCE_THRESHOLDS.hpgl2.minimum_compliance_rate}%`);
    }
    
    results.push({
      protocol: 'HP-GL/2',
      status: issues.length === 0 ? 'PASS' : 'FAIL',
      complianceRate,
      issues,
      metrics: {
        commandCount: hpgl2.commandCount,
        validCommands: hpgl2.validCommands,
        errorCount: hpgl2.errorCount,
        warningCount: hpgl2.warningCount,
      },
    });
  }
  
  // Process G-Code results
  if (protocolData.gcode) {
    const gcode = protocolData.gcode;
    const complianceRate = gcode.complianceRate;
    
    const issues = [];
    if (complianceRate < COMPLIANCE_THRESHOLDS.gcode.minimum_compliance_rate) {
      issues.push(`Compliance rate below threshold: ${complianceRate.toFixed(1)}% < ${COMPLIANCE_THRESHOLDS.gcode.minimum_compliance_rate}%`);
    }
    
    results.push({
      protocol: 'G-Code',
      status: issues.length === 0 ? 'PASS' : 'FAIL',
      complianceRate,
      issues,
      metrics: {
        commandCount: gcode.commandCount,
        validCommands: gcode.validCommands,
        errorCount: gcode.errorCount,
        warningCount: gcode.warningCount,
      },
    });
  }
  
  // Process GPGL results
  if (protocolData.gpgl) {
    const gpgl = protocolData.gpgl;
    const complianceRate = gpgl.complianceRate;
    
    const issues = [];
    if (complianceRate < COMPLIANCE_THRESHOLDS.gpgl.minimum_compliance_rate) {
      issues.push(`Compliance rate below threshold: ${complianceRate.toFixed(1)}% < ${COMPLIANCE_THRESHOLDS.gpgl.minimum_compliance_rate}%`);
    }
    
    results.push({
      protocol: 'GPGL',
      status: issues.length === 0 ? 'PASS' : 'FAIL',
      complianceRate,
      issues,
      metrics: {
        commandCount: gpgl.commandCount,
        validCommands: gpgl.validCommands,
        errorCount: gpgl.errorCount,
        warningCount: gpgl.warningCount,
      },
    });
  }
  
  const report = {
    timestamp: new Date().toISOString(),
    results,
    summary: {
      total: results.length,
      passed: results.filter(r => r.status === 'PASS').length,
      failed: results.filter(r => r.status === 'FAIL').length,
    },
    overallStatus: results.every(r => r.status === 'PASS') ? 'PASS' : 'FAIL',
  };
  
  console.log(JSON.stringify(report, null, 2));
  
  // Exit with error if any protocol failed
  if (report.overallStatus === 'FAIL') {
    process.exit(1);
  }
  
  process.exit(0);
}

if (require.main === module) {
  generateProtocolComplianceReport();
}

module.exports = { generateProtocolComplianceReport, COMPLIANCE_THRESHOLDS };