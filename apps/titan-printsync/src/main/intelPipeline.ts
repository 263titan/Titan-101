// ─────────────────────────────────────────────────────────────────────────────
// intelPipeline.ts — IPC bridge for Physics-Informed Ink Coverage Analytics.
// Inlines a minimal InkEstimator to avoid cross-package relative imports.
// ─────────────────────────────────────────────────────────────────────────────
import { ipcMain } from 'electron';
import { createLogger } from '@titan/common';

const log = createLogger('intelPipeline');

// ── Types (subset of @titan/production-intel) ────────────────────────────────

interface SubstratePorosityFactors {
  absorptionCoefficient: number;
  spreadingFactor: number;
  surfaceEnergyMnM: number;
  roughnessRa: number;
  porosityFraction: number;
}

interface InkChemistryProfile {
  channelName: string;
  viscosityCp: number;
  surfaceTensionMnM: number;
  pigmentVolumeConcentration: number;
  densityGml: number;
  costPerLitre: number;
}

interface InkCostMetrics {
  channelName: string;
  totalPicoliters: number;
  totalMilliliters: number;
  totalLitres: number;
  calculatedCost: number;
  percentOfTotal: number;
  kmEfficiency: number;
  dotGainFactor: number;
}

interface ProductionIntelCostReport {
  jobId: string;
  totalCalculatedCost: number;
  channels: InkCostMetrics[];
  confidenceScore: number;
  totalPicoliters: number;
  totalMilliliters: number;
  estimatedPrintTimeSeconds: number;
  dropDistribution: Record<string, { small: number; medium: number; large: number }>;
}

// ── Ink Chemistry Database ───────────────────────────────────────────────────

const INK_CHEMISTRY: Record<string, InkChemistryProfile> = {
  Cyan:    { channelName: 'Cyan',    viscosityCp: 12.5, surfaceTensionMnM: 28.5, pigmentVolumeConcentration: 0.18, densityGml: 1.02, costPerLitre: 145 },
  Magenta: { channelName: 'Magenta', viscosityCp: 11.8, surfaceTensionMnM: 29.0, pigmentVolumeConcentration: 0.16, densityGml: 1.01, costPerLitre: 145 },
  Yellow:  { channelName: 'Yellow',  viscosityCp: 10.5, surfaceTensionMnM: 27.5, pigmentVolumeConcentration: 0.14, densityGml: 0.99, costPerLitre: 135 },
  Black:   { channelName: 'Black',   viscosityCp: 14.2, surfaceTensionMnM: 31.0, pigmentVolumeConcentration: 0.22, densityGml: 1.08, costPerLitre: 155 },
  White:   { channelName: 'White',   viscosityCp: 18.5, surfaceTensionMnM: 32.0, pigmentVolumeConcentration: 0.35, densityGml: 1.35, costPerLitre: 185 },
  Varnish: { channelName: 'Varnish', viscosityCp: 8.0,  surfaceTensionMnM: 25.0, pigmentVolumeConcentration: 0.0,  densityGml: 0.95, costPerLitre: 120 },
};

const DROP_PL = { small: 3.5, medium: 7.0, large: 14.0 };

// ── Minimal Inline Estimator ─────────────────────────────────────────────────

function computeKMEfficiency(ch: string): number {
  const c = INK_CHEMISTRY[ch];
  if (!c) return 1.0;
  const pv = 1.0 - c.pigmentVolumeConcentration * 0.3;
  const visc = 1.0 + (c.viscosityCp - 12.0) * 0.008;
  return Math.max(0.7, Math.min(1.3, pv * visc));
}

function computeDotGainFactor(ch: string, p: SubstratePorosityFactors): number {
  const rough = 1.0 + p.roughnessRa * 0.02;
  const poro = 1.0 + p.porosityFraction * 0.5;
  const c = INK_CHEMISTRY[ch];
  const wet = c ? 0.8 + (p.surfaceEnergyMnM / c.surfaceTensionMnM) * 0.2 : 1.0;
  return rough * poro * wet;
}

function computeAdjustedVolume(raw: number, ch: string, p: SubstratePorosityFactors): number {
  const c = INK_CHEMISTRY[ch];
  const visc = c ? 1.0 + (c.viscosityCp - 12.0) * 0.005 : 1.0;
  const pigm = c && c.pigmentVolumeConcentration > 0 ? 1.0 - c.pigmentVolumeConcentration * 0.15 : 1.0;
  return raw * p.absorptionCoefficient * p.spreadingFactor * visc * pigm;
}

