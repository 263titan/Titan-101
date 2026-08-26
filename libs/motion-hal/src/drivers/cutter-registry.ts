export type CutterCommandLanguage = 'HPGL' | 'HPGL2' | 'GPGL' | 'DMPL' | 'RML1' | 'GCODE' | 'FCM' | 'RAW';
import {
  CATALOG_FAMILY_DEFAULTS,
  TITAN_CUTTER_CATALOG,
  mergeUniqueModels,
  normalizeBrandKey,
  resolveCatalogTargetBrand,
} from './cutter-catalog.js';

export interface CutterDriverProfile {
  brand: string;
  models: string[];
  protocol: CutterCommandLanguage;
  defaultBaudRate: 9600 | 19200 | 38400 | 57600 | 115200;
  dataBits: 7 | 8;
  stopBits: 1 | 2;
  parity: 'none' | 'even' | 'odd';
  flowControl: 'hardware' | 'software' | 'none';
  originPosition: 'bottom-left' | 'top-right' | 'bottom-right' | 'center';
  supportsOpticalEye: boolean;
  /**
   * Motor step resolution in steps per inch of axis travel. Cutters are vector
   * devices — this is NOT raster print DPI (which belongs exclusively to
   * PrintSync RIP output). HPGL standard = 1016 steps/inch (40 steps/mm);
   * GPGL standard = 5080 steps/inch (200 steps/mm, 0.005 mm step size).
   */
  nativeStepsPerInch: number;
}

/** Standard driver presets for motor step resolution (steps/mm). */
export const STEP_RESOLUTION_PRESETS = {
  HPGL: 40, // 1016 steps/inch
  GPGL: 200, // 0.005 mm step size
} as const;

/** Convert a profile's native steps-per-inch into steps-per-mm. */
export function stepsPerMm(nativeStepsPerInch: number): number {
  return nativeStepsPerInch / 25.4;
}

