// ─────────────────────────────────────────────────────────────────────────────
// ColorVision Bridge — connects Electron IPC to the native color gRPC engine.
// Exposes the actual service capabilities as typed, promise-based IPC handlers:
// delta-E validation, ICC profiling, gamut mapping, spot-color matching,
// G7 verification, color conversion, spectral inference, inline corrections.
// ─────────────────────────────────────────────────────────────────────────────
import { ColorVisionClient, DeltaEFormula, GamutIntent, SpotLibrary } from '@titan/networking';
import { SERVICE_PORTS, deltaE2000 } from '@titan/common';
import { createLogger } from '@titan/common';
import { getNativeBridge } from './pipeline.js';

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
  // Prefer the native titancolor engine when the loaded bridge exports it
  // (newer index.node builds); otherwise fall back to the gRPC service.
  try {
    const bridge = await getNativeBridge() as unknown as {
      inferSpectralFromRgb?: (
        pixels: Buffer,
        substrateReflectance?: number,
        inkDensityTarget?: number,
        illuminant?: string,
      ) => {
        delta_e_predicted: number;
        is_g7_compliant: boolean;
        spectral_reflectance: number[];
        reconstructed_lab: { l: number; a: number; b: number } | null;
        metamerism_index: number;
        confidence: number;
        error?: string;
      };
    } | null;
    const native = bridge?.inferSpectralFromRgb;
    if (typeof native === 'function') {
      const res = native.call(
        bridge,
        Buffer.from(rgbPixels),
        substrateReflectance,
        inkDensityTarget,
        illuminant,
      );
      if (res && !res.error && Array.isArray(res.spectral_reflectance)) {
        log.debug('Spectral inference served by native titancolor engine');
        return {
          spectralReflectance: res.spectral_reflectance,
          deltaE: res.delta_e_predicted,
          isG7Compliant: res.is_g7_compliant,
          metamerismIndex: res.metamerism_index,
          confidence: res.confidence,
          lab: res.reconstructed_lab ? toLabTriple(res.reconstructed_lab) : null,
        };
      }
    }
  } catch (err) {
    log.debug('Native spectral inference unavailable, using gRPC service', {
      error: err instanceof Error ? err.message : String(err),
    });
  }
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
// Delegates to the canonical `@titan/common` implementation so there is a
// single source of truth for color-difference math. The wrapper adapts the
// bridge's `LabTriple` (lowercase `l`) to the shared `Lab` (uppercase `L`).

function ciede2000(lab1: LabTriple, lab2: LabTriple): number {
  return deltaE2000({ L: lab1.l, a: lab1.a, b: lab1.b }, { L: lab2.l, a: lab2.a, b: lab2.b });
}