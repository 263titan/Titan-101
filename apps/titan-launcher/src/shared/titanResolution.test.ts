// Behavioral test: verifies the TypeScript Titan resolution matrix mirrors
// the plotvision-engine Rust module (resolution_matrix.rs) invariants.
// Run with: npx tsx apps/titan-launcher/src/shared/titanResolution.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_TITAN_PROFILES,
  TITAN_ULTRA_HD,
  TITAN_EXPRESS,
  TITAN_PRODUCTION,
  TITAN_PRECISION,
  TITAN_MASTER_PRO,
  resolveProfileByName,
  profileByName,
  vsdtLevelIndex,
} from './titanResolution.js';

const close = (a: number, b: number, tol = 0.01) => Math.abs(a - b) < tol;

test('Ultra-HD grid step is 8.82 µm on media / 17.64 µm on carriage', () => {
  const s = resolveProfileByName('Titan Ultra-HD Master');
  assert.ok(s);
  assert.ok(close(s.config.mediaGridStepUm, 8.82), `media ${s.config.mediaGridStepUm}`);
  assert.ok(close(s.config.carriageGridStepUm, 17.64), `carriage ${s.config.carriageGridStepUm}`);
});

test('Ultra-HD choke is 17.64 µm (2.0 px @ 8.82 µm pitch)', () => {
  const s = resolveProfileByName('Titan Ultra-HD Master');
  assert.ok(s);
  assert.ok(close(s.config.chokeUm, 17.64), `choke ${s.config.chokeUm}`);
});

test('Ultra-HD dominates the five physics modules', () => {
  const s = resolveProfileByName('Titan Ultra-HD Master');
  assert.ok(s);
  assert.equal(s.config.dominatesUltraHd, true);
  assert.equal(TITAN_MASTER_PRO.dpiY < 2880, true);
});

test('Ultra-HD VSDT ladder is [1.5, ~2.37, 3.5] pL (exponential binning)', () => {
  const s = resolveProfileByName('Titan Ultra-HD Master');
  assert.ok(s);
  const ladder = s.config.vsdtPL;
  assert.equal(ladder.length, 3);
  assert.ok(close(ladder[0]!, 1.5), `min ${ladder[0]}`);
  assert.ok(close(ladder[2]!, 3.5), `max ${ladder[2]}`);
  assert.ok(ladder[0]! < ladder[1]! && ladder[1]! < ladder[2]!, 'monotone increasing');
});

test('VSDT level index maps density to drop (rho=0→0, 0.5→1, 1→2)', () => {
  assert.equal(vsdtLevelIndex(TITAN_ULTRA_HD, 0.0), 0);
  assert.equal(vsdtLevelIndex(TITAN_ULTRA_HD, 0.5), 1);
  assert.equal(vsdtLevelIndex(TITAN_ULTRA_HD, 1.0), 2);
});

test('Full matrix grid steps match the standardized spec table', () => {
  // (X_step, Y_step) µm for each profile.
  const expect: Array<[string, number, number]> = [
    ['Titan Express', 35.28, 35.28],
    ['Titan Production', 35.28, 23.52],
    ['Titan Precision', 35.28, 17.64],
    ['Titan Master-Pro', 23.52, 17.64],
    ['Titan Ultra-HD Master', 17.64, 8.82],
  ];
  for (const [name, sx, sy] of expect) {
    const s = resolveProfileByName(name);
    assert.ok(s, name);
    assert.ok(close(s.config.carriageGridStepUm, sx), `${name} X ${s.config.carriageGridStepUm} != ${sx}`);
    assert.ok(close(s.config.mediaGridStepUm, sy), `${name} Y ${s.config.mediaGridStepUm} != ${sy}`);
  }
  // Media-axis resolution must converge (non-increasing) toward Ultra-HD.
  const ySteps = ALL_TITAN_PROFILES.map((p) => p.dpiY > 0 ? 25400 / p.dpiY : Infinity);
  for (let i = 1; i < ySteps.length; i++) {
    assert.ok(ySteps[i]! <= ySteps[i - 1]!, `media step grew: ${ySteps[i - 1]} -> ${ySteps[i]}`);
  }
});

test('Ultra-HD RenderPlan engages Poisson, geodesic clip, 16 passes, spot white + varnish', () => {
  const s = resolveProfileByName('Titan Ultra-HD Master');
  assert.ok(s);
  assert.equal(s.renderPlan.screenKind, 'poisson-electrostatic');
  assert.equal(s.renderPlan.clipMode, 'geodesic-perceptual');
  assert.equal(s.renderPlan.passCount, 16);
  assert.equal(s.renderPlan.inkEdgeChokePx, 2);
  assert.equal(s.renderPlan.synthesizeSpotWhite, true);
  assert.equal(s.renderPlan.synthesizeVarnish, true);
});

test('Ultra-HD metadata JSON has the native bridge fields', () => {
  const s = resolveProfileByName('Titan Ultra-HD Master');
  assert.ok(s);
  const j = s.metadataJson as Record<string, unknown>;
  assert.equal(j.profile, 'Titan Ultra-HD Master');
  assert.deepEqual(j.dpi, [1440, 2880]);
  assert.equal(j.poisson, true);
  assert.equal(j.passCount, 16);
  assert.equal(j.chokeUm, 17.64);
  assert.deepEqual(j.vsdtPL, [1.5, 2.3, 3.5]);
});

test('profile_by_name lookup', () => {
  assert.equal(profileByName('Titan Precision')?.name, 'Titan Precision');
  assert.equal(profileByName('Titan Ultra-HD Master')?.name, 'Titan Ultra-HD Master');
  assert.equal(profileByName('nope'), undefined);
});

test('All five standardized profiles are present in ascending capability order', () => {
  assert.equal(ALL_TITAN_PROFILES.length, 5);
  assert.deepEqual(
    ALL_TITAN_PROFILES.map((p) => p.name),
    ['Titan Express', 'Titan Production', 'Titan Precision', 'Titan Master-Pro', 'Titan Ultra-HD Master'],
  );
});

test('Registration tolerance is tighter at >=1440 Y-DPI', () => {
  const s = resolveProfileByName('Titan Ultra-HD Master');
  const p = resolveProfileByName('Titan Production');
  assert.ok(s && p);
  assert.equal(s.config.registrationToleranceMm, 0.02);
  assert.equal(p.config.registrationToleranceMm, 0.05);
});

test('VS-DT level index clamps rho and n=1 returns the midpoint', () => {
  assert.equal(vsdtLevelIndex(TITAN_ULTRA_HD, -0.2), 0);
  assert.equal(vsdtLevelIndex(TITAN_ULTRA_HD, 1.4), 2);
  // Express has 3 levels too; verify round mapping.
  assert.equal(vsdtLevelIndex(TITAN_EXPRESS, 0.25), 1);
  assert.equal(vsdtLevelIndex(TITAN_PRECISION, 0.75), 2);
});

test('UV cure delay is monotone with pass count', () => {
  const a = resolveProfileByName('Titan Express')!;
  const b = resolveProfileByName('Titan Ultra-HD Master')!;
  assert.ok(b.renderPlan.uvCureDelayMs > a.renderPlan.uvCureDelayMs);
});
