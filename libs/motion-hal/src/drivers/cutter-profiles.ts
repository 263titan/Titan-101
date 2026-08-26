// Enhanced cutter profiles with ARMS and capabilities for gRPC integration
import type { CutterDriverProfile } from './cutter-registry.js';
import {
  TITAN_CUTTER_CATALOG,
  buildCatalogExtendedProfiles,
  mergeUniqueModels,
  normalizeBrandKey,
} from './cutter-catalog.js';

export interface CutterArmsConfig {
  markType: 'cross' | 'circle' | 'qr' | 'diamond';
  markSizeMm: number;
  markThicknessMm: number;
  offsetAroundDesignMm: number;
  useSegmentMarks: boolean;
  maxYStepMm: number;
  minMarksRequired: number;
  maxMarksAllowed: number;
}

export interface CutterCapabilities {
  protocols: string[];
  cutModes: string[];
  supportsArms: boolean;
  supportsOvercut: boolean;
  supportsWeedingLines: boolean;
  maxSpeedMms: number;
  maxPressureGrams: number;
  maxToolPositions: number;
}

export interface ExtendedCutterProfile extends CutterDriverProfile {
  profileId: string;
  defaultBladeOffsetMm: number;
  defaultOvercutMm: number;
  armsConfig: CutterArmsConfig;
  capabilities: CutterCapabilities;
  supportedMedia: string[];
  maxBedWidthMm: number;
  maxBedLengthMm: number;
  /** USB VID/PID pairs this profile auto-detects as (bus-enumerated devices).
   *  Rebrand firmware (e.g. V-Smart boards flashed with Teneth Princess drivers)
   *  cannot be distinguished at runtime, so pin the exact model via defaultModel. */
  usbIds?: Array<{ vendorId: number; productId: number; defaultModel?: string }>;
  /** Titan transport support (conn_serial / conn_usb / conn_printer / conn_tcp / ...). */
  connections?: string[];
  /** Per-model cutting widths in mm where the model name encodes them. */
  modelBedWidths?: Record<string, number>;
}

