// ─────────────────────────────────────────────────────────────────────────────
// Bench Test 1 — Offline Dry-Run Parity Baseline (headless)
// Runs the exact production chain used by engine/cut-dispatch.ts without any
// UI or serial transport:
//   collect → weld (Martinez-Rueda) → blade-offset compensation →
//   buildSpoolStream (512B chunks) → Rust verify_hpgl2_output → FNV-1a hash
// Run: pnpm exec tsx scripts/bench-dry-run.ts
// ─────────────────────────────────────────────────────────────────────────────

import { computeBladeOffsetPath, unionRings, ringsToPolygons } from '../libs/motion-hal/src/index.js';
import type { CompensatedSegment, SpoolerContour } from '../libs/motion-hal/src/index.js';
import { buildSpoolStream } from '../libs/motion-hal/src/spooler/spooler.js';

const PX_PER_MM = 96 / 25.4;
const SPEED = 450;
const FORCE = 120;
const BLADE_OFFSET_MM = 0.25;
const OVERCUT_MM = 0.2;

function fnv1a(data: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < data.length; i++) {
    hash ^= data.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

interface CutPath { points: Array<{ x: number; y: number }>; closed: boolean }

/** Synthetic job: script-style overlapping circles + a concave star + a rect with a hole. */
function makeTestPaths(): CutPath[] {
  const circle = (cx: number, cy: number, r: number, seg = 48) =>
    Array.from({ length: seg }, (_, i) => {
      const a = (i / seg) * Math.PI * 2;
      return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
    });
  // two overlapping circles (exercises the weld)
  const paths: CutPath[] = [
    { points: circle(60, 60, 40), closed: true },
    { points: circle(90, 60, 40), closed: true },
  ];
  // concave star (exercises blade-offset pivots)
  const star: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 50 : 22;
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    star.push({ x: 200 + r * Math.cos(a), y: 60 + r * Math.sin(a) });
  }
  paths.push({ points: star, closed: true });
  // rect + interior hole ring (exercises multi-ring PU/PD)
  const rect = [
    { x: 280, y: 20 }, { x: 380, y: 20 }, { x: 380, y: 100 }, { x: 280, y: 100 },
  ];
  const hole = circle(330, 60, 18);
  paths.push({ points: rect, closed: true });
  paths.push({ points: hole, closed: true });
  return paths;
}

function weld(paths: CutPath[]): CutPath[] {
  const rings = paths
    .filter((p) => p.closed && p.points.length >= 3)
    .map((p) => p.points.map((q) => [q.x / PX_PER_MM, q.y / PX_PER_MM] as [number, number]));
  if (rings.length === 0) return paths;
  const welded = unionRings(ringsToPolygons(rings), 1e-6);
  const open = paths.filter((p) => !(p.closed && p.points.length >= 3));
  const weldedPaths: CutPath[] = welded.flatMap((poly) =>
    poly.map((ring) => ({ points: ring.map(([x, y]) => ({ x: x * PX_PER_MM, y: y * PX_PER_MM })), closed: true })),
  );
  return [...weldedPaths, ...open];
}

function compensate(paths: CutPath[]): SpoolerContour[] {
  return paths.map((path) => {
    const geometryMm = path.points.map((p) => ({ x: p.x / PX_PER_MM, y: p.y / PX_PER_MM }));
    let segments: CompensatedSegment[];
    if (BLADE_OFFSET_MM > 0 && geometryMm.length >= 2) {
      segments = computeBladeOffsetPath(
        geometryMm,
        { offsetMm: BLADE_OFFSET_MM, overcutMm: OVERCUT_MM, angleThresholdDeg: 30 },
        { closed: path.closed },
      );
    } else {
      const ring = path.closed ? [...geometryMm, geometryMm[0]!] : geometryMm;
      segments = [];
      for (let i = 1; i < ring.length; i++) {
        segments.push({ type: 'line', start: ring[i - 1]!, end: ring[i]! });
      }
    }
    return { segments };
  });
}

async function main() {
  const t0 = performance.now();
  const raw = makeTestPaths();
  const welded = weld(raw);
  const weldMs = performance.now() - t0;
  console.log(`paths: raw=${raw.length} welded=${welded.length} (weld ${weldMs.toFixed(2)}ms)`);

  const t1 = performance.now();
  const contours = compensate(welded);
  const jobInput = { contours, artboard: { widthPx: 400 * PX_PER_MM, heightPx: 150 * PX_PER_MM } };
  const spoolSettings = {
    format: 'hpgl2' as const,
    originPosition: 'bottom-left' as const,
    speedMmPerSecond: SPEED,
    force: FORCE,
    bladeOffsetMm: BLADE_OFFSET_MM,
  };
  const stream = buildSpoolStream(jobInput, spoolSettings);
  const data = stream.chunks.join('');
  const compileMs = performance.now() - t1;

  let cutLengthMm = 0;
  let travelLengthMm = 0;
  for (const c of contours) {
    for (const s of c.segments) {
      const len = Math.hypot(s.end.x - s.start.x, s.end.y - s.start.y);
      if (s.type === 'line') cutLengthMm += len; else travelLengthMm += len;
    }
  }
  const estSec = cutLengthMm / SPEED + travelLengthMm / (SPEED * 4);

  const t2 = performance.now();
  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);
  const bridge = require(require('node:path').resolve(process.cwd(), 'engines/titan-engine-bridge/index.node')) as { verify_hpgl2_output?: (s: string) => { valid?: boolean; errors?: string[] } };
  let verified = false;
  let verifyError = '';
  let verifyMs = 0;
  if (bridge?.verify_hpgl2_output) {
    const res = bridge.verify_hpgl2_output(data);
    verified = res.valid !== false;
    verifyError = res.errors?.[0] ?? '';
    verifyMs = performance.now() - t2;
  } else {
    verifyError = 'native verifier unavailable';
  }

  const hash = fnv1a(data);
  const pu = (data.match(/PU/g) ?? []).length;
  const pd = (data.match(/PD/g) ?? []).length;

  console.log('─── BENCH TEST 1 · OFFLINE DRY RUN ─────────────────────────');
  console.log(`protocol          : HPGL/2`);
  console.log(`payload           : ${data.length} bytes in ${stream.chunkCount} chunks (512B pacing)`);
  console.log(`commands          : ${stream.commands.length} · PU=${pu} PD=${pd}`);
  console.log(`geometry          : cut ${cutLengthMm.toFixed(1)}mm · travel ${travelLengthMm.toFixed(1)}mm`);
  console.log(`est runtime       : ${Math.floor(estSec / 60)}m ${Math.round(estSec % 60)}s @ ${SPEED}mm/s (rapids 4×)`);
  console.log(`stage timings     : weld ${weldMs.toFixed(2)}ms · compile ${compileMs.toFixed(2)}ms · verify ${verifyMs.toFixed(2)}ms`);
  console.log(`verification      : ${verified ? 'VALID ✓' : `INVALID ✗ ${verifyError}`}`);
  console.log(`payload hash      : ${hash}`);
  console.log(`header (256B)     : ${JSON.stringify(data.slice(0, 256))}`);
}

void main();
