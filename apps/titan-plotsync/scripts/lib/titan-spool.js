#!/usr/bin/env node
// ── Titan perf-gate shared helpers ─────────────────────────────────────────────
// Bootstrap for the plotsync perf-producer scripts (run-benchmarks,
// memory-leak-test, validate-hpgl2/gcode/gpgl). Loads the REAL repo sources
// (plotsync engine-bridge fallback + @titan/motion-hal) via the tsx require
// hook — no build step needed, so the CI gate jobs can run them after a plain
// `pnpm install`. All gate artefacts are written to the REPO ROOT because the
// consumer scripts (scripts/parse-benchmarks.js, check-memory-stats.js,
// protocol-compliance-report.js) read them from the checkout root.
// ─────────────────────────────────────────────────────────────────────────────

const fs = require('fs');
const path = require('path');

const LIB_DIR = __dirname;
const SCRIPTS_DIR = path.resolve(LIB_DIR, '..');
const PLOTSYNC_DIR = path.resolve(SCRIPTS_DIR, '..');
const REPO_ROOT = path.resolve(PLOTSYNC_DIR, '..', '..');
const MOTION_HAL_SRC = path.join(REPO_ROOT, 'libs', 'motion-hal', 'src');
const ENGINE_BRIDGE_TS = path.join(
  PLOTSYNC_DIR,
  'src',
  'renderer',
  'engine',
  'engine-bridge.ts',
);

try {
  // eslint-disable-next-line global-require
  require('tsx/cjs');
} catch (err) {
  console.error(
    'perf-gate bootstrap: missing devDependency "tsx" — run `pnpm install` from the repo root first.',
  );
  process.exit(2);
}

/** Deterministic PRNG (mulberry32) so gate workloads are comparable run to run. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomPoints(count, width, height, seed) {
  const rand = mulberry32(seed);
  return Array.from({ length: count }, () => ({
    x: rand() * width,
    y: rand() * height,
  }));
}

/** Star polygon (alternating radii) centred on (cx, cy). */
function starPolygon(cx, cy, outerR, innerR, vertices) {
  const pts = [];
  for (let i = 0; i < vertices; i++) {
    const angle = (i / vertices) * Math.PI * 2;
    const r = i % 2 === 0 ? outerR : innerR;
    pts.push({ x: cx + Math.cos(angle) * r, y: cy + Math.sin(angle) * r });
  }
  return pts;
}

/**
 * Canonical cut job shared by every gate: two compensated closed contours
 * (rectangle + star, drag-knife compensated exactly like production) plus a
 * Graphtec ARMS fiducial layout, on an 800x600 px artboard.
 */
function buildCanonicalJob() {
  // eslint-disable-next-line global-require
  const blade = require(path.join(MOTION_HAL_SRC, 'kinematics', 'blade-offset.ts'));
  // eslint-disable-next-line global-require
  const arms = require(path.join(MOTION_HAL_SRC, 'drivers', 'arms-marks.ts'));

  const knife = { offsetMm: 0.25, overcutMm: 0.1, angleThresholdDeg: 30 };
  const rect = [
    { x: 10, y: 10 },
    { x: 110, y: 10 },
    { x: 110, y: 60 },
    { x: 10, y: 60 },
  ];
  const star = starPolygon(150, 40, 25, 12, 12);
  const contours = [
    { segments: blade.computeBladeOffsetPath(rect, knife, { closed: true }) },
    { segments: blade.computeBladeOffsetPath(star, knife, { closed: true }) },
  ];
  const spec = arms.getArmsMarkSpec('graphtec-arms');
  const layout = arms.generateArmsMarkLayout({ x: 10, y: 10, width: 190, height: 60 }, spec);
  const artboard = { widthPx: 800, heightPx: 600 };
  return { contours, layout, artboard };
}

/** Compile the canonical job to a real spool stream for the given format. */
function spoolFor(format) {
  // eslint-disable-next-line global-require
  const spooler = require(path.join(MOTION_HAL_SRC, 'spooler', 'spooler.ts'));
  const job = buildCanonicalJob();
  return spooler.buildSpoolStream(
    {
      contours: job.contours,
      artboard: job.artboard,
      marks: job.layout,
      includeMarks: true,
    },
    {
      format,
      originPosition: 'bottom-left',
      speedMmPerSecond: 300,
      force: 80,
    },
  );
}

/** Load the real plotsync engine bridge (pure-JS fallback path headless). */
function loadEngineBridge() {
  // eslint-disable-next-line global-require
  const mod = require(ENGINE_BRIDGE_TS);
  if (!mod.engineBridge) throw new Error('engineBridge export not found');
  return mod.engineBridge;
}

function writeRootJson(filename, data) {
  const target = path.join(REPO_ROOT, filename);
  fs.writeFileSync(target, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  return target;
}

function readRootJson(filename, fallback) {
  const target = path.join(REPO_ROOT, filename);
  if (!fs.existsSync(target)) return fallback;
  return JSON.parse(fs.readFileSync(target, 'utf8'));
}

module.exports = {
  REPO_ROOT,
  MOTION_HAL_SRC,
  mulberry32,
  randomPoints,
  starPolygon,
  buildCanonicalJob,
  spoolFor,
  loadEngineBridge,
  writeRootJson,
  readRootJson,
};
