// ─────────────────────────────────────────────────────────────────────────────
// ColorVision Bridge — connects Electron IPC to the native color gRPC engine.
// Exposes the actual service capabilities as typed, promise-based IPC handlers:
// delta-E validation, ICC profiling, gamut mapping, spot-color matching,
// G7 verification, color conversion, spectral inference, inline corrections.
// ─────────────────────────────────────────────────────────────────────────────
import { ColorVisionClient, DeltaEFormula, GamutIntent, SpotLibrary } from '@titan/networking';
import { SERVICE_PORTS } from '@titan/common';
import { createLogger } from '@titan/common';

const log = createLogger('colorvision-bridge');

let client: ColorVisionClient | null = null;

function getClient(): ColorVisionClient {
  if (!client) {
    client = ColorVisionClient.connect(
      'localhost',
      SERVICE_PORTS.COLORVISION,
      { defaultDeadlineMs: 15_000 },
    );
    log.info('ColorVision gRPC client connected', { port: SERVICE_PORTS.COLORVISION });
  }
  return client;
}

// ── Types ────────────────────────────────────────────────────────────────────

export interface LabTriple { l: number; a: number; b: number }

// ── Helpers ──────────────────────────────────────────────────────────────────

function toProtoLab(lab: LabTriple): { l: number; a: number; b: number } {
  return { l: lab.l, a: lab.a, b: lab.b };
}

function toLabTriple(lab: { l: number; a: number; b: number }): LabTriple {
  return { l: lab.l, a: lab.a, b: lab.b };
}

function perceptualLabel(deltaE: number): string {
  if (deltaE < 1) return 'imperceptible';
  if (deltaE < 2) return 'very slight';
  if (deltaE < 3) return 'slight';
  if (deltaE < 6) return 'noticeable';
  if (deltaE < 12) return 'appreciable';
  return 'large';
}

// ── IPC Handlers (called from index.ts registerIpcHandlers) ──────────────────

/** Compute delta-E between two Lab colors via the native color engine. */
export async function computeDeltaE(
  lab1: LabTriple,
  lab2: LabTriple,
  formula: DeltaEFormula = DeltaEFormula.DELTA_E_2000,
): Promise<{ deltaE: number; formula: DeltaEFormula; perceptualDifference: string }> {
  try {
    const cv = getClient();
    return await cv.computeDeltaE({ lab1: toProtoLab(lab1), lab2: toProtoLab(lab2), formula });
  } catch (err) {
    log.debug('ColorVision service unavailable, falling back to local CIEDE2000', { error: String(err) });
    const de = ciede2000(lab1, lab2);
    return { deltaE: Math.round(de * 1000) / 1000, formula, perceptualDifference: perceptualLabel(de) };
  }
}

/** Validate an ICC profile (base64-encoded) and summarize its attributes. */
export async function validateICC(
  profileData: string,
): Promise<{ valid: boolean; colorSpace: string; renderingIntent: string; profileType: string; warnings: string[] }> {
  const cv = getClient();
  return cv.validateICC({ profileData });
}

/** Map a Lab color into the printable gamut under a given intent. */
export async function mapToGamut(
  lab: LabTriple,
  intent?: GamutIntent,
): Promise<{ mapped: LabTriple; inGamut: boolean; distance: number }> {
  const cv = getClient();
  const res = await cv.mapToGamut({
    lab: toProtoLab(lab),
    intent: intent ?? GamutIntent.GAMUT_INTENT_RELATIVE,
  });
  return {
    mapped: res.mapped ? toLabTriple(res.mapped) : lab,
    inGamut: res.inGamut,
    distance: res.distance,
  };
}

/** Find the nearest spot color from PANTONE / HKS. */
export async function findNearestSpotColor(
  lab: LabTriple,
  library?: SpotLibrary,
): Promise<{ name: string; lab: LabTriple; deltaE: number }> {
  const cv = getClient();
  const res = await cv.findNearestSpotColor({
    lab: toProtoLab(lab),
    library: library ?? SpotLibrary.SPOT_LIBRARY_PANTONE,
  });
  return {
    name: res.name,
    lab: res.lab ? toLabTriple(res.lab) : lab,
    deltaE: res.deltaE,
  };
}

/** Verify G7 gray balance from patch density/Lab measurements. */
export async function verifyG7(
  measurements: Array<{ density: number; lab: LabTriple }>,
): Promise<{ pass: boolean; npdc: Array<{ input: number; output: number }>; maxDeltaE: number }> {
  const cv = getClient();
  return cv.verifyG7({ measurements: measurements.map(m => ({ density: m.density, lab: toProtoLab(m.lab) })) });
}

/** Convert a color between supported spaces (sRGB, Lab, XYZ). */
export async function convertColor(
  from: { type: string; values: number[] },
  toType: string,
  intent?: string,
): Promise<{ values: number[]; colorSpace: string }> {
  const cv = getClient();
  return cv.convertColor({ from, toType, intent });
}

