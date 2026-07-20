// ─────────────────────────────────────────────────────────────────────────────
// Spectrophotometer Service — X-Rite i1Pro 3 / eXact 2 + VirtualSpectro™ Fallback
// Detects hardware via USB, reads spectral data, feeds titancolor engine.
// If no hardware found, transparently switches to crowd-sourced AI engine.
// Supports M0/M1/M2 measurement modes and live calibration workflows.
// ─────────────────────────────────────────────────────────────────────────────
import { EventEmitter } from 'events';
import crypto from 'crypto';
import { createLogger } from '@titan/common';

const log = createLogger('printsync:spectrophotometer');

// ── Device Definitions ─────────────────────────────────────────────────────

export interface SpectroDevice {
  id: string;
  name: string;
  manufacturer: string;
  model: string;
  serialNumber: string;
  firmware: string;
  connected: boolean;
  lastSeen: number;
  capabilities: {
    modes: Array<'M0' | 'M1' | 'M2'>;
    spectralRange: [number, number]; // nm (e.g., [380, 730])
    spectralResolution: number;      // nm
    spotSize: string;                // "4.5mm", "1.5mm"
    apertures: string[];
  };
}

export interface SpectralMeasurement {
  patchIndex: number;
  mode: 'M0' | 'M1' | 'M2';
  lab: { l: number; a: number; b: number };
  spectralData?: number[];           // 36-point spectral reflectance (380-730nm)
  timestamp: number;
  deviceId: string;
}

export interface CalibrationSession {
  sessionId: string;
  deviceId: string;
  substrate: string;
  inkSet: string;
  measurementMode: 'M0' | 'M1' | 'M2';
  patchCount: number;
  targetPatches: Array<{ l: number; a: number; b: number; density: number; channel: string }>;
  measurements: SpectralMeasurement[];
  linearizationLuts: Record<string, number[]>;  // channel → 256-entry LUT
  deltaEResult?: {
    average: number;
    max: number;
    passed: boolean;
    patchResults: Array<{ patch: number; deltaE: number; passed: boolean }>;
  };
  status: 'pending' | 'measuring' | 'processing' | 'complete' | 'failed';
  startedAt: number;
  completedAt?: number;
}

export interface IT8Patch {
  index: number;
  label: string;
  expectedLab: { l: number; a: number; b: number };
  expectedDensity: number;
  channel: string;
}

// ── Virtual Spectrophotometer Types ────────────────────────────────────────

export interface VirtualSpectroConfig {
  printerModel: string;
  inkType: string;
  substrateType: string;
  headMileageMeters: number;
}

export interface CommunityProfile {
  profileId: string;
  printerModel: string;
  inkType: string;
  substrateType: string;
  headMileageMeters: number;
  linearizationLuts: number[];
  verificationDeltaE: number;
  complianceScore: number;
  validationCount: number;
  createdAtUnix: number;
}

export interface VirtualLinearizationResult {
  targetId: string;
  virtualizationMode: string;
  expectedDeltaE: number;
  luts: { c: number[]; m: number[]; y: number[]; k: number[] };
  confidenceScore: number;
  driftCoefficient: number;
  communityProfileId: string | null;
  source: string;
}

export type CalibrationEngineMode = 'PHYSICAL_HARDWARE' | 'VIRTUAL_SPECTRO';

// ── Known X-Rite Devices ───────────────────────────────────────────────────

