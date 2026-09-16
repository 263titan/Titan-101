#!/usr/bin/env node
// ── G-code protocol validator (perf gate) ──────────────────────────────────────
// Compiles the REAL canonical cut job through @titan/motion-hal's G-code
// emitter, then validates every line against an INDEPENDENT grammar: metric
// + absolute + XY-plane preamble, Z-safe travels, G0/G1 linear moves with
// fixed-3 coordinates, G2/G3 swivel arcs with I/J centre offsets, spindle
// (blade) on/off framing, and the M30 program-end terminator. Merges the
// `gcode` section into the repo-root `protocol-results.json` for
// scripts/protocol-compliance-report.js, which requires >= 90% compliance.
// ─────────────────────────────────────────────────────────────────────────────

const lib = require('./lib/titan-spool');

const MIN_COMPLIANCE_RATE = 90;
const COORD = '-?\\d+(\\.\\d+)?';

const GRAMMAR = [
  { name: 'G21', re: /^G21 ; millimetres$/ },
  { name: 'G90', re: /^G90 ; absolute positioning$/ },
  { name: 'G17', re: /^G17 ; XY plane$/ },
  { name: 'Z-up', re: /^G0 Z5\.000( ; .*)?$/ },
  { name: 'Z-down', re: /^G1 Z0\.000$/ },
  { name: 'G0-move', re: new RegExp(`^G0 X${COORD} Y${COORD}$`) },
  { name: 'G1-move', re: new RegExp(`^G1 X${COORD} Y${COORD}$`) },
  { name: 'G1-feed', re: /^G1 F\d+$/ },
  { name: 'G0-feed', re: /^G0 F\d+$/ },
  { name: 'arc', re: new RegExp(`^G[23] X${COORD} Y${COORD} I${COORD} J${COORD}$`) },
  { name: 'M3', re: /^M3 S\d+ ; .*$/ },
  { name: 'M5', re: /^M5 ; .*$/ },
  { name: 'M30', re: /^M30 ; .*$/ },
];

function main() {
  const stream = lib.spoolFor('gcode');
  const commands = stream.commands;
  if (commands.length === 0) throw new Error('G-code emitter produced no commands');

  let valid = 0;
  const errors = [];
  commands.forEach((cmd, index) => {
    if (GRAMMAR.some((g) => g.re.test(cmd))) valid += 1;
    else errors.push(`line[${index}] violates G-code grammar: ${JSON.stringify(cmd)}`);
  });

  const commandCount = commands.length;
  const complianceRate = (valid / commandCount) * 100;
  const framed = commands[0] === 'G21 ; millimetres' && commands[commandCount - 1] === 'M30 ; program end';
  if (!framed) errors.push('G-code stream missing G21 preamble or M30 terminator');

  console.log(`G-code: ${valid}/${commandCount} valid (${complianceRate.toFixed(1)}%), framed=${framed}`);
  errors.slice(0, 10).forEach((e) => console.error(`  error: ${e}`));

  const results = lib.readRootJson('protocol-results.json', {});
  results.gcode = {
    complianceRate: Math.round(complianceRate * 100) / 100,
    commandCount,
    validCommands: valid,
    errorCount: errors.length,
    warningCount: 0,
    timestamp: new Date().toISOString(),
  };
  const target = lib.writeRootJson('protocol-results.json', results);
  console.log(`protocol results merged into ${target}`);

  if (errors.length > 0 && complianceRate < 100) {
    console.error(`G-code validation: ${errors.length} grammar violation(s)`);
  }
  if (!framed) throw new Error('G-code stream framing invalid');
  if (complianceRate < MIN_COMPLIANCE_RATE) {
    throw new Error(`G-code compliance ${complianceRate.toFixed(1)}% below ${MIN_COMPLIANCE_RATE}% gate`);
  }
}

try {
  main();
} catch (err) {
  console.error(`G-code validation failed: ${err && err.message ? err.message : err}`);
  process.exit(1);
}
