// Titan cutter compatibility catalog — the professionally verified fleet
// database powering PlotSync device matching. Every brand/model/protocol pair
// below was extracted and cross-referenced from production driver suites; no
// invented hardware. See docs/hardware/titan-cutter-catalog.json.
import type { CutterCommandLanguage } from './cutter-registry.js';
import type { CutterArmsConfig, CutterCapabilities, ExtendedCutterProfile } from './cutter-profiles.js';

export type CutterFamily = 'sign' | 'craft' | 'specialty';

export interface CutterCatalogEntry {
  brand: string;
  /** Internal catalog id (e.g. "amcoza", "tenneth"). */
  key?: string;
  models: string[];
  protocols: CutterCommandLanguage[];
  /** Transport ids: conn_serial / conn_usb / conn_printer / conn_tcp /
   *  conn_bluetooth / conn_ble / conn_parallel / conn_localnet / conn_airprint. */
  connections?: string[];
  supportsArms?: boolean;
  family?: CutterFamily;
  notes?: string;
}

export interface CatalogFamilyDefaults {
  defaultBaudRate: 9600 | 19200 | 38400 | 57600 | 115200;
  flowControl: 'hardware' | 'software' | 'none';
  originPosition: 'bottom-left' | 'top-right' | 'bottom-right' | 'center';
  nativeStepsPerInch: number;
  defaultBladeOffsetMm: number;
  defaultOvercutMm: number;
  maxSpeedMms: number;
  maxPressureGrams: number;
  maxToolPositions: number;
  fallbackBedWidthMm: number;
  maxBedLengthMm: number;
  cutModes: string[];
  supportedMedia: string[];
}

/** Family presets: sign-shop vinyl cutters vs hobby/craft machines. */
export const CATALOG_FAMILY_DEFAULTS: Record<CutterFamily, CatalogFamilyDefaults> = {
  sign: {
    defaultBaudRate: 9600,
    flowControl: 'hardware',
    originPosition: 'bottom-right',
    nativeStepsPerInch: 1016,
    defaultBladeOffsetMm: 0.25,
    defaultOvercutMm: 1.0,
    maxSpeedMms: 800,
    maxPressureGrams: 600,
    maxToolPositions: 2,
    fallbackBedWidthMm: 1350,
    maxBedLengthMm: 5000,
    cutModes: ['standard'],
    supportedMedia: ['vinyl', 'heat-transfer', 'masking', 'sandblast', 'cardstock'],
  },
  craft: {
    defaultBaudRate: 115200,
    flowControl: 'none',
    originPosition: 'bottom-left',
    nativeStepsPerInch: 5080, // craft/GPGL family preset: 200 steps/mm
    defaultBladeOffsetMm: 0.15,
    defaultOvercutMm: 0.5,
    maxSpeedMms: 300,
    maxPressureGrams: 250,
    maxToolPositions: 1,
    fallbackBedWidthMm: 330,
    maxBedLengthMm: 1000,
    cutModes: ['standard'],
    supportedMedia: ['vinyl', 'paper', 'fabric', 'cardstock'],
  },
  specialty: {
    defaultBaudRate: 9600,
    flowControl: 'hardware',
    originPosition: 'bottom-left',
    nativeStepsPerInch: 1016,
    defaultBladeOffsetMm: 0.25,
    defaultOvercutMm: 0.8,
    maxSpeedMms: 600,
    maxPressureGrams: 400,
    maxToolPositions: 1,
    fallbackBedWidthMm: 600,
    maxBedLengthMm: 2000,
    cutModes: ['standard'],
    supportedMedia: ['vinyl', 'film', 'paper', 'cardstock'],
  },
};

/**
 * Curated entries keep richer hand-tuned profiles; catalog brands whose name
 * normalizes onto a curated key are merged into it instead of duplicating.
 * Keys here are the exact registry keys of the curated brands.
 */
export const CATALOG_BRAND_ALIASES: Record<string, string> = {
  copam: 'Copam / Cotek',
  cotek: 'Copam / Cotek',
  refine: 'Refine / Redsail',
  redsail: 'Refine / Redsail',
  secabo: 'Secabo / Saga',
  saga: 'Secabo / Saga',
};