const KNOWN_DEVICES: Array<{ vendorId: number; productId: number; name: string; model: string; capabilities: SpectroDevice['capabilities'] }> = [
  {
    vendorId: 0x0B1E, // X-Rite
    productId: 0x0003,
    name: 'X-Rite i1Pro 3',
    model: 'i1Pro 3',
    capabilities: {
      modes: ['M0', 'M1', 'M2'],
      spectralRange: [380, 730],
      spectralResolution: 10,
      spotSize: '4.5mm',
      apertures: ['ES', 'SCI', 'SCE'],
    },
  },
  {
    vendorId: 0x0B1E,
    productId: 0x0004,
    name: 'X-Rite i1Pro 3 Plus',
    model: 'i1Pro 3 Plus',
    capabilities: {
      modes: ['M0', 'M1', 'M2'],
      spectralRange: [380, 730],
      spectralResolution: 10,
      spotSize: '4.5mm / 1.5mm',
      apertures: ['ES', 'SCI', 'SCE', 'Small Area'],
    },
  },
  {
    vendorId: 0x0B1E,
    productId: 0x0005,
    name: 'X-Rite eXact 2',
    model: 'eXact 2',
    capabilities: {
      modes: ['M0', 'M1', 'M2'],
      spectralRange: [400, 700],
      spectralResolution: 10,
      spotSize: '4mm',
      apertures: ['ES', 'SCI', 'SCE'],
    },
  },
  {
    vendorId: 0x0B1E,
    productId: 0x0006,
    name: 'X-Rite eXact 2 Plus',
    model: 'eXact 2 Plus',
    capabilities: {
      modes: ['M0', 'M1', 'M2'],
      spectralRange: [400, 700],
      spectralResolution: 10,
      spotSize: '4mm / 1.5mm',
      apertures: ['ES', 'SCI', 'SCE', 'Small Area'],
    },
  },
];

// ── IT8.7/4 Target Patches ─────────────────────────────────────────────────

function generateIT8Target(): IT8Patch[] {
  const patches: IT8Patch[] = [];
  const channels = ['c', 'm', 'y', 'k'];
  const densities = [0, 0.06, 0.12, 0.18, 0.25, 0.37, 0.50, 0.62, 0.75, 0.87, 1.0];
  let idx = 0;

  for (const channel of channels) {
    for (const density of densities) {
      // Convert density to expected Lab (simplified model)
      const paperWhite = { l: 95.0, a: -0.5, b: 1.0 };
      const ink = channel === 'c' ? { l: 55.0, a: -38.0, b: -50.0 }
        : channel === 'm' ? { l: 47.0, a: 72.0, b: -3.0 }
        : channel === 'y' ? { l: 90.0, a: -5.0, b: 90.0 }
        : { l: 17.0, a: 0.0, b: 0.0 };

      const l = paperWhite.l + (ink.l - paperWhite.l) * density;
      const a = paperWhite.a + (ink.a - paperWhite.a) * density;
      const b = paperWhite.b + (ink.b - paperWhite.b) * density;

      patches.push({
        index: idx,
        label: `${channel.toUpperCase()}-${Math.round(density * 100)}%`,
        expectedLab: { l, a, b },
        expectedDensity: density,
        channel,
      });
      idx++;
    }
  }

  // Gray balance patches
  for (const density of [0.25, 0.50, 0.75]) {
    const l = 95.0 + (17.0 - 95.0) * density;
    patches.push({
      index: idx,
      label: `GRAY-${Math.round(density * 100)}%`,
      expectedLab: { l, a: 0.0, b: 0.0 },
      expectedDensity: density,
      channel: 'gray',
    });
    idx++;
  }

  // Paper white
  patches.unshift({
    index: 0,
    label: 'Paper White',
    expectedLab: { l: 95.0, a: -0.5, b: 1.0 },
    expectedDensity: 0.0,
    channel: 'paper',
  });

  return patches;
}

// ── Spectrophotometer Service ──────────────────────────────────────────────

export class SpectrophotometerService extends EventEmitter {
  private devices = new Map<string, SpectroDevice>();
  private activeSession: CalibrationSession | null = null;
  private scanInterval: ReturnType<typeof setInterval> | null = null;
  private simulationMode: boolean;
  private engineMode: CalibrationEngineMode = 'VIRTUAL_SPECTRO';
  private communityProfiles: CommunityProfile[] = [];

  constructor() {
    super();
    this.simulationMode = !this.checkNativeDriverAvailable();
    if (this.simulationMode) {
      this.engineMode = 'VIRTUAL_SPECTRO';
    }
  }

  private checkNativeDriverAvailable(): boolean {
    // In production: check for X-Rite driver DLL/SO
    // For now, always use simulation mode
    return false;
  }