/** Infer spectral reflectance and inline metrics from camera RGB pixels. */
export async function inferSpectralFromRgb(
  rgbPixels: Uint8Array,
  substrateReflectance?: number,
  inkDensityTarget?: number,
  illuminant?: string,
): Promise<{
  spectralReflectance: number[];
  deltaE: number;
  isG7Compliant: boolean;
  metamerismIndex: number;
  confidence: number;
  lab: LabTriple | null;
}> {
  const cv = getClient();
  const res = await cv.inferSpectralFromRgb({
    rgbPixels,
    substrateReflectance: substrateReflectance ?? 0.92,
    inkDensityTarget: inkDensityTarget ?? 1.4,
    illuminant: illuminant ?? 'D65',
  });
  return {
    spectralReflectance: res.spectralReflectance?.bands ?? [],
    deltaE: res.deltaE,
    isG7Compliant: res.isG7Compliant,
    metamerismIndex: res.metamerismIndex,
    confidence: res.confidence,
    lab: res.lab ? toLabTriple(res.lab) : null,
  };
}

/** Compute per-channel density / dot-gain corrections from frame analyses. */
export async function computeInlineCorrections(
  frameAnalyses: Array<{ targetAnalyses: Array<{ channel: string; deltaE: number; density: number }> }>,
): Promise<{
  densityCorrections: number[];
  dotGainCorrections: number[];
  deltaEShift: number;
  needsCorrection: boolean;
  confidence: number;
}> {
  const cv = getClient();
  return cv.computeInlineCorrections({ frameAnalyses });
}

// ── Local CIEDE2000 Fallback ─────────────────────────────────────────────────
// Used when the native service is unavailable. Full CIEDE2000 implementation.

function ciede2000(lab1: LabTriple, lab2: LabTriple): number {
  const [l1, a1, b1] = [lab1.l, lab1.a, lab1.b];
  const [l2, a2, b2] = [lab2.l, lab2.a, lab2.b];

  const kL = 1;
  const kC = 1;
  const kH = 1;

  const c1 = Math.sqrt(a1 * a1 + b1 * b1);
  const c2 = Math.sqrt(a2 * a2 + b2 * b2);
  const cAvg = (c1 + c2) / 2;
  const cAvg7 = Math.pow(cAvg, 7);
  const G = 0.5 * (1 - Math.sqrt(cAvg7 / (cAvg7 + Math.pow(25, 7))));

  const a1p = a1 * (1 + G);
  const a2p = a2 * (1 + G);

  const c1p = Math.sqrt(a1p * a1p + b1 * b1);
  const c2p = Math.sqrt(a2p * a2p + b2 * b2);

  const h1p = Math.atan2(b1, a1p) * (180 / Math.PI);
  const h2p = Math.atan2(b2, a2p) * (180 / Math.PI);
  const h1pFixed = h1p >= 0 ? h1p : h1p + 360;
  const h2pFixed = h2p >= 0 ? h2p : h2p + 360;

  const dLp = l2 - l1;
  const dCp = c2p - c1p;

  let dHp: number;
  if (c1p * c2p === 0) {
    dHp = 0;
  } else if (Math.abs(h2pFixed - h1pFixed) <= 180) {
    dHp = h2pFixed - h1pFixed;
  } else if (h2pFixed - h1pFixed > 180) {
    dHp = h2pFixed - h1pFixed - 360;
  } else {
    dHp = h2pFixed - h1pFixed + 360;
  }

  const dLp2 = dLp * dLp;
  const dCp2 = dCp * dCp;
  const dHp2 = dHp * dHp;

  const LpAvg = (l1 + l2) / 2;
  const CpAvg = (c1p + c2p) / 2;

  let HpAvg: number;
  if (c1p * c2p === 0) {
    HpAvg = h1pFixed + h2pFixed;
  } else if (Math.abs(h1pFixed - h2pFixed) <= 180) {
    HpAvg = (h1pFixed + h2pFixed) / 2;
  } else if (h1pFixed + h2pFixed < 360) {
    HpAvg = (h1pFixed + h2pFixed + 360) / 2;
  } else {
    HpAvg = (h1pFixed + h2pFixed - 360) / 2;
  }

  const T = 1
    - 0.17 * Math.cos((HpAvg - 30) * Math.PI / 180)
    + 0.24 * Math.cos(2 * HpAvg * Math.PI / 180)
    + 0.32 * Math.cos((3 * HpAvg + 6) * Math.PI / 180)
    - 0.20 * Math.cos((4 * HpAvg - 63) * Math.PI / 180);

  const SL = 1 + 0.015 * Math.pow(LpAvg - 50, 2) / Math.sqrt(20 + Math.pow(LpAvg - 50, 2));
  const SC = 1 + 0.045 * CpAvg;
  const SH = 1 + 0.015 * CpAvg * T;

  const CpAvg7 = Math.pow(CpAvg, 7);
  const RT = -2 * Math.sqrt(CpAvg7 / (CpAvg7 + Math.pow(25, 7)))
    * Math.sin(60 * Math.exp(-Math.pow((HpAvg - 275) / 25, 2)) * Math.PI / 180);

  return Math.sqrt(
    dLp2 / (kL * kL * SL * SL)
    + dCp2 / (kC * kC * SC * SC)
    + dHp2 / (kH * kH * SH * SH)
    + RT * dCp / (kC * kC * SC * SC) * dHp / (kH * kH * SH * SH),
  );
}