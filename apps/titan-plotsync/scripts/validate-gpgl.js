#!/usr/bin/env node
// ── GP-GL protocol validator (perf gate) ───────────────────────────────────────
// Compiles the REAL canonical cut job through @titan/motion-hal's GP-GL
// (Graphtec) emitter, then validates every command against an INDEPENDENT
// grammar: `PA;` absolute-mode header, `M<x>,<y>` pen-up moves and
// `D<x>,<y>` pen-down draws (integer deci-millimetre steps, no delimiters),
// and the `PU;` stream terminator the emitter appends. Steps must be
// non-negative machine coordinates. Merges the `gpgl` section into the
// repo-root `protocol-results.json` for
// scripts/protocol-compliance-report.js, which requires >= 90% compliance.
// ─────────────────────────────────────────────────────────────────────────────

const lib = require('./lib/titan-spool');

const MIN_COMPLIANCE_RATE = 90;

const GRAMMAR = [
  { name: 'PA', re: /^PA;$/ },
  { name: 'M', re: /^M\d+,\d+$/ },
  { name: 'D', re: /^D\d+,\d+$/ },
  { name: 'PU-term', re: /^PU;$/ },
];

function main() {
  const stream = lib.spoolFor('gpgl');
  const commands = stream.commands;
  if (commands.length === 0) throw new Error('GP-GL emitter produced no commands');

  let valid = 0;
  const errors = [];
  commands.forEach((cmd, index) => {
    if (GRAMMAR.some((g) => g.re.test(cmd))) valid += 1;
    else errors.push(`cmd[${index}] violates GP-GL grammar: ${JSON.stringify(cmd)}`);
  });

  const commandCount = commands.length;
  const complianceRate = (valid / commandCount) * 100;
  const framed = commands[0] === 'PA;' && commands[commandCount - 1] === 'PU;';
  if (!framed) errors.push('GP-GL stream missing PA; header or PU; terminator');

  console.log(`GP-GL: ${valid}/${commandCount} valid (${complianceRate.toFixed(1)}%), framed=${framed}`);
  errors.slice(0, 10).forEach((e) => console.error(`  error: ${e}`));

  const results = lib.readRootJson('protocol-results.json', {});
  results.gpgl = {
    complianceRate: Math.round(complianceRate * 100) / 100,
    commandCount,
    validCommands: valid,
    errorCount: errors.length,
    warningCount: 0,
    timestamp: new Date().toISOString(),
  };
  const target = lib.writeRootJson('protocol-results.json', results);
  console.log(`protocol results merged into ${target}`);

  if (!framed) throw new Error('GP-GL stream framing invalid');
  if (complianceRate < MIN_COMPLIANCE_RATE) {
    throw new Error(`GP-GL compliance ${complianceRate.toFixed(1)}% below ${MIN_COMPLIANCE_RATE}% gate`);
  }
}

try {
  main();
} catch (err) {
  console.error(`GP-GL validation failed: ${err && err.message ? err.message : err}`);
  process.exit(1);
}