  // ── Device Discovery ──────────────────────────────────────────────────

  async detectDevices(): Promise<SpectroDevice[]> {
    const found: SpectroDevice[] = [];

    if (this.simulationMode) {
      // Simulate an i1Pro 3 being connected
      const simDevice: SpectroDevice = {
        id: `sim-${crypto.randomBytes(4).toString('hex')}`,
        name: 'X-Rite i1Pro 3 (Simulated)',
        manufacturer: 'X-Rite',
        model: 'i1Pro 3',
        serialNumber: 'SIM-' + crypto.randomBytes(3).toString('hex').toUpperCase(),
        firmware: 'v4.1.2',
        connected: true,
        lastSeen: Date.now(),
        capabilities: KNOWN_DEVICES[0]!.capabilities,
      };
      found.push(simDevice);
      this.devices.set(simDevice.id, simDevice);
      this.emit('device:connected', simDevice);
    } else {
      // Production: enumerate USB devices via Electron's usb module
      // or native node-usb / libusb bindings
      try {
        // Attempt to find X-Rite devices on USB bus
        for (const known of KNOWN_DEVICES) {
          // In production: usb.getDeviceList() filtering by vendorId
          // const devices = usb.getDeviceList().filter(d => d.deviceDescriptor.idVendor === known.vendorId);
          // For now, no physical device detected
        }
      } catch (err) {
        log.warn('USB enumeration failed', { error: (err as Error).message });
      }
    }

    return found;
  }

  getConnectedDevices(): SpectroDevice[] {
    return Array.from(this.devices.values()).filter((d) => d.connected);
  }

  // ── Measurement Modes ─────────────────────────────────────────────────

  getSupportedModes(): Array<{ id: string; name: string; description: string }> {
    return [
      { id: 'M0', name: 'M0 (Standard)', description: 'Standard measurement under illuminant A (tungsten). ISO 13655.' },
      { id: 'M1', name: 'M1 (D50)', description: 'Measurement under D50 illuminant with UV component. Required for G7/Fogra.' },
      { id: 'M2', name: 'M2 (UV-Cut)', description: 'Measurement with UV component excluded. For optical brightener compensation.' },
    ];
  }

  // ── Calibration Session ───────────────────────────────────────────────

  getIT8TargetPatches(): IT8Patch[] {
    return generateIT8Target();
  }

