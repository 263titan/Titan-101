#!/usr/bin/env node
/**
 * Documentation health checker — Titan Production Suite.
 *
 * The documentation tree is the source of truth for implemented features and
 * TODOs. This script enforces that every component that exists in the
 * monorepo is documented to the repository standard, and that the index
 * documents link only to files that exist.
 *
 * Requirements enforced:
 *   1. Every component directory under apps/, services/, engines/, libs/ and
 *      authorities/ has a README.md containing an `#` title and a `## Overview`
 *      section (other domain-specific sections are required by the writing
 *      standard, but existence + overview is the automated gate).
 *   2. Supplementary areas (sdk/, tools/scripts/, tools/protoc/) each have a
 *      README.
 *   3. The root README ('README.md') declares a "Subsystem Status Matrix"
 *      section that lists every component by name.
 *   4. Markdown links inside docs index files (docs/architecture/README.md,
 *      docs/api/README.md, docs/architecture/README.md child entries) resolve
 *      to real files.
 *
 * Usage:
 *   node scripts/check-docs.mjs            # exits 1 on any gap
 *   node scripts/check-docs.mjs --report   # always exits 0, prints gaps
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');

const AREA_DIRS = ['apps', 'services', 'engines', 'libs', 'authorities'];
const EXTRA_DIRS = [
  { dir: 'sdk' },
  { dir: 'tools/scripts' },
  { dir: 'tools/protoc' },
];

function listComponents(area) {
  const abs = path.join(ROOT, area);
  if (!fs.existsSync(abs)) return [];
  return fs
    .readdirSync(abs, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => `${area}/${e.name}`);
}

function hasCompliantReadme(rel) {
  const readme = path.join(ROOT, rel, 'README.md');
  if (!fs.existsSync(readme)) return { ok: false, reason: 'missing README.md' };
  const text = fs.readFileSync(readme, 'utf8');
  if (!/^#\s+/.test(text)) return { ok: false, reason: 'no H1 title' };
  if (!/^##\s+Overview/im.test(text)) return { ok: false, reason: 'no `## Overview` section' };
  return { ok: true };
}

/** Validate markdown file links `](target)` resolve relative to the file. */
function checkLinks(mdRel) {
  const abs = path.join(ROOT, mdRel);
  const text = fs.readFileSync(abs, 'utf8');
  const broken = [];
  for (const match of text.matchAll(/\]\(([^)#]+)(?:#[^)]*)?\)/g)) {
    const target = match[1];
    if (!target || /^[a-z]+:\/\//i.test(target)) continue;
    const resolved = path.resolve(path.dirname(abs), target);
    if (!fs.existsSync(resolved)) broken.push(target);
  }
  return broken;
}

const components = AREA_DIRS.flatMap(listComponents);
const extras = EXTRA_DIRS.map((e) => e.dir);

const issues = [];
let documented = 0;

for (const rel of [...components, ...extras]) {
  const r = hasCompliantReadme(rel);
  if (r.ok) {
    documented += 1;
  } else {
    issues.push(`  [MISSING] ${rel}/README.md — ${r.reason}`);
  }
}

// Root README must carry the subsystem status matrix naming every component.
const rootReadme = path.join(ROOT, 'README.md');
const rootText = fs.readFileSync(rootReadme, 'utf8');
if (!/^##\s+Subsystem Status Matrix/im.test(rootText)) {
  issues.push('  [INDEX] README.md is missing the `## Subsystem Status Matrix` section');
} else {
  for (const name of components.map((c) => c.replace('/', '/'))) {
    const plain = name.split('/').pop();
    if (!rootText.includes(plain)) issues.push(`  [INDEX] README.md status matrix omits ${name}`);
  }
}

// Index link integrity.
for (const idx of [
  'docs/architecture/README.md',
  'docs/api/README.md',
]) {
  for (const broken of checkLinks(idx)) {
    issues.push(`  [LINK] ${idx} -> ${broken} (broken)`);
  }
}

const total = components.length + extras.length;
const healthPct = total === 0 ? 100 : Math.round((documented / total) * 100);
const indexOk = issues.filter((i) => i.includes('[INDEX]') || i.includes('[LINK]')).length === 0;
const overall = issues.length === 0 ? 100 : Math.min(healthPct, indexOk ? healthPct : healthPct - 1);

console.log(`Documentation health: ${documented}/${total} components documented (${healthPct}%)`);
console.log(`Component/README compliance: ${issues.filter((i) => i.includes('[MISSING]')).length} gaps`);
console.log(`Index integrity: ${indexOk ? 'OK' : 'broken links or missing matrix entries'}`);
if (issues.length > 0) {
  console.log('\nGaps:');
  for (const i of issues) console.log(i);
}

const fail = !process.argv.includes('--report') && overall < 100;
if (fail) {
  console.error('\nDocumentation health below 100%. Run `node scripts/check-docs.mjs --report` to list gaps.');
  process.exit(1);
}
console.log(overall >= 100 ? '\nDocumentation health: 100% - OK' : '');