// ─────────────────────────────────────────────────────────────────────────────
// Titan Launcher — Titan Resolution Matrix (render binding)
//
// Authoritative TypeScript mirror of the plotvision-engine resolution matrix
// (`engines/plotvision-engine/src/resolution_matrix.rs`). This module is the
// single source of truth the Launcher UI binds against for the RenderPlan
// metadata produced by the Titan Ultra-HD pipeline.
//
// The native production path is the N-API bridge (`titan-engine-bridge`):
//   get_titan_profiles() / resolve_titan_profile(name) / titan_vsdt_ladder()
// which return JSON with exactly this shape. The TypeScript derivation below
// matches those bindings 1:1 so the renderer renders identically whether it
// consumes the native bridge output or this packaged snapshot.
// ─────────────────────────────────────────────────────────────────────────────

export const UM_PER_INCH = 25_400.0; // microns per inch

export interface TitanResolutionProfile {
  name: string;
  dpiX: number;
  dpiY: number;
  minDropPL: number;
  maxDropPL: number;
  vsdtLevels: number;
  defaultPassCount: number;
  poissonScreening: boolean;
  defaultChokePx: number;
}

export interface ResolutionRenderConfig {
  profile: TitanResolutionProfile;
  vsdtPL: number[];
  mediaGridStepUm: number;
  carriageGridStepUm: number;
  chokeUm: number;
  registrationToleranceMm: number;
  mediaAdvanceStepUm: number;
  dominatesUltraHd: boolean;
}

export interface RenderPlan {
  screenKind: 'poisson-electrostatic' | 'blue-noise-fm';
  passCount: number;
  uvCureDelayMs: number;
  clipMode: 'geodesic-perceptual' | 'none';
  synthesizeSpotWhite: boolean;
  synthesizeVarnish: boolean;
  inkEdgeChokePx: number;
  rationale: string[];
}

function gridStepUm(dpi: number): number {
  return UM_PER_INCH / dpi;
}

function chokeUm(p: TitanResolutionProfile): number {
  return p.defaultChokePx * gridStepUm(p.dpiY);
}

/** Geometric VSDT ladder between min and max pL across `vsdtLevels` bins. */
function vsdtLevelsPl(p: TitanResolutionProfile): number[] {
  const n = Math.max(1, p.vsdtLevels);
  if (n === 1) return [0.5 * (p.minDropPL + p.maxDropPL)];
  const t = Math.log(p.maxDropPL / p.minDropPL) / (n - 1);
  return Array.from({ length: n }, (_, i) =>
    Math.round(p.minDropPL * Math.exp(t * i) * 1000) / 1000,
  );
}

/** Maps local density rho ∈ [0,1] to a VSDT drop-level index [0, n). */
export function vsdtLevelIndex(p: TitanResolutionProfile, rho: number): number {
  const n = Math.max(1, p.vsdtLevels);
  const r = Math.min(1, Math.max(0, rho));
  return Math.min(n - 1, Math.round(r * (n - 1)));
}

function dominatesUltraHd(p: TitanResolutionProfile): boolean {
  return p.dpiX >= 1440 && p.dpiY >= 2880 && p.vsdtLevels >= 3 && p.poissonScreening;
}

function resolveProfile(p: TitanResolutionProfile): ResolutionRenderConfig {
  const y = gridStepUm(p.dpiY);
  const registration = p.dpiY >= 1440 ? 0.02 : 0.05;
  return {
    profile: p,
    vsdtPL: vsdtLevelsPl(p),
    mediaGridStepUm: y,
    carriageGridStepUm: gridStepUm(p.dpiX),
    chokeUm: chokeUm(p),
    registrationToleranceMm: registration,
    mediaAdvanceStepUm: y,
    dominatesUltraHd: dominatesUltraHd(p),
  };
}

function toRenderPlan(cfg: ResolutionRenderConfig): RenderPlan {
  const p = cfg.profile;
  return {
    screenKind: p.poissonScreening ? 'poisson-electrostatic' : 'blue-noise-fm',
    passCount: p.defaultPassCount,
    uvCureDelayMs: 80 + 2 * p.defaultPassCount,
    clipMode: p.dpiY >= 2880 ? 'geodesic-perceptual' : 'none',
    synthesizeSpotWhite: p.dpiY >= 2880,
    synthesizeVarnish: p.dpiY >= 2880,
    inkEdgeChokePx: Math.round(p.defaultChokePx),
    rationale: [
      `${p.name} resolution grid ${cfg.carriageGridStepUm.toFixed(2)}x${cfg.mediaGridStepUm.toFixed(2)} µm`,
      `VSDT ladder ${cfg.vsdtPL.map((v) => v.toFixed(1)).join(',')} pL`,
    ],
  };
}