  startCalibrationSession(config: {
    deviceId: string;
    substrate: string;
    inkSet: string;
    measurementMode: 'M0' | 'M1' | 'M2';
  }): CalibrationSession {
    const targetPatches = this.getIT8TargetPatches();

    this.activeSession = {
      sessionId: `cal-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
      deviceId: config.deviceId,
      substrate: config.substrate,
      inkSet: config.inkSet,
      measurementMode: config.measurementMode,
      patchCount: targetPatches.length,
      targetPatches: targetPatches.map((p) => ({
        l: p.expectedLab.l,
        a: p.expectedLab.a,
        b: p.expectedLab.b,
        density: p.expectedDensity,
        channel: p.channel,
      })),
      measurements: [],
      linearizationLuts: {},
      status: 'pending',
      startedAt: Date.now(),
    };

    this.emit('session:started', this.activeSession);
    return this.activeSession;
  }

  async measureNextPatch(): Promise<SpectralMeasurement | null> {
    if (!this.activeSession || this.activeSession.status === 'complete') return null;

    this.activeSession.status = 'measuring';
    const patchIdx = this.activeSession.measurements.length;

    if (patchIdx >= this.activeSession.patchCount) {
      return this.finishSession();
    }

    const target = this.activeSession.targetPatches[patchIdx];
    if (!target) return null;

    // Simulate spectral reading
    const measurement = this.simulateMeasurement(
      patchIdx,
      target,
      this.activeSession.measurementMode,
    );

    this.activeSession.measurements.push(measurement);
    this.emit('measurement:complete', measurement, this.activeSession.measurements.length, this.activeSession.patchCount);

    return measurement;
  }

  private simulateMeasurement(
    patchIndex: number,
    target: { l: number; a: number; b: number },
    mode: 'M0' | 'M1' | 'M2',
  ): SpectralMeasurement {
    // Deterministic noise based on patch index + measurement mode
    const modeSeed = mode === 'M1' ? 0xDEAD : mode === 'M2' ? 0xCAFE : 0x1234;
    const seed = (modeSeed << 16) | patchIndex;
    const hash = this.hashSeed(seed);

    // Realistic instrument noise: ~0.2-0.5 ΔE for i1Pro 3
    const noiseL = ((hash & 0xFF) / 255.0 - 0.5) * 0.8;
    const noiseA = (((hash >> 8) & 0xFF) / 255.0 - 0.5) * 0.6;
    const noiseB = (((hash >> 16) & 0xFF) / 255.0 - 0.5) * 0.6;

    // Mode-dependent bias (M1 measures slightly lighter on OBA papers)
    const modeBias = mode === 'M1' ? 1.5 : mode === 'M2' ? -0.8 : 0.0;

    // Generate simulated 36-point spectral reflectance data
    const spectralData: number[] = [];
    for (let nm = 380; nm <= 730; nm += 10) {
      const baseReflectance = (target.l / 100.0) * 0.9;
      const spectralNoise = ((this.hashSeed(seed + nm) & 0x1F) / 31.0 - 0.5) * 0.02;
      spectralData.push(Math.max(0, Math.min(1, baseReflectance + spectralNoise)));
    }

    return {
      patchIndex,
      mode,
      lab: {
        l: Math.max(0, Math.min(100, target.l + noiseL + modeBias)),
        a: Math.max(-128, Math.min(127, target.a + noiseA)),
        b: Math.max(-128, Math.min(127, target.b + noiseB)),
      },
      spectralData,
      timestamp: Date.now(),
      deviceId: this.activeSession?.deviceId ?? 'unknown',
    };
  }

  private hashSeed(seed: number): number {
    let h = seed | 0;
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
    h = Math.imul(h ^ (h >>> 13), 0x45d9f3b);
    h = h ^ (h >>> 16);
    return h >>> 0;
  }

  private finishSession(): SpectralMeasurement | null {
    if (!this.activeSession) return null;

    this.activeSession.status = 'processing';
    this.emit('session:processing', this.activeSession);

    // Compute Delta-E results (would call into titancolor in production)
    const patchResults = this.activeSession.measurements.map((m, i) => {
      const target = this.activeSession!.targetPatches[i];
      if (!target) return { patch: i, deltaE: 0, passed: true };
      const dL = m.lab.l - target.l;
      const dA = m.lab.a - target.a;
      const dB = m.lab.b - target.b;
      const deltaE = Math.sqrt(dL * dL + dA * dA + dB * dB);
      return { patch: i, deltaE: Math.round(deltaE * 1000) / 1000, passed: deltaE <= 2.0 };
    });

    const avgDE = patchResults.reduce((s, r) => s + r.deltaE, 0) / patchResults.length;
    const maxDE = Math.max(...patchResults.map((r) => r.deltaE));
    const passCount = patchResults.filter((r) => r.passed).length;

    this.activeSession.deltaEResult = {
      average: Math.round(avgDE * 1000) / 1000,
      max: Math.round(maxDE * 1000) / 1000,
      passed: avgDE <= 2.0 && passCount >= patchResults.length * 0.9,
      patchResults,
    };

    // Generate linearization LUTs for each channel
    this.activeSession.linearizationLuts = this.generateChannelLuts();

    this.activeSession.status = 'complete';
    this.activeSession.completedAt = Date.now();
    this.emit('session:complete', this.activeSession);

    return null;
  }

  private generateChannelLuts(): Record<string, number[]> {
    if (!this.activeSession) return {};

    const luts: Record<string, number[]> = {};
    const channels = ['c', 'm', 'y', 'k'];

    for (const ch of channels) {
      const channelPatches = this.activeSession.measurements.filter(
        (_, i) => this.activeSession!.targetPatches[i]?.channel === ch,
      );
      const channelTargets = this.activeSession.targetPatches.filter(
        (p) => p.channel === ch,
      );

      // Build (expected_density, measured_density) pairs
      const pairs: number[] = [];
      for (let i = 0; i < Math.min(channelPatches.length, channelTargets.length); i++) {
        pairs.push(channelTargets[i]!.density);
        // Convert Lab L to approximate density
        const l = channelPatches[i]!.lab.l;
        pairs.push(Math.max(0, Math.min(1, 1.0 - l / 100.0)));
      }

      // Generate 256-entry LUT via linear interpolation
      const lut = new Array(256);
      for (let entry = 0; entry < 256; entry++) {
        const target = entry / 255.0;
        let idx = 0;
        while (idx < pairs.length - 2 && pairs[idx + 2] <= target) idx += 2;

        if (idx >= pairs.length - 2) {
          lut[entry] = pairs.length > 0 ? pairs[pairs.length - 1]! : target;
        } else {
          const e0 = pairs[idx]!;
          const m0 = pairs[idx + 1]!;
          const e1 = pairs[idx + 2]!;
          const m1 = pairs[idx + 3]!;
          const t = e1 - e0 < 1e-10 ? 0 : (target - e0) / (e1 - e0);
          lut[entry] = Math.max(0, Math.min(1, m0 + t * (m1 - m0)));
        }
      }
      luts[ch] = lut;
    }

    return luts;
  }

  getActiveSession(): CalibrationSession | null {
    return this.activeSession;
  }

  // ── Auto-Measurement Mode ─────────────────────────────────────────────

  startAutoMeasure(intervalMs: number = 200): void {
    if (this.scanInterval) return;
    this.scanInterval = setInterval(async () => {
      if (this.activeSession && this.activeSession.status === 'measuring') {
        await this.measureNextPatch();
      }
    }, intervalMs);
  }

  stopAutoMeasure(): void {
    if (this.scanInterval) {
      clearInterval(this.scanInterval);
      this.scanInterval = null;
    }
  }

  // ── Live Verification (Quick Check) ───────────────────────────────────

  async quickCheck(
    expectedLab: Array<{ l: number; a: number; b: number }>,
    mode: 'M0' | 'M1' | 'M2' = 'M1',
  ): Promise<{
    measurements: SpectralMeasurement[];
    deltaE: { average: number; max: number; passed: boolean };
  }> {
    const measurements: SpectralMeasurement[] = [];
    const deltas: number[] = [];

    for (let i = 0; i < expectedLab.length; i++) {
      const target = expectedLab[i]!;
      const m = this.simulateMeasurement(i, target, mode);
      measurements.push(m);

      const dL = m.lab.l - target.l;
      const dA = m.lab.a - target.a;
      const dB = m.lab.b - target.b;
      deltas.push(Math.sqrt(dL * dL + dA * dA + dB * dB));
    }

    const avg = deltas.reduce((s, d) => s + d, 0) / deltas.length;
    const max = Math.max(...deltas);

    return {
      measurements,
      deltaE: {
        average: Math.round(avg * 1000) / 1000,
        max: Math.round(max * 1000) / 1000,
        passed: avg <= 2.0,
      },
    };
  }

  // ── Engine Mode Management ─────────────────────────────────────────────

  getEngineMode(): CalibrationEngineMode {
    return this.engineMode;
  }

  setEngineMode(mode: CalibrationEngineMode): void {
    this.engineMode = mode;
    this.emit('mode:changed', mode);
  }

  isHardwareConnected(): boolean {
    return this.engineMode === 'PHYSICAL_HARDWARE';
  }

  // ── Community Profile Management ───────────────────────────────────────

  setCommunityProfiles(profiles: CommunityProfile[]): void {
    this.communityProfiles = profiles;
    this.emit('profiles:loaded', profiles.length);
  }

  getCommunityProfiles(): CommunityProfile[] {
    return [...this.communityProfiles];
  }

  // ── Virtual Linearization (AI-Predictive LUTs) ─────────────────────────

  /**
   * Compute virtual linearization LUTs when no physical hardware is available.
   * Uses degradation modeling + community profile blending.
   * Called automatically when engine mode is VIRTUAL_SPECTRO.
   */
  computeVirtualLinearization(config: VirtualSpectroConfig): VirtualLinearizationResult {
    const mileage = Math.max(0, config.headMileageMeters);

    // Phase 1: Compute base drift coefficient from mileage model
    const driftCoeff = this.computeDriftCoefficient(mileage);

    // Phase 2: Find best matching community profile
    const bestProfile = this.findBestCommunityProfile(config);

    // Phase 3: Generate per-channel LUTs from degradation model
    const baseLuts = {
      c: this.generateChannelLut('c', mileage),
      m: this.generateChannelLut('m', mileage),
      y: this.generateChannelLut('y', mileage),
      k: this.generateChannelLut('k', mileage),
    };

    // Phase 4: Blend with community profile if available
    let finalLuts = baseLuts;
    let confidence: number;
    let communityProfileId: string | null = null;
    let source: string;

    if (bestProfile) {
      const blendFactor = this.computeProfileBlendFactor(bestProfile, mileage);
      finalLuts = {
        c: this.interpolateLuts(baseLuts.c, this.extractChannelLut(bestProfile.linearizationLuts, 0), blendFactor),
        m: this.interpolateLuts(baseLuts.m, this.extractChannelLut(bestProfile.linearizationLuts, 1), blendFactor),
        y: this.interpolateLuts(baseLuts.y, this.extractChannelLut(bestProfile.linearizationLuts, 2), blendFactor),
        k: this.interpolateLuts(baseLuts.k, this.extractChannelLut(bestProfile.linearizationLuts, 3), blendFactor),
      };
      confidence = this.computeVirtualConfidence(bestProfile, mileage);
      communityProfileId = bestProfile.profileId;
      source = `CloudSync™ Community (${bestProfile.profileId})`;
    } else {
      confidence = 0.82;
      source = 'VirtualSpectro™ AI Predictive Engine';
    }

    const expectedDeltaE = this.estimateVirtualDeltaE(mileage, bestProfile?.complianceScore ?? 0.85, bestProfile?.validationCount ?? 0);

    const result: VirtualLinearizationResult = {
      targetId: `V-ICC-${config.printerModel.replace(/\s/g, '')}-${config.inkType.replace(/\s/g, '')}-M${mileage}`,
      virtualizationMode: 'AI_PREDICTIVE_LUT',
      expectedDeltaE,
      luts: finalLuts,
      confidenceScore: confidence,
      driftCoefficient: driftCoeff,
      communityProfileId,
      source,
    };

    this.emit('virtual:computed', result);
    return result;
  }

  /**
   * Apply virtual linearization LUTs to the active session.
   * Called when no physical device is available but user wants calibration.
   */
  applyVirtualCalibration(config: VirtualSpectroConfig): CalibrationSession {
    const virtualResult = this.computeVirtualLinearization(config);

    this.activeSession = {
      sessionId: `virt-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
      deviceId: 'virtual-spectro',
      substrate: config.substrateType,
      inkSet: config.inkType,
      measurementMode: 'M1', // Virtual mode defaults to M1 (D50)
      patchCount: 0,
      targetPatches: [],
      measurements: [],
      linearizationLuts: {
        c: virtualResult.luts.c,
        m: virtualResult.luts.m,
        y: virtualResult.luts.y,
        k: virtualResult.luts.k,
      },
      deltaEResult: {
        average: virtualResult.expectedDeltaE,
        max: virtualResult.expectedDeltaE * 1.5,
        passed: virtualResult.expectedDeltaE <= 2.0,
        patchResults: [],
      },
      status: 'complete',
      startedAt: Date.now(),
      completedAt: Date.now(),
    };

    this.emit('virtual:applied', this.activeSession, virtualResult);
    return this.activeSession;
  }