export const EXTENDED_CUTTER_PROFILES: Record<string, ExtendedCutterProfile> = {
  'AM.CO.ZA': {
    profileId: 'am-co-za-vsmart',
    brand: 'AM.CO.ZA',
    models: ['AM-Generic HPGL', 'AM-Generic DMPL', 'FlatCUT', 'V4-S1350 Studio',
      'V-Series V-360', 'V-Series V-800', 'V-Series V-850', 'V-Series V-1120', 'V-Series V-1130',
      'V-Series V-1330', 'V-Series V-1360', 'V-Series V-1660', 'V-Series V-1700',
      'V-Smart V3-440', 'V-Smart V3-740', 'V-Smart V3-1080', 'V-Smart V3-1310', 'V-Smart V3-1660',
      'V-Smart+ V3-1360', 'V-Smart+ V3-1660',
      'V-Auto V6-900', 'V-Auto V6-1500', 'V-Auto V6-1800'],
    protocol: 'HPGL',
    defaultBaudRate: 38400,
    dataBits: 8,
    stopBits: 1,
    parity: 'none',
    flowControl: 'hardware',
    originPosition: 'bottom-right',
    supportsOpticalEye: true,
    nativeStepsPerInch: 1016,
    // Bench-verified USB identities on this fleet:
    //  • VID_0483/PID_5448 — "TENETH Princess" (usbprint, serial USB1300) → V-Smart V3-1660
    //  • VID_0483/PID_5750 — "XILI STM32 USB DEVICE" (Vinyl4.com V4 board) → V4-S1350 Studio
    // Deliberately NOT mapping generic CH340 (1A86/7523) or FTDI (0403/6001)
    // bridges to this brand: those chips sit under USCutter/Secabo/Vevor units
    // too, so a generic mapping would misdetect every other vendor's cutter.
    usbIds: [
      { vendorId: 0x0483, productId: 0x5448, defaultModel: 'V-Smart V3-1660' },
      { vendorId: 0x0483, productId: 0x5750, defaultModel: 'V4-S1350 Studio' },
    ],
    defaultBladeOffsetMm: 0.25,
    defaultOvercutMm: 1.0,
    maxBedWidthMm: 1660,
    maxBedLengthMm: 5000,
    // Per-model cutting widths encoded in the model names (V-360 → 360mm,
    // V-Smart V3-440 → 440mm, …). Falls back to maxBedWidthMm for generics.
    modelBedWidths: {
      'V-Series V-360': 360, 'V-Series V-800': 800, 'V-Series V-850': 850,
      'V-Series V-1120': 1120, 'V-Series V-1130': 1130, 'V-Series V-1330': 1330,
      'V-Series V-1360': 1360, 'V-Series V-1660': 1660, 'V-Series V-1700': 1700,
      'V-Smart V3-440': 440, 'V-Smart V3-740': 740, 'V-Smart V3-1080': 1080,
      'V-Smart V3-1310': 1310, 'V-Smart V3-1660': 1660,
      'V4-S1350 Studio': 1350,
      'V-Smart+ V3-1360': 1360, 'V-Smart+ V3-1660': 1660,
      'V-Auto V6-900': 900, 'V-Auto V6-1500': 1500, 'V-Auto V6-1800': 1800,
      'AM-Generic HPGL': 1350, 'AM-Generic DMPL': 1350, 'FlatCUT': 350,
    },
    armsConfig: {
      markType: 'cross',
      markSizeMm: 10,
      markThicknessMm: 0.5,
      offsetAroundDesignMm: 15,
      useSegmentMarks: true,
      maxYStepMm: 300,
      minMarksRequired: 2,
      maxMarksAllowed: 4,
    },
    capabilities: {
      protocols: ['HPGL', 'HPGL2'],
      cutModes: ['standard', 'tangent'],
      supportsArms: true,
      supportsOvercut: true,
      supportsWeedingLines: true,
      maxSpeedMms: 600,
      maxPressureGrams: 350,
      maxToolPositions: 2,
    },
    supportedMedia: ['vinyl', 'heat-transfer', 'masking', 'sandblast'],
  },
  'Graphtec': {
    profileId: 'graphtec-ce7000',
    brand: 'Graphtec',
    models: ['CraftROBO', 'CE100', 'CE200', 'CE3000', 'CE5000', 'CE6000', 'CE7000', 'CE-Lite', 'FC series'],
    protocol: 'GPGL',
    defaultBaudRate: 9600,
    dataBits: 8,
    stopBits: 1,
    parity: 'none',
    flowControl: 'hardware',
    originPosition: 'bottom-left',
    supportsOpticalEye: true,
    nativeStepsPerInch: 5080, // 200 steps/mm motor res; GP-GL command stream is still a 0.1mm grid (see GPGL_UNITS_PER_MM)
    defaultBladeOffsetMm: 0.20,
    defaultOvercutMm: 0.8,
    maxBedWidthMm: 1300,
    maxBedLengthMm: 5000,
    armsConfig: {
      markType: 'circle',
      markSizeMm: 8,
      markThicknessMm: 0.4,
      offsetAroundDesignMm: 12,
      useSegmentMarks: false,
      maxYStepMm: 250,
      minMarksRequired: 2,
      maxMarksAllowed: 4,
    },
    capabilities: {
      protocols: ['GPGL', 'HPGL'],
      cutModes: ['standard', 'tangent', 'crease', 'perforate'],
      supportsArms: true,
      supportsOvercut: true,
      supportsWeedingLines: true,
      maxSpeedMms: 800,
      maxPressureGrams: 400,
      maxToolPositions: 3,
    },
    supportedMedia: ['vinyl', 'film', 'paper', 'cardstock', 'rubber'],
  },
  'Roland': {
    profileId: 'roland-gs24',
    brand: 'Roland',
    models: ['CAMM-1 CX', 'CAMM-1 CM', 'GR', 'GR2', 'GS', 'GX', 'GX-24', 'STIKA SV', 'PNC'],
    protocol: 'RML1',
    defaultBaudRate: 9600,
    dataBits: 8,
    stopBits: 1,
    parity: 'none',
    flowControl: 'hardware',
    originPosition: 'bottom-left',
    supportsOpticalEye: true,
    nativeStepsPerInch: 1016,
    defaultBladeOffsetMm: 0.25,
    defaultOvercutMm: 1.0,
    maxBedWidthMm: 640,
    maxBedLengthMm: 5000,
    armsConfig: {
      markType: 'cross',
      markSizeMm: 12,
      markThicknessMm: 0.5,
      offsetAroundDesignMm: 18,
      useSegmentMarks: true,
      maxYStepMm: 350,
      minMarksRequired: 2,
      maxMarksAllowed: 4,
    },
    capabilities: {
      protocols: ['RML1', 'HPGL'],
      cutModes: ['standard', 'tangent', 'crease'],
      supportsArms: true,
      supportsOvercut: true,
      supportsWeedingLines: true,
      maxSpeedMms: 500,
      maxPressureGrams: 450,
      maxToolPositions: 2,
    },
    supportedMedia: ['vinyl', 'heat-transfer', 'masking', 'sandblast', 'textile'],
  },
  'Summa': {
    profileId: 'summa-s2',
    brand: 'Summa',
    models: ['S Class D60'],
    protocol: 'HPGL',
    defaultBaudRate: 9600,
    dataBits: 8,
    stopBits: 1,
    parity: 'none',
    flowControl: 'hardware',
    originPosition: 'bottom-left',
    supportsOpticalEye: true,
    nativeStepsPerInch: 1016,
    defaultBladeOffsetMm: 0.22,
    defaultOvercutMm: 0.9,
    maxBedWidthMm: 1600,
    maxBedLengthMm: 5000,
    armsConfig: {
      markType: 'diamond',
      markSizeMm: 10,
      markThicknessMm: 0.6,
      offsetAroundDesignMm: 15,
      useSegmentMarks: true,
      maxYStepMm: 400,
      minMarksRequired: 2,
      maxMarksAllowed: 4,
    },
    capabilities: {
      protocols: ['HPGL', 'HPGL2'],
      cutModes: ['standard', 'tangent', 'crease', 'perforate'],
      supportsArms: true,
      supportsOvercut: true,
      supportsWeedingLines: true,
      maxSpeedMms: 1400,
      maxPressureGrams: 450,
      maxToolPositions: 2,
    },
    supportedMedia: ['vinyl', 'film', 'paper', 'cardstock', 'magnetic', 'rubber'],
  },
  'Silhouette': {
    profileId: 'silhouette-cameo',
    brand: 'Silhouette',
    models: ['SD', 'CAMEO 1', 'CAMEO 2', 'CAMEO 3', 'CAMEO 4', 'CAMEO 4 Plus', 'CAMEO 4 Pro', 'CAMEO 5',
      'Curio', 'Portrait', 'Portrait 2', 'Portrait 3', 'Portrait 4'],
    protocol: 'GPGL',
    defaultBaudRate: 115200,
    dataBits: 8,
    stopBits: 1,
    parity: 'none',
    flowControl: 'none',
    originPosition: 'top-right',
    supportsOpticalEye: true,
    nativeStepsPerInch: 5080, // 200 steps/mm motor res; GP-GL command stream is still a 0.1mm grid (see GPGL_UNITS_PER_MM)
    defaultBladeOffsetMm: 0.15,
    defaultOvercutMm: 0.5,
    maxBedWidthMm: 330,
    maxBedLengthMm: 1000,
    armsConfig: {
      markType: 'qr',
      markSizeMm: 8,
      markThicknessMm: 0.3,
      offsetAroundDesignMm: 10,
      useSegmentMarks: false,
      maxYStepMm: 200,
      minMarksRequired: 2,
      maxMarksAllowed: 4,
    },
    capabilities: {
      protocols: ['GPGL'],
      cutModes: ['standard'],
      supportsArms: true,
      supportsOvercut: false,
      supportsWeedingLines: false,
      maxSpeedMms: 300,
      maxPressureGrams: 200,
      maxToolPositions: 1,
    },
    supportedMedia: ['vinyl', 'paper', 'fabric', 'cardstock'],
  },
  'Teneth / UKCutter': {
    profileId: 'teneth-princess',
    brand: 'Teneth / UKCutter',
    models: ['TENETH-A', 'TENETH-A2', 'TENETH-L', 'TENETH-BCut', 'TENETH BCut Sheet Cutter', 'UKCutter SMURF'],
    protocol: 'HPGL',
    defaultBaudRate: 38400,
    dataBits: 8,
    stopBits: 1,
    parity: 'none',
    flowControl: 'hardware',
    originPosition: 'bottom-right',
    supportsOpticalEye: true,
    nativeStepsPerInch: 1016,
    // NOTE: Princess-branded units are frequently V-Smart machines flashed with
    // Teneth drivers; those rebrands auto-detect under the AM.CO.ZA profile.
    defaultBladeOffsetMm: 0.25,
    defaultOvercutMm: 1.0,
    maxBedWidthMm: 1300,
    maxBedLengthMm: 5000,
    armsConfig: {
      markType: 'cross',
      markSizeMm: 10,
      markThicknessMm: 0.5,
      offsetAroundDesignMm: 15,
      useSegmentMarks: true,
      maxYStepMm: 300,
      minMarksRequired: 2,
      maxMarksAllowed: 4,
    },
    capabilities: {
      protocols: ['HPGL', 'HPGL2'],
      cutModes: ['standard'],
      supportsArms: true,
      supportsOvercut: true,
      supportsWeedingLines: true,
      maxSpeedMms: 600,
      maxPressureGrams: 500,
      maxToolPositions: 1,
    },
    supportedMedia: ['vinyl', 'heat-transfer', 'masking', 'cardstock'],
  },
};