/** Metadata JSON identical in shape to the native RenderPlan metadata payload. */
export function toMetadataJson(cfg: ResolutionRenderConfig): Record<string, unknown> {
  return {
    profile: cfg.profile.name,
    dpi: [cfg.profile.dpiX, cfg.profile.dpiY],
    gridStepUm: [Number(cfg.carriageGridStepUm.toFixed(2)), Number(cfg.mediaGridStepUm.toFixed(2))],
    vsdtPL: cfg.vsdtPL.map((v) => Number(v.toFixed(1))),
    chokeUm: Number(cfg.chokeUm.toFixed(2)),
    poisson: cfg.profile.poissonScreening,
    passCount: cfg.profile.defaultPassCount,
    registrationToleranceMm: cfg.registrationToleranceMm,
    mediaFeedStepUm: Number(cfg.mediaAdvanceStepUm.toFixed(2)),
  };
}

export interface TitanProfileSummary {
  profile: TitanResolutionProfile;
  config: ResolutionRenderConfig;
  renderPlan: RenderPlan;
  metadataJson: Record<string, unknown>;
}

function summarize(p: TitanResolutionProfile): TitanProfileSummary {
  const cfg = resolveProfile(p);
  return { profile: p, config: cfg, renderPlan: toRenderPlan(cfg), metadataJson: toMetadataJson(cfg) };
}

// ── Standardized Titan Print Resolution Matrix ──────────────────────────────
// Constants mirror `ALL_TITAN_PROFILES` in ascending capability order.

export const TITAN_EXPRESS: TitanResolutionProfile = {
  name: 'Titan Express', dpiX: 720, dpiY: 720,
  minDropPL: 6.0, maxDropPL: 12.0, vsdtLevels: 3,
  defaultPassCount: 4, poissonScreening: true, defaultChokePx: 1.5,
};

export const TITAN_PRODUCTION: TitanResolutionProfile = {
  name: 'Titan Production', dpiX: 720, dpiY: 1080,
  minDropPL: 4.0, maxDropPL: 8.0, vsdtLevels: 3,
  defaultPassCount: 6, poissonScreening: true, defaultChokePx: 1.5,
};

export const TITAN_PRECISION: TitanResolutionProfile = {
  name: 'Titan Precision', dpiX: 720, dpiY: 1440,
  minDropPL: 2.5, maxDropPL: 6.0, vsdtLevels: 3,
  defaultPassCount: 8, poissonScreening: true, defaultChokePx: 2.0,
};

export const TITAN_MASTER_PRO: TitanResolutionProfile = {
  name: 'Titan Master-Pro', dpiX: 1080, dpiY: 1440,
  minDropPL: 2.0, maxDropPL: 4.5, vsdtLevels: 3,
  defaultPassCount: 12, poissonScreening: true, defaultChokePx: 2.0,
};

/** Titan Ultra-HD Master — 1440 × 2880 DPI @ 1.5–3.5 pL VSDT, 8.82 µm media pitch. */
export const TITAN_ULTRA_HD: TitanResolutionProfile = {
  name: 'Titan Ultra-HD Master', dpiX: 1440, dpiY: 2880,
  minDropPL: 1.5, maxDropPL: 3.5, vsdtLevels: 3,
  defaultPassCount: 16, poissonScreening: true, defaultChokePx: 2.0,
};

export const ALL_TITAN_PROFILES: TitanResolutionProfile[] = [
  TITAN_EXPRESS,
  TITAN_PRODUCTION,
  TITAN_PRECISION,
  TITAN_MASTER_PRO,
  TITAN_ULTRA_HD,
];

export const TITAN_SUMMARIES: TitanProfileSummary[] = ALL_TITAN_PROFILES.map(summarize);

export function profileByName(name: string): TitanResolutionProfile | undefined {
  return ALL_TITAN_PROFILES.find((p) => p.name === name);
}

export function resolveProfileByName(name: string): TitanProfileSummary | undefined {
  const p = profileByName(name);
  return p === undefined ? undefined : summarize(p);
}