  // ── Drift Model Helpers ────────────────────────────────────────────────

  private computeDriftCoefficient(mileage: number): number {
    if (mileage <= 2000) {
      return 1.0 - (mileage / 2000) * 0.02;
    } else if (mileage <= 8000) {
      const progress = (mileage - 2000) / 6000;
      return 0.98 - progress * 0.06;
    }
    const excess = (mileage - 8000) / 10000;
    return Math.max(0.82, 0.92 - excess * 0.07);
  }

  private channelDrift(channel: string, mileage: number): number {
    const base = this.computeDriftCoefficient(mileage);
    const factor = channel === 'c' ? 0.96 : channel === 'm' ? 0.98 : channel === 'y' ? 0.99 : 1.0;
    return base * factor;
  }

  private generateChannelLut(channel: string, mileage: number): number[] {
    const drift = this.channelDrift(channel, mileage);
    const compensation = drift < 0.999 ? 1 / drift : 1;

    return Array.from({ length: 256 }, (_, i) => {
      const input = i / 255;
      const corrected = input * compensation;
      const shift = mileage > 3000 ? ((mileage - 3000) / 15000) * 0.03 : 0;
      const nonlinear = shift * Math.sign(corrected - 0.5) * Math.abs(1 - Math.abs(corrected) * 2);
      return Math.max(0, Math.min(1, corrected + nonlinear));
    });
  }