export function getExtendedProfileByModel(model: string): ExtendedCutterProfile | undefined {
  const needle = model.trim().toLowerCase();
  return Object.values(EXTENDED_CUTTER_PROFILES).find((profile) =>
    profile.models.some((entry) => entry.toLowerCase().includes(needle)),
  );
}

// ---------------------------------------------------------------------------
// Titan catalog integration
// The curated profiles above stay authoritative (USB auto-detect pins, tuned
// ARMS defaults). Every remaining brand/model from the verified
// TITAN_CUTTER_CATALOG is expanded below, and catalog models missing from
// curated entries are merged in so both views of a brand stay complete.
// ---------------------------------------------------------------------------

const CURATED_EXTENDED_KEYS = new Map(
  Object.keys(EXTENDED_CUTTER_PROFILES).map((key) => [normalizeBrandKey(key), key]),
);
const CATALOG_EXPANDED = buildCatalogExtendedProfiles();

for (const entry of TITAN_CUTTER_CATALOG) {
  const curatedKey = CURATED_EXTENDED_KEYS.get(normalizeBrandKey(entry.brand));
  const curated = curatedKey ? EXTENDED_CUTTER_PROFILES[curatedKey] : undefined;
  if (curated) {
    curated.models = mergeUniqueModels(curated.models, entry.models);
    if (!curated.connections && entry.connections?.length) {
      curated.connections = [...entry.connections];
    }
    continue;
  }
  const expanded = CATALOG_EXPANDED[entry.brand];
  if (expanded && entry.models.length > 0) {
    EXTENDED_CUTTER_PROFILES[entry.brand] = expanded;
  }
}