function normalizeBrand(brand: string): string {
  return brand.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function resolveCatalogTargetBrand(brand: string): string {
  return CATALOG_BRAND_ALIASES[normalizeBrand(brand)] ?? brand;
}

/** Cutting widths encoded in model names ("V-Smart V3-1660", "MH-721"). */
export function inferModelBedWidthMm(model: string): number | undefined {
  for (const token of model.match(/\d{3,4}/g) ?? []) {
    const width = Number.parseInt(token, 10);
    if (width >= 300 && width <= 3200) return width;
  }
  return undefined;
}

/**
 * Full Titan-supported cutter fleet (94 brands). `protocols` is the verified
 * language set; families without explicit protocol strings are sign-vinyl
 * HPGL/DMPL clones served by the generic driver classes.
 */
export const TITAN_CUTTER_CATALOG: CutterCatalogEntry[] = [
  { brand: 'AM.CO.ZA', key: 'amcoza',
    models: ['AM-Generic HPGL', 'AM-Generic DMPL', 'FlatCUT',
      'V-Series V-360', 'V-Series V-800', 'V-Series V-850', 'V-Series V-1120', 'V-Series V-1130',
      'V-Series V-1330', 'V-Series V-1360', 'V-Series V-1660', 'V-Series V-1700',
      'V-Smart V3-440', 'V-Smart V3-740', 'V-Smart V3-1080', 'V-Smart V3-1310', 'V-Smart V3-1660',
      'V-Smart+ V3-1360', 'V-Smart+ V3-1660',
      'V-Auto V6-900', 'V-Auto V6-1500', 'V-Auto V6-1800'],
    protocols: ['HPGL', 'DMPL'], connections: ['conn_serial', 'conn_printer', 'conn_usb'], family: 'sign',
    notes: 'Dedicated driver classes per generation (VSmart/VSmart+/VAutoV6); serial and USB-printer transports.' },
  { brand: 'Teneth / UKCutter', key: 'tenneth',
    models: ['TENETH-A', 'TENETH-A2', 'TENETH-L', 'TENETH-BCut', 'TENETH BCut Sheet Cutter', 'UKCutter SMURF'],
    protocols: ['HPGL', 'DMPL'], connections: ['conn_serial', 'conn_printer', 'conn_usb'], supportsArms: true, family: 'sign',
    notes: 'Own AutoMark calibration dialog => optical registration. UKCutter SMURF is a Teneth rebrand.' },
  { brand: 'AnaGraph Express', key: 'anagraphexpress', models: ['AE', 'AE-E'], protocols: ['HPGL'], connections: ['conn_serial'] },
  { brand: 'APD', key: 'apd', models: ['PD', 'APD'], protocols: ['HPGL'], connections: ['conn_serial'] },
  { brand: 'Arthur', key: 'arthur', models: ['SA', 'SA ARMS'], protocols: ['HPGL'], connections: ['conn_serial'], supportsArms: true },
  { brand: 'ArtSign', key: 'artsign', models: ['AS'], protocols: ['HPGL'], connections: ['conn_serial'] },
  { brand: 'ASC365', key: 'asc365', models: ['ASC-1', 'JK'], protocols: ['HPGL', 'DMPL'], connections: ['conn_serial'] },
  { brand: 'Bascocut', key: 'bascocut', models: ['A2', 'C-L', 'C-AX', 'E-XL', 'ES-LX', 'CS-LX', 'E-AX'], protocols: ['HPGL'], connections: ['conn_serial'] },
  { brand: 'BDF', key: 'bdf', models: ['AIP'], protocols: ['HPGL'], connections: ['conn_serial'] },
  { brand: 'Black Cat', key: 'blackcat', models: ['Lynx', 'Cougar', 'Cougar Plus', 'Cougar Pro'], protocols: ['DMPL', 'HPGL'], connections: ['conn_serial', 'conn_usb'] },
  { brand: 'Blacksail', key: 'blackssail', models: ['BS', 'HBC'], protocols: ['HPGL'], connections: ['conn_serial'] },
  { brand: 'Boss Kut', key: 'bosskut', models: ['Gazelle'], protocols: [], family: 'craft' },
  { brand: 'Bridge', key: 'bridge', models: ['Bridge', 'PRO'], protocols: ['HPGL'], connections: ['conn_serial'] },
  { brand: 'Brother', key: 'brother', models: ['ScanNCut'], protocols: ['FCM'], connections: ['conn_usb'], family: 'craft' },
  { brand: 'Calortrans', key: 'calortrans', models: ['CT'], protocols: ['HPGL'], connections: ['conn_serial'] },
  { brand: 'Copam', key: 'copam', models: ['CP series'], protocols: ['HPGL'], connections: ['conn_serial'] },
  { brand: 'Cotek', key: 'cotek', models: ['CTK-C'], protocols: ['HPGL'], connections: ['conn_serial'] },
  { brand: 'Craftwell eCraft', key: 'craftwell', models: ['eCraft'], protocols: [], connections: ['conn_usb'], family: 'craft' },
  { brand: 'Cricut Legacy', key: 'cricutlegacy', models: ['Personal', 'Expression'], protocols: [], connections: ['conn_serial'], family: 'craft' },
  { brand: 'Croc-Cut', key: 'croccut', models: ['Croc-Cut', 'Croc-Cut ARMS'], protocols: ['HPGL'], connections: ['conn_serial'], supportsArms: true },
  { brand: 'CutOK', key: 'cutok', models: ['DC', 'TL', 'TR'], protocols: ['RAW'], connections: ['conn_usb'], family: 'specialty',
    notes: 'Plugin transport (scal_cut_plugin protocol id), not a line protocol.' },
  { brand: 'Creation PCut', key: 'creationpcut', models: ['CR', 'CT', 'CTN', 'CTO', 'CS', 'CB', 'MK'], protocols: ['HPGL', 'DMPL'], connections: ['conn_serial', 'conn_usb'] },
  { brand: 'Cuyi', key: 'cuyi', models: ['MG', 'CS'], protocols: ['HPGL'], connections: ['conn_serial'] },
  { brand: 'DGI', key: 'dgi', models: ['OM'], protocols: ['HPGL'], connections: ['conn_serial'] },
  { brand: 'Dika', key: 'dika', models: ['DK', 'Pro LGZ'], protocols: ['HPGL'], connections: ['conn_serial'] },
  { brand: 'Dragon', key: 'dragon', models: ['DP'], protocols: ['HPGL'], connections: ['conn_serial'] },
  { brand: 'EastSign', key: 'eastsign', models: ['ECP'], protocols: ['HPGL'], connections: ['conn_serial'] },
  { brand: 'Fenta', key: 'fenta', models: ['SG'], protocols: ['HPGL'], connections: ['conn_serial'] },
  { brand: 'FlyCut', key: 'flycut', models: ['FY', 'CZ', 'MC', 'SG'], protocols: ['HPGL'], connections: ['conn_serial'] },
  { brand: 'FocusBinding', key: 'focusbinding', models: ['FPT-330', 'FPT-630', 'FPT-1200'], protocols: ['HPGL'], connections: ['conn_serial'] },
  { brand: 'Foison', key: 'foison', models: ['C12/24/48', 'S24/48', 'C12/24/48 Pro', 'PR', 'PR2'], protocols: ['HPGL', 'DMPL'], connections: ['conn_serial', 'conn_printer'] },
  { brand: 'Foison Koala', key: 'foison_koala', models: ['KOALA AutoMark', 'KOALA Manual'], protocols: ['HPGL'], connections: ['conn_serial'], supportsArms: true,
    notes: 'AutoMark variant ships a Print2Cut calibration dialog.' },
  { brand: 'Galaxy', key: 'galaxy', models: ['Elite'], protocols: ['HPGL'], connections: ['conn_serial'] },
  { brand: 'GCC', key: 'gcc',
    models: ['Expert 24', 'Expert 24 LX', 'Expert 52', 'Expert 52 LX',
      'Expert II 24', 'Expert II 24 LX', 'Expert II 52', 'Expert II 52 LX', 'Expert PRO',
      'Bobcat', 'AR-24',
      'Jaguar II', 'Jaguar III', 'Jaguar IV', 'Jaguar V', 'Jaguar V LX', 'Jaguar VI',
      'Puma II', 'Puma III DX', 'Puma IV', 'Puma IV LX', 'Puma V', 'Puma VI',
      'RX', 'RX II', 'RX II-CR', 'Bengal', 'Sable', 'i-Craft'],
    protocols: ['HPGL', 'DMPL'], connections: ['conn_serial', 'conn_usb'],
    notes: '28 dedicated driver classes; speed reported in cm/s, force in grams.' },
  { brand: 'Gerber', key: 'gerber', models: ['FasTrack'], protocols: ['HPGL'], connections: ['conn_serial'] },
  { brand: 'Goldcut', key: 'goldcut', models: ['JK'], protocols: ['HPGL'], connections: ['conn_serial'] },
  { brand: 'Gota de Tinta', key: 'gotadetinta', models: ['GOTA BZ'], protocols: ['HPGL'], connections: ['conn_serial'] },
  { brand: 'Graphtec', key: 'graphtec',
    models: ['CraftROBO', 'CE100', 'CE200', 'CE3000', 'CE5000', 'CE6000', 'CE7000', 'CE-Lite', 'FC series'],
    protocols: ['GPGL'], connections: ['conn_usb', 'conn_serial'], family: 'specialty',
    notes: 'GSD job-format parsers (CE-3000..8000) present in reference drivers.' },
  { brand: 'HefeiKaxing', key: 'hefeikaxing', models: ['CC100', 'CC200', 'CC300'], protocols: ['HPGL'], connections: ['conn_serial'] },
  { brand: 'Helo', key: 'helo', models: ['HSP'], protocols: ['HPGL'], connections: ['conn_serial'] },
  { brand: 'HighLight', key: 'highlight', models: ['HL'], protocols: ['HPGL'], connections: ['conn_serial'] },
  { brand: 'HobbyCut', key: 'hobbycut', models: ['HBC720', 'HBC720S', 'ABH', 'TC'], protocols: ['HPGL'], connections: ['conn_serial'] },
  { brand: 'Houston Instrument', key: 'houstoninstrument', models: ['DMP'], protocols: ['DMPL'], connections: ['conn_serial'],
    notes: 'Origin of the DMPL dialect.' },
  { brand: 'Ioline', key: 'ioline', models: ['Classic', '600 Ae', 'Summit', 'Studio', 'SmartTrac', 'LP', 'Super 88'], protocols: [], connections: ['conn_serial'], family: 'specialty' },
  { brand: 'Janome', key: 'janome', models: ['ArtisticCut TL', 'ArtisticCut BL'], protocols: [], connections: ['conn_usb'], family: 'craft' },
  { brand: 'Jinka', key: 'jinka', models: ['GC-ASF', 'GC-ABJ', 'JK', 'PE', 'XE', 'XL', 'YS'], protocols: ['HPGL'], connections: ['conn_serial', 'conn_usb'] },
  { brand: 'Kasa', key: 'kasa', models: ['PRO Series IV'], protocols: ['HPGL'], connections: ['conn_serial'] },
  { brand: 'Katana', key: 'katana', models: ['BYF'], protocols: ['HPGL'], connections: ['conn_serial'] },
  { brand: 'KingCut', key: 'kingcut', models: ['CA', 'CA-H', 'CB', 'CB-H', 'CT', 'CT-H'], protocols: ['HPGL', 'DMPL'], connections: ['conn_serial', 'conn_usb'] },
  { brand: 'KNK', key: 'knk', models: ['Maxx', 'MaxxAir', 'XL', 'Groove-E', 'Zing', 'Zing Air', 'Zing Orbit', 'Force'], protocols: [], connections: ['conn_serial', 'conn_usb'], family: 'craft' },
  { brand: 'Liyu', key: 'liyu',
    models: ['SC-A', 'SC-AM', 'SC-E', 'SC-L', 'HC', 'HC-AF', 'HF', 'HT', 'TC-A', 'TC-AA', 'DF'],
    protocols: ['HPGL', 'DMPL'], connections: ['conn_serial', 'conn_usb'] },
  { brand: 'Marsh', key: 'marsh', models: ['Stencil Express'], protocols: [], connections: ['conn_serial'], family: 'specialty' },
  { brand: 'Master Vinyl Cutter', key: 'mastervinylcutter', models: ['XY-P', 'VC2000'], protocols: ['HPGL'], connections: ['conn_serial'] },
  { brand: 'MoMo', key: 'momo', models: ['MM-VAD', 'MM-VAH', 'MM-CAH'], protocols: ['HPGL'], connections: ['conn_serial'] },
  { brand: 'Moritzu', key: 'moritzu', models: ['KS', 'KSX'], protocols: ['HPGL'], connections: ['conn_serial'] },
  { brand: 'MUSE', key: 'muse', models: ['ARTisan', 'MUSE'], protocols: [], connections: ['conn_usb'], family: 'craft' },
  { brand: 'Mutoh', key: 'mutoh', models: ['Kona', 'ValueCut', 'SC'], protocols: ['HPGL'], connections: ['conn_serial', 'conn_usb'] },
  { brand: 'MyCut', key: 'mycut', models: ['MSG', 'CY'], protocols: ['HPGL'], connections: ['conn_serial'] },
  { brand: 'MyDigiDi', key: 'mydigidi', models: ['Curve'], protocols: [], connections: ['conn_usb'], family: 'craft' },
  { brand: 'OmniSign Plus', key: 'omnisignplus', models: ['OmniSign Plus Pro'], protocols: ['HPGL'], connections: ['conn_serial'] },
  { brand: 'Pazzles', key: 'pazzles', models: ['Inspiration'], protocols: [], connections: ['conn_serial'], family: 'craft' },
  { brand: 'Pazzles Mighty', key: 'pazzlesmighty', models: ['Mighty Cutter'], protocols: [], family: 'craft' },
  { brand: 'Pazzles Vue', key: 'pazzlesvue', models: ['Vue'], protocols: [], connections: ['conn_usb'], family: 'craft' },
  { brand: 'PixMax', key: 'pixmax', models: ['721'], protocols: ['HPGL'], connections: ['conn_serial'] },
  { brand: 'Plotter Generic', key: 'plottergeneric', models: ['Generic HPGL', 'Generic DMPL'], protocols: ['HPGL', 'DMPL'],
    connections: ['conn_serial', 'conn_usb', 'conn_printer'], family: 'sign',
    notes: 'Fallback drivers for unknown machines.' },
  { brand: 'Polaris', key: 'polaris', models: ['PL'], protocols: ['HPGL'], connections: ['conn_serial'] },
  { brand: 'PowerCut', key: 'powercut', models: ['NPC', '440BT', '740BT'], protocols: ['HPGL'], connections: ['conn_serial', 'conn_bluetooth'] },
  { brand: 'Rabbit', key: 'rabbit', models: ['HX-N', 'HX-G'], protocols: ['HPGL'], connections: ['conn_serial'] },
  { brand: 'Ramtin', key: 'ramtin', models: ['UK360', 'UK720', 'UK1350'], protocols: ['HPGL'], connections: ['conn_serial'] },
  { brand: 'Redsail', key: 'redsail', models: ['RS'], protocols: ['HPGL'], connections: ['conn_serial'] },
  { brand: 'Refine', key: 'refine', models: ['ECO', 'EH', 'EU', 'MH', 'Pro'], protocols: ['HPGL', 'DMPL'], connections: ['conn_serial', 'conn_usb'] },
  { brand: 'Rheinstern', key: 'rheinstern', models: ['LB', 'MT'], protocols: ['HPGL'], connections: ['conn_serial'] },
  { brand: 'ROHS', key: 'rohs', models: ['MT'], protocols: ['HPGL'], connections: ['conn_serial'] },
  { brand: 'Roland', key: 'roland',
    models: ['CAMM-1 CX', 'CAMM-1 CM', 'GR', 'GR2', 'GS', 'GX', 'GX-24', 'STIKA SV', 'PNC'],
    protocols: ['RML1'], connections: ['conn_serial', 'conn_usb'], family: 'specialty',
    notes: 'RolandSV class covers the STIKA SV family.' },
  { brand: 'Saga', key: 'saga', models: ['Saga', 'Saga ARMS'], protocols: ['RAW'], connections: ['conn_saga_arms_server', 'conn_tcp', 'conn_serial'],
    notes: 'Only family using the dedicated saga_arms_server connection.' },
  { brand: 'Secabo', key: 'secabo', models: ['CIII', 'CIV', 'CV', 'S', 'SII', 'TI', 'TII'], protocols: ['HPGL'], connections: ['conn_serial', 'conn_usb'] },
  { brand: 'Seiki', key: 'seiki', models: [], protocols: ['HPGL'], connections: ['conn_serial'],
    notes: 'Brand present near Roland block; models not enumerated in extraction region.' },
  { brand: 'SignKey', key: 'signkey', models: ['SK', 'SKA'], protocols: ['HPGL'], connections: ['conn_serial'] },
  { brand: 'SignMax', key: 'signmax', models: ['SM'], protocols: ['HPGL'], connections: ['conn_serial'] },
  { brand: 'Silhouette', key: 'silhouette',
    models: ['SD', 'CAMEO 1', 'CAMEO 2', 'CAMEO 3', 'CAMEO 4', 'CAMEO 4 Plus', 'CAMEO 4 Pro', 'CAMEO 5',
      'Curio', 'Portrait', 'Portrait 2', 'Portrait 3', 'Portrait 4'],
    protocols: ['GPGL'], connections: ['conn_usb'], family: 'craft',
    notes: 'Tool ids A14/A28/A42; auto blade; corner-origin presets.' },
  { brand: 'Silver Bullet', key: 'silverbullet', models: ['Professional', 'Platinum Pro'], protocols: [], connections: ['conn_serial'], family: 'craft' },
  { brand: 'SkyCut', key: 'skycut',
    models: ['A3', 'C', 'D', 'EV', 'F', 'VH', 'JD', 'Siser', 'ARTisan'],
    protocols: ['HPGL'], connections: ['conn_serial', 'conn_ble'],
    notes: 'ENDOSCOPE HDCAM string => camera contour alignment on some models.' },
  { brand: 'SSK', key: 'ssk', models: ['Designtech 60'], protocols: ['HPGL'], connections: ['conn_serial'] },
  { brand: 'StarCraft', key: 'starcraft', models: ['SOLO'], protocols: [], connections: ['conn_usb'], family: 'craft' },
  { brand: 'STM Robotics', key: 'stmrobotics', models: ['Custom'], protocols: [], family: 'specialty' },
  { brand: 'Summa', key: 'summa', models: ['S Class D60'], protocols: ['DMPL', 'HPGL'], connections: ['conn_serial', 'conn_usb'], family: 'specialty',
    notes: 'Native Summa USB driver DLL shipped with reference suite.' },
  { brand: 'USCutter', key: 'uscutter',
    models: ['Laser Point I', 'Laser Point II', 'Laser Point III', 'MH-100', 'MH-200', 'MH-300',
      'TITAN', 'TITAN 2', 'TITAN 3', 'TITAN 3 SE', 'SC', 'SC2', 'PrismCut', 'TC', 'Copam', 'PCut', 'ZenCut'],
    protocols: ['HPGL', 'DMPL'], connections: ['conn_serial', 'conn_usb'],
    notes: '17 dedicated driver classes including per-model variants.' },
  { brand: 'Vevor', key: 'vevor',
    models: ['375', '720', '870', '1350', 'KI', 'TT', 'HS', 'HP', 'SK', 'Smart'],
    protocols: ['HPGL', 'DMPL'], connections: ['conn_serial', 'conn_usb'],
    notes: 'Numeric model names are cutting widths in mm.' },
  { brand: 'VicSign', key: 'vicsign', models: ['HW', 'HWF', 'HWQ', 'HS', 'HSQ', 'HSF', 'HP', 'HL'], protocols: ['HPGL'], connections: ['conn_serial'] },
  { brand: 'VinylExpress', key: 'vinylexpress',
    models: ['Enduracut 2', 'Enduracut Plus', 'Enduracut 3', 'Q Series', 'QE', 'GRC', 'R Series', 'Lynx'],
    protocols: ['HPGL', 'DMPL'], connections: ['conn_serial', 'conn_usb'] },
  { brand: 'VinylExpress Panther', key: 'vinylexpresspanther', models: ['Panther'], protocols: [] },
  { brand: 'VinylExpress Rogue', key: 'vinylexpressoruge', models: ['Rogue', 'Rogue Pro', 'Rogue Plus'], protocols: [] },
  { brand: 'Vinyl Systems', key: 'vinylsystems', models: ['Edge', 'Evo', 'Specialist'], protocols: [] },
  { brand: 'Xyron', key: 'xyron', models: ['Wishblade'], protocols: ['GPGL'], connections: ['conn_serial'], family: 'specialty' },
];

export function findCatalogEntry(brand: string): CutterCatalogEntry | undefined {
  const needle = normalizeBrand(brand);
  return TITAN_CUTTER_CATALOG.find((entry) => normalizeBrand(entry.brand) === needle);
}

export function countCatalogModels(): number {
  return TITAN_CUTTER_CATALOG.reduce((sum, entry) => sum + entry.models.length, 0);
}

/** Union model lists without case duplicates; curated names keep their position. */
export function mergeUniqueModels(existing: string[], additions: string[]): string[] {
  const seen = new Set(existing.map((model) => model.toLowerCase()));
  const merged = [...existing];
  for (const model of additions) {
    const key = model.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(model);
    }
  }
  return merged;
}