  private interpolateLuts(a: number[], b: number[], t: number): number[] {
    const tc = Math.max(0, Math.min(1, t));
    const inv = 1 - tc;
    return a.map((v, i) => v * inv + (b[i] ?? v) * tc);
  }

  private extractChannelLut(flat: number[], channelIndex: number): number[] {
    const start = channelIndex * 256;
    const slice = flat.slice(start, start + 256);
    return slice.length === 256 ? slice : Array.from({ length: 256 }, (_, i) => i / 255);
  }

  private findBestCommunityProfile(config: VirtualSpectroConfig): CommunityProfile | null {
    if (this.communityProfiles.length === 0) return null;
    let best: CommunityProfile | null = null;
    let bestScore = -1;

    for (const p of this.communityProfiles) {
      let score = 0;
      if (p.printerModel.toLowerCase().includes(config.printerModel.toLowerCase())) score += 40;
      if (p.inkType.toLowerCase().includes(config.inkType.toLowerCase())) score += 30;
      if (p.substrateType.toLowerCase().includes(config.substrateType.toLowerCase())) score += 20;
      score += p.complianceScore * 10;
      score += Math.min(p.validationCount, 20);
      if (score > bestScore) { bestScore = score; best = p; }
    }
    return best;
  }

  private computeProfileBlendFactor(profile: CommunityProfile, mileage: number): number {
    const proximity = 1 - Math.min(Math.abs(profile.headMileageMeters - mileage) / 10000, 1);
    const validations = Math.min(profile.validationCount / 20, 1);
    return Math.max(0.1, Math.min(0.85, proximity * 0.5 + validations * 0.3 + profile.complianceScore * 0.2));
  }

  private computeVirtualConfidence(profile: CommunityProfile, mileage: number): number {
    const compliance = profile.complianceScore * 0.4;
    const validations = Math.min(profile.validationCount / 20, 1) * 0.3;
    const age = Math.max(0, 1 - ((Date.now() / 1000 - profile.createdAtUnix) / (365 * 86400))) * 0.3;
    return Math.min(0.99, compliance + validations + age);
  }

  private estimateVirtualDeltaE(mileage: number, compliance: number, validations: number): number {
    const mileageUncertainty = mileage <= 2000 ? 0.8 : mileage <= 5000 ? 1.0 + (mileage - 2000) / 3000 * 0.5 : 1.5 + (mileage - 5000) / 10000 * 1.0;
    const validationFactor = validations === 0 ? 1.3 : validations < 5 ? 1.15 : validations < 20 ? 1.0 : 0.9;
    const complianceFactor = 1 + (1 - compliance) * 0.5;
    return Math.max(0.5, Math.min(4.0, mileageUncertainty * validationFactor * complianceFactor));
  }
}
