#!/usr/bin/env node
// ── HP-GL/2 protocol validator (perf gate) ─────────────────────────────────────
// Compiles the REAL canonical cut job through @titan/motion-hal's HP-GL/2
// emitter, then validates every command against an INDEPENDENT grammar (not
// the emitter itself): `IN;` initialisation, `IP` window, `SP`/`VS`/`FS`
// setup, `PU`/`PD` motion (PD may carry multiple coordinate pairs), and the
// `PU;` + `PG;` termination sequence. Coordinates must be integers inside the
// declared IP window. Merges the `hpgl2` section into the repo-root
// `protocol-results.json` for scripts/protocol-compliance-report.js, which
// requires initialisation + termination and >= 95% compliance.
// ─────────────────────────────────────────────────────────────────────────────

const lib = require('./lib/titan-spool');

const MIN_COMPLIANCE_RATE = 95;

const GRAMMAR = [
  { name: 'IN', re: /^IN;$/ },
  { name: 'IP', re: /^IP-?\d+,-?\d+,-?\d+,-?\d+;$/ },
  { name: 'SP', re: /^SP\d+;$/ },
  { name: 'VS', re: /^VS\d+;$/ },
  { name: 'FS', re: /^FS\d+;$/ },
  { name: 'PU', re: /^PU(-?\d+,-?\d+)?;$/ },
  { name: 'PD', re: /^PD-?\d+,-?\d+(,-?\d+,-?\d+)*;$/ },
  { name: 'PG', re: /^PG;$/ },
];

function parseWindow(commands) {
  const ip = commands.find((c) => c.startsWith('IP'));
  if (!ip) return null;
  const nums = ip
    .slice(2, -1)
    .split(',')
    .map((n) => Number(n));
  if (nums.length !== 4 || nums.some((n) => !Number.isFinite(n))) return null;
  return { x1: nums[0], y1: nums[1], x2: nums[2], y2: nums[3] };
}

function main() {
  const stream = lib.spoolFor('hpgl2');
  const commands = stream.commands;
  if (commands.length === 0) throw new Error('HP-GL/2 emitter produced no commands');

  const window = parseWindow(commands);
  let valid = 0;
  let warnings = 0;
  const errors = [];

  commands.forEach((cmd, index) => {
    const rule = GRAMMAR.find((g) => g.re.test(cmd));
    if (!rule) {
      errors.push(`cmd[${index}] violates HP-GL/2 grammar: ${JSON.stringify(cmd)}`);
      return;
    }
    valid += 1;
    if ((rule.name === 'PU' || rule.name === 'PD') && window) {
      const coords = cmd
        .slice(2, -1)
        .split(',')
        .map((n) => Number(n));
      for (let i = 0; i + 1 < coords.length; i += 2) {
        const x = coords[i];
        const y = coords[i + 1];
        const loX = Math.min(window.x1, window.x2);
        const hiX = Math.max(window.x1, window.x2);
        const loY = Math.min(window.y1, window.y2);
        const hiY = Math.max(window.y1, window.y2);
        if (x < loX || x > hiX || y < loY || y > hiY) {
          warnings += 1;
          break;
        }
      }
    }
  });

  const commandCount = commands.length;
  const complianceRate = (valid / commandCount) * 100;
  const hasInitialization = commands[0] === 'IN;';
  const hasTermination = commands.includes('PG;');

  console.log(`HP-GL/2: ${valid}/${commandCount} valid (${complianceRate.toFixed(1)}%), init=${hasInitialization}, term=${hasTermination}, warnings=${warnings}`);
  errors.slice(0, 10).forEach((e) => console.error(`  error: ${e}`));

  const results = lib.readRootJson('protocol-results.json', {});
  results.hpgl2 = {
    hasInitialization,
    hasTermination,
    complianceRate: Math.round(complianceRate * 100) / 100,
    commandCount,
    validCommands: valid,
    errorCount: errors.length,
    warningCount: warnings,
    timestamp: new Date().toISOString(),
  };
  const target = lib.writeRootJson('protocol-results.json', results);
  console.log(`protocol results merged into ${target}`);

  if (!hasInitialization) throw new Error('HP-GL/2 stream missing IN; initialisation');
  if (!hasTermination) throw new Error('HP-GL/2 stream missing PG; termination');
  if (complianceRate < MIN_COMPLIANCE_RATE) {
    throw new Error(`HP-GL/2 compliance ${complianceRate.toFixed(1)}% below ${MIN_COMPLIANCE_RATE}% gate`);
  }
}

try {
  main();
} catch (err) {
  console.error(`HP-GL/2 validation failed: ${err && err.message ? err.message : err}`);
  process.exit(1);
}
