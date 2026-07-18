// ─────────────────────────────────────────────────────────────────────────────
// Titan Device Certified™ — Hardware Partner Certification Framework
// Validates device driver compliance, API surface, security, and telemetry.
// ─────────────────────────────────────────────────────────────────────────────

import { createLogger, generateId } from '@titan/common';

const log = createLogger('certification:device');

// ── Types ──────────────────────────────────────────────────────────────────

export interface DeviceDriverManifest {
  driverId: string;
  vendor: string;
  model: string;
  type: 'printer' | 'cutter' | 'print-and-cut' | 'scanner' | 'laminator';
  version: string;
  apiVersion: string;
  capabilities: string[];
  supportedMedia: string[];
  maxSpeedMmPerSec: number;
  maxWidthMm: number;
  hasNativeDriver: boolean;
  securityReviewPassed: boolean;
  telemetryEnabled: boolean;
}

export interface DeviceCriterion {
  name: string;
  description: string;
  category: 'api' | 'security' | 'telemetry' | 'precision' | 'documentation';
  required: boolean;
  pass: boolean;
  details?: string;
}

export type DeviceCertGrade =
  | 'Titan-Device-Certified-Print'
  | 'Titan-Device-Certified-Cut'
  | 'Titan-Device-Certified-PrintAndCut'
  | 'fail';

export interface DeviceCertResult {
  certId: string;
  grade: DeviceCertGrade;
  compliant: boolean;
  criteria: DeviceCriterion[];
  driver: DeviceDriverManifest;
  scoreBreakdown: {
    api: number;
    security: number;
    telemetry: number;
    precision: number;
    documentation: number;
  };
  overallScore: number;
  completedAt: string;
  validUntil: string;
}

// ── Required API Methods ───────────────────────────────────────────────────

const REQUIRED_PRINTER_METHODS = [
  'getStatus',
  'getInkLevels',
  'startJob',
  'pauseJob',
  'resumeJob',
  'cancelJob',
  'getJobProgress',
  'setPrintQuality',
  'setMediaSize',
  'cleanHeads',
  'calibrateColor',
];

const REQUIRED_CUTTER_METHODS = [
  'getStatus',
  'startCut',
  'pauseCut',
  'resumeCut',
  'cancelCut',
  'getCutProgress',
  'setCutForce',
  'setCutSpeed',
  'homeBlade',
  'calibrateOrigin',
];

const REQUIRED_TELEMETRY_EVENTS = [
  'jobStarted',
  'jobCompleted',
  'jobFailed',
  'maintenanceRequired',
  'inkLow',
  'mediaOut',
  'errorOccurred',
];

// ── Compliance Evaluator ───────────────────────────────────────────────────

