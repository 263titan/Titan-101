// ─────────────────────────────────────────────────────────────────────────────
// Titan PrintSync — Shared Types
// ICC profiles, spot colors, compliance, and job data models.
// ─────────────────────────────────────────────────────────────────────────────

// ── ICC Profile ──────────────────────────────────────────────────────────────

export type ProfileClass = 'input' | 'display' | 'output' | 'devicelink' | 'colorspace' | 'named';
export type ProfileConnectionSpace = 'XYZ ' | 'Lab ' | 'Luv ' | 'YCbr' | 'Yxy ' | 'RGB ' | 'GRAY' | 'CMYK' | 'CMY ';

export interface IccProfile {
  profileId: string;
  name: string;
  filePath: string;
  profileClass: ProfileClass;
  pcs: ProfileConnectionSpace;
  manufacturer: string;
  model: string;
  description: string;
  colorSpace: string;
  pcsSpace: string;
  renderingIntent: number;
  gamutVolume: number;
  measurementTool: string;
  importedAt: string;
  isDefault: boolean;
  tags: string[];
}

export interface ProfileAssignment {
  id: string;
  profileId: string;
  purpose: 'source' | 'destination' | 'simulation' | 'devicelink' | 'conversion';
  printerId?: string;
  workspace: 'rip' | 'dtf' | 'sign';
}

export interface DeviceLinkProfile {
  linkId: string;
  name: string;
  sourceProfileId: string;
  destProfileId: string;
  filePath?: string;
  renderingIntent: string;
  blackPointCompensation: boolean;
  createdAt: string;
}

// ── Spot Colors ──────────────────────────────────────────────────────────────

export type SpotColorType = 'pantone' | 'custom' | 'rally' | 'hks' | 'toyo' | 'dic';
export type SpotChannelType = 'process' | 'spot' | 'white' | 'varnish' | 'primer';

export interface SpotColor {
  colorId: string;
  name: string;
  type: SpotColorType;
  code: string;
  c: number;  // CMYK values 0-100
  m: number;
  y: number;
  k: number;
  l: number;  // L* value for Delta-E calculation
  a: number;
  b: number;
  category: string;
  library: string;
}

export interface SpotChannel {
  channelId: string;
  name: string;
  type: SpotChannelType;
  color?: SpotColor;
  customColor?: { r: number; g: number; b: number };
  density: number;        // 0.0 - 2.0
  overprint: boolean;
  screeningFrequency: number;  // lpi
  screeningAngle: number;      // degrees
  enabled: boolean;
}

export interface ChannelAssignment {
  channelId: string;
  jobId: string;
  channelType: SpotChannelType;
  colorName: string;
  density: number;
}

// ── Compliance ───────────────────────────────────────────────────────────────

export type ComplianceStandard = 'g7' | 'fogra39' | 'fogra51' | 'swop' | 'gracol' | 'iso12647';

export interface ComplianceTarget {
  targetId: string;
  standard: ComplianceStandard;
  name: string;
  description: string;
  paperWhite: { l: number; a: number; b: number };
  maxTvi: number;          // Max tone value increase (%)
  grayBalance: { aRange: number; bRange: number };  // Delta-a, Delta-b ranges
  solidInkDensity: { cyan: number; magenta: number; yellow: number; black: number };
  trapping: number;
  overprintDotGain: number;
  proofWhitePoint: { l: number; a: number; b: number };
  whitePointTolerance: number;
}

export type MeasurementType = 'densitometer' | 'spectrophotometer' | 'colorimeter';

export interface MeasurementPatch {
  patchId: string;
  label: string;
  expected: { l: number; a: number; b: number };
  measured: { l: number; a: number; b: number } | null;
  density: number | null;
  deltaE: number | null;
  inGamut: boolean;
}

export interface ComplianceSession {
  sessionId: string;
  standard: ComplianceStandard;
  targetId: string;
  printerId: string;
  measurementTool: MeasurementType;
  patches: MeasurementPatch[];
  status: 'pending' | 'measuring' | 'evaluating' | 'passed' | 'failed' | 'expired';
  overallDeltaE: number | null;
  grayBalancePass: boolean | null;
  densityPass: boolean | null;
  tviPass: boolean | null;
  startedAt: string;
  completedAt: string | null;
  notes: string;
}

// ── Printer ──────────────────────────────────────────────────────────────────

export type PrinterStatus = 'idle' | 'printing' | 'warming-up' | 'calibrating' | 'error' | 'offline' | 'maintenance';

export interface PrinterInfo {
  printerId: string;
  name: string;
  model: string;
  manufacturer: string;
  status: PrinterStatus;
  connectionType: 'network' | 'usb' | 'bluetooth' | 'serial';
  ipAddress?: string;
  port?: string;
  inkLevels: Record<string, number>;
  mediaWidth: number;
  mediaRemaining: number;
  headHealth: number;
  lastCalibrationAt: string | null;
  supportedResolutions: string[];
  defaultResolution: string;
  firmwareVersion: string;
}

// ── Job ──────────────────────────────────────────────────────────────────────

export type JobStatus = 'queued' | 'preflight' | 'ripping' | 'printing' | 'completed' | 'failed' | 'cancelled';
export type JobPriority = 'low' | 'normal' | 'high' | 'urgent';
export type RenderingIntent = 'perceptual' | 'relative-colorimetric' | 'saturation' | 'absolute-colorimetric';

export interface PrintJob {
  id: string;
  filename: string;
  filePath: string;
  status: JobStatus;
  priority: JobPriority;
  progress: number;
  deviceName?: string;
  sizeBytes: number;
  createdAt: string;
  errorMessage?: string;
  sourceProfileId?: string;
  destProfileId?: string;
  renderingIntent: RenderingIntent;
  spotChannels: ChannelAssignment[];
  resolution: string;
  copies: number;
  mirror: boolean;
  resize: boolean;
  tiling: boolean;
  bleed: number;
}

// ── Hot Folder ───────────────────────────────────────────────────────────────

export interface HotFolder {
  folderId: string;
  path: string;
  name: string;
  isActive: boolean;
  autoAssignPrinterId?: string;
  autoAssignProfileId?: string;
  autoRip: boolean;
  fileFilter: string[];
  createdAt: string;
  lastFileAt: string | null;
  fileCount: number;
}