async function computeInkFootprint(
  jobId: string,
  matrix: Record<string, { small: number; medium: number; large: number }>,
  porosity: SubstratePorosityFactors,
  costOverrides?: Record<string, number>,
): Promise<ProductionIntelCostReport> {
  let totalCost = 0;
  let totalPl = 0;
  const channels: InkCostMetrics[] = [];
  const dist: Record<string, { small: number; medium: number; large: number }> = {};

  for (const [name, counts] of Object.entries(matrix)) {
    const raw = counts.small * DROP_PL.small + counts.medium * DROP_PL.medium + counts.large * DROP_PL.large;
    if (raw === 0) { dist[name] = { small: 0, medium: 0, large: 0 }; continue; }

    const adj = computeAdjustedVolume(raw, name, porosity);
    const km = computeKMEfficiency(name);
    const dg = computeDotGainFactor(name, porosity);
    const final = adj * (1 / km) * dg;

    const ml = final / 1_000_000_000;
    const L = ml / 1000;
    const cpl = costOverrides?.[name] ?? INK_CHEMISTRY[name]?.costPerLitre ?? 145;
    const cost = L * cpl;

    totalCost += cost;
    totalPl += final;
    channels.push({
      channelName: name, totalPicoliters: final, totalMilliliters: ml, totalLitres: L,
      calculatedCost: Number(cost.toFixed(4)), percentOfTotal: 0,
      kmEfficiency: Number(km.toFixed(4)), dotGainFactor: Number(dg.toFixed(4)),
    });
    dist[name] = { ...counts };
  }

  for (const ch of channels) ch.percentOfTotal = totalPl > 0 ? Number(((ch.totalPicoliters / totalPl) * 100).toFixed(2)) : 0;

  const withData = channels.filter(ch => INK_CHEMISTRY[ch.channelName]).length;
  const confidence = Math.min(0.995, 0.85 + (withData / Math.max(1, channels.length)) * 0.145);
  const totalDrops = Object.values(matrix).reduce((s, c) => s + c.small + c.medium + c.large, 0);

  return {
    jobId, totalCalculatedCost: Number(totalCost.toFixed(2)), channels,
    confidenceScore: Number(confidence.toFixed(4)), totalPicoliters: totalPl,
    totalMilliliters: totalPl / 1_000_000_000,
    estimatedPrintTimeSeconds: Math.round(totalDrops / 40_000), dropDistribution: dist,
  };
}

function estimateSingleChannel(
  name: string, small: number, medium: number, large: number, porosity: SubstratePorosityFactors,
): { picoliters: number; millilitres: number; cost: number } {
  const raw = small * DROP_PL.small + medium * DROP_PL.medium + large * DROP_PL.large;
  const adj = computeAdjustedVolume(raw, name, porosity);
  const ml = adj / 1_000_000_000;
  const cpl = INK_CHEMISTRY[name]?.costPerLitre ?? 145;
  return { picoliters: adj, millilitres: ml, cost: Number(((ml / 1000) * cpl).toFixed(4)) };
}

// ── Substrate Physics Profiles ───────────────────────────────────────────────

const SUBSTRATE_PHYSICS: Record<string, SubstratePorosityFactors> = {
  'canvas-matte':    { absorptionCoefficient: 1.18, spreadingFactor: 1.05, surfaceEnergyMnM: 42.0, roughnessRa: 2.5, porosityFraction: 0.12 },
  'vinyl-gloss':     { absorptionCoefficient: 1.0,  spreadingFactor: 1.02, surfaceEnergyMnM: 36.0, roughnessRa: 0.4, porosityFraction: 0.03 },
  'vinyl-matte':     { absorptionCoefficient: 1.05, spreadingFactor: 1.03, surfaceEnergyMnM: 38.0, roughnessRa: 1.2, porosityFraction: 0.06 },
  'paper-premium':   { absorptionCoefficient: 1.12, spreadingFactor: 1.08, surfaceEnergyMnM: 44.0, roughnessRa: 0.6, porosityFraction: 0.08 },
  'backlit-film':    { absorptionCoefficient: 0.95, spreadingFactor: 1.01, surfaceEnergyMnM: 34.0, roughnessRa: 0.2, porosityFraction: 0.02 },
  'corrugated':      { absorptionCoefficient: 1.35, spreadingFactor: 1.15, surfaceEnergyMnM: 48.0, roughnessRa: 4.0, porosityFraction: 0.22 },
};

// ── IPC Handlers ─────────────────────────────────────────────────────────────

export function setupProductionIntelHandlers(): void {
  ipcMain.handle(
    'intel:calculate-ink-cost',
    async (_event, payload: {
      jobId: string;
      matrix: Record<string, { small: number; medium: number; large: number }>;
      substrateId: string;
      costOverrides?: Record<string, number>;
    }) => {
      try {
        const sub = SUBSTRATE_PHYSICS[payload.substrateId] ?? SUBSTRATE_PHYSICS['vinyl-gloss']!;
        const report = await computeInkFootprint(payload.jobId, payload.matrix, sub, payload.costOverrides);
        log.info('Ink cost computed', { jobId: payload.jobId, totalCost: report.totalCalculatedCost, channels: report.channels.length });
        return { success: true, report };
      } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : String(error);
        log.error('Ink cost computation failed', new Error(msg));
        return { success: false, error: msg };
      }
    },
  );

  ipcMain.handle(
    'intel:estimate-channel',
    async (_event, payload: {
      channelName: string; small: number; medium: number; large: number; substrateId: string;
    }) => {
      try {
        const sub = SUBSTRATE_PHYSICS[payload.substrateId] ?? SUBSTRATE_PHYSICS['vinyl-gloss']!;
        const est = estimateSingleChannel(payload.channelName, payload.small, payload.medium, payload.large, sub);
        return { success: true, estimate: est };
      } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : String(error);
        return { success: false, error: msg };
      }
    },
  );

  ipcMain.handle('intel:get-ink-profiles', () => ({ profiles: { ...INK_CHEMISTRY } }));

  ipcMain.handle('intel:get-substrates', () => ({
    substrates: Object.entries(SUBSTRATE_PHYSICS).map(([id, physics]) => ({ id, ...physics })),
  }));

  log.info('Production Intel IPC handlers registered');
}