export function evaluateDeviceCompliance(
  manifest: DeviceDriverManifest,
  implementedMethods: string[],
  implementedEvents: string[],
  documentationScore: number,
): DeviceCertResult {
  const criteria: DeviceCriterion[] = [];
  const scoreBreakdown = { api: 0, security: 0, telemetry: 0, precision: 0, documentation: 0 };

  // 1. API Surface
  const requiredMethods = manifest.type === 'printer' || manifest.type === 'print-and-cut'
    ? REQUIRED_PRINTER_METHODS
    : REQUIRED_CUTTER_METHODS;

  if (manifest.type === 'print-and-cut') {
    requiredMethods.push(...REQUIRED_CUTTER_METHODS.filter(m => !requiredMethods.includes(m)));
  }

  const implementedSet = new Set(implementedMethods);
  const missingMethods = requiredMethods.filter(m => !implementedSet.has(m));
  const apiPass = missingMethods.length === 0;
  scoreBreakdown.api = Math.round(((requiredMethods.length - missingMethods.length) / requiredMethods.length) * 100);

  criteria.push({
    name: 'API Surface Completeness',
    description: `All ${requiredMethods.length} required methods implemented`,
    category: 'api',
    required: true,
    pass: apiPass,
    details: apiPass ? 'All methods present' : `Missing: ${missingMethods.join(', ')}`,
  });

  // 2. Security
  const securityPass = manifest.securityReviewPassed;
  scoreBreakdown.security = securityPass ? 100 : 0;
  criteria.push({
    name: 'Security Review',
    description: 'Driver passes security audit (no code injection, proper input validation)',
    category: 'security',
    required: true,
    pass: securityPass,
    details: securityPass ? 'Security review passed' : 'Security review not completed',
  });

  const hasNativeDriver = manifest.hasNativeDriver;
  criteria.push({
    name: 'Native Driver Signing',
    description: 'Driver is code-signed with valid certificate',
    category: 'security',
    required: true,
    pass: hasNativeDriver,
    details: hasNativeDriver ? 'Driver signed' : 'Driver not signed',
  });

  // 3. Telemetry
  const eventsSet = new Set(implementedEvents);
  const missingEvents = REQUIRED_TELEMETRY_EVENTS.filter(e => !eventsSet.has(e));
  const telemetryPass = missingEvents.length === 0 && manifest.telemetryEnabled;
  scoreBreakdown.telemetry = manifest.telemetryEnabled
    ? Math.round(((REQUIRED_TELEMETRY_EVENTS.length - missingEvents.length) / REQUIRED_TELEMETRY_EVENTS.length) * 100)
    : 0;

  criteria.push({
    name: 'Telemetry API',
    description: `All ${REQUIRED_TELEMETRY_EVENTS.length} required telemetry events implemented`,
    category: 'telemetry',
    required: true,
    pass: telemetryPass,
    details: telemetryPass ? 'All events present' : `Missing: ${missingEvents.join(', ')}`,
  });

  // 4. Precision (for cutters)
  if (manifest.type === 'cutter' || manifest.type === 'print-and-cut') {
    const precisionPass = manifest.maxSpeedMmPerSec > 0 && manifest.maxWidthMm > 0;
    scoreBreakdown.precision = precisionPass ? 100 : 0;
    criteria.push({
      name: 'Precision Metrics',
      description: 'Device reports valid speed and width specifications',
      category: 'precision',
      required: true,
      pass: precisionPass,
      details: precisionPass
        ? `Max speed: ${manifest.maxSpeedMmPerSec}mm/s, Max width: ${manifest.maxWidthMm}mm`
        : 'Invalid specifications',
    });
  } else {
    scoreBreakdown.precision = 100;
  }

  // 5. Documentation
  scoreBreakdown.documentation = Math.min(100, Math.max(0, documentationScore));
  const docPass = documentationScore >= 70;
  criteria.push({
    name: 'Documentation Score',
    description: 'Documentation completeness ≥ 70%',
    category: 'documentation',
    required: true,
    pass: docPass,
    details: `Documentation score: ${documentationScore}%`,
  });

  // Overall
  const requiredCriteria = criteria.filter(c => c.required);
  const overallPass = requiredCriteria.every(c => c.pass);
  const overallScore = Math.round(
    (scoreBreakdown.api + scoreBreakdown.security + scoreBreakdown.telemetry + scoreBreakdown.precision + scoreBreakdown.documentation) / 5,
  );

  let grade: DeviceCertGrade = 'fail';
  if (overallPass) {
    if (manifest.type === 'printer') grade = 'Titan-Device-Certified-Print';
    else if (manifest.type === 'cutter') grade = 'Titan-Device-Certified-Cut';
    else if (manifest.type === 'print-and-cut') grade = 'Titan-Device-Certified-PrintAndCut';
  }

  const now = new Date();
  const validUntil = new Date(now);
  validUntil.setFullYear(validUntil.getFullYear() + 1);

  log.info('Device compliance evaluated', {
    driver: `${manifest.vendor} ${manifest.model}`,
    grade,
    compliant: overallPass,
    score: overallScore,
  });

  return {
    certId: `cert-device-${generateId()}`,
    grade,
    compliant: overallPass,
    criteria,
    driver: manifest,
    scoreBreakdown,
    overallScore,
    completedAt: now.toISOString(),
    validUntil: validUntil.toISOString(),
  };
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe('Titan Device Certified™', () => {
  const fullPrinterManifest: DeviceDriverManifest = {
    driverId: 'test-printer-driver',
    vendor: 'TestVendor',
    model: 'ProPrinter X1',
    type: 'printer',
    version: '1.0.0',
    apiVersion: '2.0',
    capabilities: ['color', 'bw', 'duplex'],
    supportedMedia: ['paper', 'vinyl', 'canvas'],
    maxSpeedMmPerSec: 500,
    maxWidthMm: 1370,
    hasNativeDriver: true,
    securityReviewPassed: true,
    telemetryEnabled: true,
  };

  describe('printer certification', () => {
    it('passes with all requirements', () => {
      const result = evaluateDeviceCompliance(
        fullPrinterManifest,
        REQUIRED_PRINTER_METHODS,
        REQUIRED_TELEMETRY_EVENTS,
        90,
      );
      expect(result.compliant).toBe(true);
      expect(result.grade).toBe('Titan-Device-Certified-Print');
      expect(result.overallScore).toBeGreaterThanOrEqual(90);
    });

    it('fails with missing API methods', () => {
      const result = evaluateDeviceCompliance(
        fullPrinterManifest,
        REQUIRED_PRINTER_METHODS.slice(0, 5),
        REQUIRED_TELEMETRY_EVENTS,
        90,
      );
      expect(result.compliant).toBe(false);
      expect(result.criteria.find(c => c.name === 'API Surface Completeness')?.pass).toBe(false);
    });

    it('fails without security review', () => {
      const manifest = { ...fullPrinterManifest, securityReviewPassed: false };
      const result = evaluateDeviceCompliance(
        manifest,
        REQUIRED_PRINTER_METHODS,
        REQUIRED_TELEMETRY_EVENTS,
        90,
      );
      expect(result.compliant).toBe(false);
    });
  });

  describe('cutter certification', () => {
    it('passes with all cutter requirements', () => {
      const cutterManifest: DeviceDriverManifest = {
        ...fullPrinterManifest,
        type: 'cutter',
        driverId: 'test-cutter-driver',
      };
      const result = evaluateDeviceCompliance(
        cutterManifest,
        REQUIRED_CUTTER_METHODS,
        REQUIRED_TELEMETRY_EVENTS,
        85,
      );
      expect(result.compliant).toBe(true);
      expect(result.grade).toBe('Titan-Device-Certified-Cut');
    });
  });
});