export function normalizeBrandKey(brand: string): string {
  return normalizeBrand(brand);
}

function slugify(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
}

const ARMS_TEMPLATE: CutterArmsConfig = {
  markType: 'cross',
  markSizeMm: 10,
  markThicknessMm: 0.5,
  offsetAroundDesignMm: 15,
  useSegmentMarks: false,
  maxYStepMm: 300,
  minMarksRequired: 2,
  maxMarksAllowed: 4,
};

/**
 * Expand one compact catalog entry into a fully populated extended profile.
 * Capabilities come from the family preset; per-model bed widths are inferred
 * from the width tokens encoded in model names.
 */
export function expandCatalogEntry(entry: CutterCatalogEntry): ExtendedCutterProfile {
  const family = entry.family ?? 'sign';
  const defaults = CATALOG_FAMILY_DEFAULTS[family];
  const protocol: CutterCommandLanguage = entry.protocols[0] ?? 'HPGL';
  const protocols = entry.protocols.length > 0 ? [...entry.protocols] : ['HPGL'];

  const modelBedWidths: Record<string, number> = {};
  let maxBedWidthMm = defaults.fallbackBedWidthMm;
  for (const model of entry.models) {
    const width = inferModelBedWidthMm(model);
    if (width !== undefined && width <= 3200) {
      modelBedWidths[model] = width;
      if (width > maxBedWidthMm) maxBedWidthMm = width;
    }
  }

  const capabilities: CutterCapabilities = {
    protocols,
    cutModes: [...defaults.cutModes],
    supportsArms: entry.supportsArms ?? false,
    supportsOvercut: family === 'sign',
    supportsWeedingLines: family === 'sign',
    maxSpeedMms: defaults.maxSpeedMms,
    maxPressureGrams: defaults.maxPressureGrams,
    maxToolPositions: defaults.maxToolPositions,
  };

  return {
    profileId: `titan-${slugify(entry.key ?? entry.brand)}`,
    brand: entry.brand,
    models: [...entry.models],
    protocol,
    defaultBaudRate: defaults.defaultBaudRate,
    dataBits: 8,
    stopBits: 1,
    parity: 'none',
    flowControl: defaults.flowControl,
    originPosition: defaults.originPosition,
    supportsOpticalEye: capabilities.supportsArms,
    nativeStepsPerInch: defaults.nativeStepsPerInch,
    connections: entry.connections ? [...entry.connections] : undefined,
    defaultBladeOffsetMm: defaults.defaultBladeOffsetMm,
    defaultOvercutMm: defaults.defaultOvercutMm,
    maxBedWidthMm,
    maxBedLengthMm: defaults.maxBedLengthMm,
    armsConfig: { ...ARMS_TEMPLATE },
    capabilities,
    supportedMedia: [...defaults.supportedMedia],
    modelBedWidths: Object.keys(modelBedWidths).length > 0 ? modelBedWidths : undefined,
  };
}

/** Catalog entries expanded to full profiles, keyed by brand. */
export function buildCatalogExtendedProfiles(): Record<string, ExtendedCutterProfile> {
  const profiles: Record<string, ExtendedCutterProfile> = {};
  for (const entry of TITAN_CUTTER_CATALOG) {
    if (entry.models.length === 0) continue;
    profiles[entry.brand] = expandCatalogEntry(entry);
  }
  return profiles;
}