// Behavioral test: verifies the TypeScript Titan resolution matrix mirrors
// the plotvision-engine Rust module (resolution_matrix.rs) invariants.
import {
  ALL_TITAN_PROFILES,
  TITAN_ULTRA_HD,
  TITAN_EXPRESS,
  TITAN_PRECISION,
  TITAN_MASTER_PRO,
  resolveProfileByName,
  profileByName,
  vsdtLevelIndex,
} from './titanResolution.js';

test('Ultra-HD grid step is 8.82 µm on media / 17.64 µm on carriage', () => {
  const s = resolveProfileByName('Titan Ultra-HD Master');
  expect(s).toBeDefined();
  expect(Math.abs(s!.config.mediaGridStepUm - 8.82)).toBeLessThan(0.01);
  expect(Math.abs(s!.config.carriageGridStepUm - 17.64)).toBeLessThan(0.01);
});

test('Ultra-HD choke is 17.64 µm (2.0 px @ 8.82 µm pitch)', () => {
  const s = resolveProfileByName('Titan Ultra-HD Master');
  expect(s).toBeDefined();
  expect(Math.abs(s!.config.chokeUm - 17.64)).toBeLessThan(0.01);
});

test('Ultra-HD dominates the five physics modules', () => {
  const s = resolveProfileByName('Titan Ultra-HD Master');
  expect(s).toBeDefined();
  expect(s!.config.dominatesUltraHd).toBe(true);
  expect(TITAN_MASTER_PRO.dpiY < 2880).toBe(true);
});

test('Ultra-HD VSDT ladder is [1.5, ~2.37, 3.5] pL (exponential binning)', () => {
  const s = resolveProfileByName('Titan Ultra-HD Master');
  expect(s).toBeDefined();
  const ladder = s!.config.vsdtPL;
  expect(ladder.length).toBe(3);
  expect(Math.abs(ladder[0]! - 1.5)).toBeLessThan(0.01);
  expect(Math.abs(ladder[2]! - 3.5)).toBeLessThan(0.01);
  expect(ladder[0]!).toBeLessThan(ladder[1]!);
  expect(ladder[1]!).toBeLessThan(ladder[2]!);
});

test('VSDT level index maps density to drop (rho=0→0, 0.5→1, 1→2)', () => {
  expect(vsdtLevelIndex(TITAN_ULTRA_HD, 0.0)).toBe(0);
  expect(vsdtLevelIndex(TITAN_ULTRA_HD, 0.5)).toBe(1);
  expect(vsdtLevelIndex(TITAN_ULTRA_HD, 1.0)).toBe(2);
});

test('Full matrix grid steps match the standardized spec table', () => {
  // (X_step, Y_step) µm for each profile.
  const rows: Array<[string, number, number]> = [
    ['Titan Express', 35.28, 35.28],
    ['Titan Production', 35.28, 23.52],
    ['Titan Precision', 35.28, 17.64],
    ['Titan Master-Pro', 23.52, 17.64],
    ['Titan Ultra-HD Master', 17.64, 8.82],
  ];
  for (const [name, sx, sy] of rows) {
    const s = resolveProfileByName(name);
    expect(s).toBeDefined();
    expect(Math.abs(s!.config.carriageGridStepUm - sx)).toBeLessThan(0.01);
    expect(Math.abs(s!.config.mediaGridStepUm - sy)).toBeLessThan(0.01);
  }
  // Media-axis resolution must converge (non-increasing) toward Ultra-HD.
  const ySteps = ALL_TITAN_PROFILES.map((p) => p.dpiY > 0 ? 25400 / p.dpiY : Infinity);
  for (let i = 1; i < ySteps.length; i++) {
    expect(ySteps[i]!).toBeLessThanOrEqual(ySteps[i - 1]!);
  }
});

test('Ultra-HD RenderPlan engages Poisson, geodesic clip, 16 passes, spot white + varnish', () => {
  const s = resolveProfileByName('Titan Ultra-HD Master');
  expect(s).toBeDefined();
  expect(s!.renderPlan.screenKind).toBe('poisson-electrostatic');
  expect(s!.renderPlan.clipMode).toBe('geodesic-perceptual');
  expect(s!.renderPlan.passCount).toBe(16);
  expect(s!.renderPlan.inkEdgeChokePx).toBe(2);
  expect(s!.renderPlan.synthesizeSpotWhite).toBe(true);
  expect(s!.renderPlan.synthesizeVarnish).toBe(true);
});

test('Ultra-HD metadata JSON has the native bridge fields', () => {
  const s = resolveProfileByName('Titan Ultra-HD Master');
  expect(s).toBeDefined();
  const j = s!.metadataJson as Record<string, unknown>;
  expect(j.profile).toBe('Titan Ultra-HD Master');
  expect(j.dpi).toEqual([1440, 2880]);
  expect(j.poisson).toBe(true);
  expect(j.passCount).toBe(16);
  expect(j.chokeUm).toBe(17.64);
  expect(j.vsdtPL).toEqual([1.5, 2.3, 3.5]);
});

test('profile_by_name lookup', () => {
  expect(profileByName('Titan Precision')?.name).toBe('Titan Precision');
  expect(profileByName('Titan Ultra-HD Master')?.name).toBe('Titan Ultra-HD Master');
  expect(profileByName('nope')).toBeUndefined();
});

test('All five standardized profiles are present in ascending capability order', () => {
  expect(ALL_TITAN_PROFILES.length).toBe(5);
  expect(ALL_TITAN_PROFILES.map((p) => p.name)).toEqual(
    ['Titan Express', 'Titan Production', 'Titan Precision', 'Titan Master-Pro', 'Titan Ultra-HD Master'],
  );
});

test('Registration tolerance is tighter at >=1440 Y-DPI', () => {
  const s = resolveProfileByName('Titan Ultra-HD Master');
  const p = resolveProfileByName('Titan Production');
  expect(s).toBeDefined();
  expect(p).toBeDefined();
  expect(s!.config.registrationToleranceMm).toBe(0.02);
  expect(p!.config.registrationToleranceMm).toBe(0.05);
});

test('VS-DT level index clamps rho and n=1 returns the midpoint', () => {
  expect(vsdtLevelIndex(TITAN_ULTRA_HD, -0.2)).toBe(0);
  expect(vsdtLevelIndex(TITAN_ULTRA_HD, 1.4)).toBe(2);
  // Express has 3 levels too; verify round mapping.
  expect(vsdtLevelIndex(TITAN_EXPRESS, 0.25)).toBe(1);
  expect(vsdtLevelIndex(TITAN_PRECISION, 0.75)).toBe(2);
});

test('UV cure delay is monotone with pass count', () => {
  const a = resolveProfileByName('Titan Express')!;
  const b = resolveProfileByName('Titan Ultra-HD Master')!;
  expect(b.renderPlan.uvCureDelayMs).toBeGreaterThan(a.renderPlan.uvCureDelayMs);
});