export function getExtendedProfileById(profileId: string): ExtendedCutterProfile | undefined {
  return Object.values(EXTENDED_CUTTER_PROFILES).find(
    (profile) => profile.profileId === profileId,
  );
}

export function findExtendedProfileByUsbId(
  vendorId: number,
  productId: number,
): { profile: ExtendedCutterProfile; defaultModel?: string } | undefined {
  for (const profile of Object.values(EXTENDED_CUTTER_PROFILES)) {
    const match = profile.usbIds?.find(
      (id) =>
        (id.vendorId & 0xffff) === (vendorId & 0xffff) &&
        (id.productId & 0xffff) === (productId & 0xffff),
    );
    if (match) return { profile, defaultModel: match.defaultModel };
  }
  return undefined;
}

/**
 * Pick the concrete model inside a profile using USB enumeration hints.
 * A pinned defaultModel wins (rebrand firmware hides the real variant);
 * otherwise the shared numeric token ("1660" → "V-Smart V3-1660") or product
 * name decides, falling back to the first listed model.
 */
export function matchExtendedModel(
  profile: ExtendedCutterProfile,
  hints: { productName?: string; serialNumber?: string },
  defaultModel?: string,
): string {
  if (defaultModel && profile.models.includes(defaultModel)) return defaultModel;
  const hay = `${hints.productName ?? ''} ${hints.serialNumber ?? ''}`.toLowerCase();
  const digits = hay.match(/\d{3,4}/g);
  if (digits) {
    const byDigits = profile.models.find((model) =>
      digits.some((d) => model.toLowerCase().includes(d)),
    );
    if (byDigits) return byDigits;
  }
  const byName = profile.models.find(
    (model) => hints.productName && model.toLowerCase().includes(hints.productName.toLowerCase()),
  );
  return byName ?? profile.models[0] ?? profile.profileId;
}

export function getAllExtendedProfiles(): ExtendedCutterProfile[] {
  return Object.values(EXTENDED_CUTTER_PROFILES);
}