export const CUTTER_DRIVER_REGISTRY: Record<string, CutterDriverProfile> = {
  'AM.CO.ZA': {
    brand: 'AM.CO.ZA',
    models: ['AM-Generic HPGL', 'AM-Generic DMPL', 'FlatCUT',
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
  },
  'Brother': {
    brand: 'Brother',
    models: ['ScanNCut'],
    protocol: 'FCM',
    defaultBaudRate: 115200,
    dataBits: 8,
    stopBits: 1,
    parity: 'none',
    flowControl: 'none',
    originPosition: 'bottom-left',
    supportsOpticalEye: false,
    nativeStepsPerInch: 1016,
  },
  'Copam / Cotek': {
    brand: 'Copam / Cotek',
    models: ['CP series', 'CTK-C'],
    protocol: 'HPGL',
    defaultBaudRate: 9600,
    dataBits: 8,
    stopBits: 1,
    parity: 'none',
    flowControl: 'hardware',
    originPosition: 'bottom-right',
    supportsOpticalEye: false,
    nativeStepsPerInch: 1016,
  },
  'Creation PCut': {
    brand: 'Creation PCut',
    models: ['CR', 'CT', 'CTN', 'CTO', 'CS', 'CB', 'MK'],
    protocol: 'DMPL',
    defaultBaudRate: 9600,
    dataBits: 8,
    stopBits: 1,
    parity: 'none',
    flowControl: 'software',
    originPosition: 'bottom-right',
    supportsOpticalEye: false,
    nativeStepsPerInch: 1000,
  },
  'Foison': {
    brand: 'Foison',
    models: ['C12/24/48', 'S24/48', 'C12/24/48 Pro', 'PR', 'PR2'],
    protocol: 'HPGL',
    defaultBaudRate: 19200,
    dataBits: 8,
    stopBits: 1,
    parity: 'none',
    flowControl: 'hardware',
    originPosition: 'bottom-left',
    supportsOpticalEye: false,
    nativeStepsPerInch: 1016,
  },
  'GCC': {
    brand: 'GCC',
    models: ['Expert 24', 'Expert 24 LX', 'Expert 52', 'Expert 52 LX',
      'Expert II 24', 'Expert II 24 LX', 'Expert II 52', 'Expert II 52 LX', 'Expert PRO',
      'Bobcat', 'AR-24',
      'Jaguar II', 'Jaguar III', 'Jaguar IV', 'Jaguar V', 'Jaguar V LX', 'Jaguar VI',
      'Puma II', 'Puma III DX', 'Puma IV', 'Puma IV LX', 'Puma V', 'Puma VI',
      'RX', 'RX II', 'RX II-CR', 'Bengal', 'Sable', 'i-Craft'],
    protocol: 'HPGL2',
    defaultBaudRate: 9600,
    dataBits: 8,
    stopBits: 1,
    parity: 'none',
    flowControl: 'hardware',
    originPosition: 'bottom-left',
    supportsOpticalEye: true,
    nativeStepsPerInch: 1016,
  },
  'Refine / Redsail': {
    brand: 'Refine / Redsail',
    models: ['ECO', 'EH', 'EU', 'MH', 'Pro', 'RS'],
    protocol: 'HPGL',
    defaultBaudRate: 9600,
    dataBits: 8,
    stopBits: 1,
    parity: 'none',
    flowControl: 'software',
    originPosition: 'bottom-right',
    supportsOpticalEye: false,
    nativeStepsPerInch: 1016,
  },
  'Roland': {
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
  },
  'Secabo / Saga': {
    brand: 'Secabo / Saga',
    models: ['CIII', 'CIV', 'CV', 'S', 'SII', 'TI', 'TII', 'Saga', 'Saga ARMS'],
    protocol: 'HPGL2',
    defaultBaudRate: 38400,
    dataBits: 8,
    stopBits: 1,
    parity: 'none',
    flowControl: 'hardware',
    originPosition: 'bottom-left',
    supportsOpticalEye: true,
    nativeStepsPerInch: 1016,
  },
  'Silhouette': {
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
    nativeStepsPerInch: 5080, // GPGL standard: 200 steps/mm (0.005 mm step size)
  },
  'StarCraft': {
    brand: 'StarCraft',
    models: ['SOLO'],
    protocol: 'HPGL',
    defaultBaudRate: 38400,
    dataBits: 8,
    stopBits: 1,
    parity: 'none',
    flowControl: 'hardware',
    originPosition: 'bottom-right',
    supportsOpticalEye: false,
    nativeStepsPerInch: 1016,
  },
  'Summa': {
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
  },
  'Teneth / UKCutter': {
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
  },
  'USCutter': {
    brand: 'USCutter',
    models: ['Laser Point I', 'Laser Point II', 'Laser Point III', 'MH-100', 'MH-200', 'MH-300',
      'TITAN', 'TITAN 2', 'TITAN 3', 'TITAN 3 SE', 'SC', 'SC2', 'PrismCut', 'TC', 'Copam', 'PCut', 'ZenCut'],
    protocol: 'HPGL',
    defaultBaudRate: 9600,
    dataBits: 8,
    stopBits: 1,
    parity: 'none',
    flowControl: 'hardware',
    originPosition: 'bottom-right',
    supportsOpticalEye: true,
    nativeStepsPerInch: 1016,
  },
  'Vevor': {
    brand: 'Vevor',
    models: ['375', '720', '870', '1350', 'KI', 'TT', 'HS', 'HP', 'SK', 'Smart'],
    protocol: 'HPGL',
    defaultBaudRate: 9600,
    dataBits: 8,
    stopBits: 1,
    parity: 'none',
    flowControl: 'hardware',
    originPosition: 'bottom-right',
    supportsOpticalEye: true,
    nativeStepsPerInch: 1016,
  },
  'Vinyl Express': {
    brand: 'Vinyl Express',
    models: ['Enduracut 2', 'Enduracut Plus', 'Enduracut 3', 'Q Series', 'QE', 'GRC', 'R Series', 'Lynx'],
    protocol: 'HPGL2',
    defaultBaudRate: 9600,
    dataBits: 8,
    stopBits: 1,
    parity: 'none',
    flowControl: 'hardware',
    originPosition: 'bottom-left',
    supportsOpticalEye: true,
    nativeStepsPerInch: 1016,
  },
};

export function getBrandNames(): string[] {
  return Object.keys(CUTTER_DRIVER_REGISTRY);
}

// ---------------------------------------------------------------------------
// Titan catalog integration
// Curated entries above keep their tuned comm settings; every remaining brand
// from the verified TITAN_CUTTER_CATALOG joins the registry so the PlotSync
// hardware picker lists the full supported fleet. Catalog models missing from
// curated brands are merged into them (aliases like Copam -> 'Copam / Cotek').
// ---------------------------------------------------------------------------

const CURATED_BASE_KEYS = new Map(
  Object.keys(CUTTER_DRIVER_REGISTRY).map((key) => [normalizeBrandKey(key), key]),
);

for (const entry of TITAN_CUTTER_CATALOG) {
  const normalized = normalizeBrandKey(entry.brand);
  const curatedKey =
    CURATED_BASE_KEYS.get(normalized) ??
    CURATED_BASE_KEYS.get(normalizeBrandKey(resolveCatalogTargetBrand(entry.brand)));
  const defaults = CATALOG_FAMILY_DEFAULTS[entry.family ?? 'sign'];
  const curated = curatedKey ? CUTTER_DRIVER_REGISTRY[curatedKey] : undefined;
  if (curated) {
    curated.models = mergeUniqueModels(curated.models, entry.models);
    continue;
  }
  if (entry.models.length === 0) continue;
  CUTTER_DRIVER_REGISTRY[entry.brand] = {
    brand: entry.brand,
    models: [...entry.models],
    protocol: entry.protocols[0] ?? 'HPGL',
    defaultBaudRate: defaults.defaultBaudRate,
    dataBits: 8,
    stopBits: 1,
    parity: 'none',
    flowControl: defaults.flowControl,
    originPosition: defaults.originPosition,
    supportsOpticalEye: entry.supportsArms ?? false,
    nativeStepsPerInch: defaults.nativeStepsPerInch,
  };
}

export function findProfileByModel(model: string): CutterDriverProfile | undefined {
  const needle = model.trim().toLowerCase();
  return Object.values(CUTTER_DRIVER_REGISTRY).find((profile) =>
    profile.models.some((entry) => entry.toLowerCase() === needle),
  );
}

/** Map a native driver protocol onto the spooler's dedicated emitters. Every
 *  language now has a genuine emitter — no lossy HP-GL fallback remains.
 *  FCM (Brother ScanNCut) has no serial transport at all and must be
 *  rejected by the dispatcher with export guidance. */
export function toDispatchProtocol(
  protocol: CutterCommandLanguage,
): 'hpgl2' | 'rml1' | 'dmpl' | 'gpgl' | 'gcode' | 'fcm' {
  switch (protocol) {
    case 'RML1':
      return 'rml1';
    case 'DMPL':
      return 'dmpl';
    case 'GPGL':
      return 'gpgl';
    case 'GCODE':
      return 'gcode';
    case 'FCM':
      return 'fcm';
    case 'HPGL':
    case 'HPGL2':
    case 'RAW':
    default:
      return 'hpgl2';
  }
}
