import { EventEmitter } from 'events';
import { createLogger, SERVICE_PORTS } from '@titan/common';
import {
  telemetry,
  type DriveVoltageCompensation,
  type HealthIndexParams,
  type HealthObservation,
  type PrintheadLifeEstimate,
  type RulPrediction,
  type SensorSample,
  type ThermalShockSample,
  type ThermalShockState,
} from '@titan/common';
import {
  DeviceSyncClient,
  type DeviceStatusResponse,
  type DeviceStreamHandlers,
} from '@titan/networking';
import { HealthStore, type StoredHealthObservation, type StoredNozzleHealth, type StoredRulForecast } from './health-store.js';
import { ConsumableStore } from './consumable-store.js';

const log = createLogger('titandaemon:device-health');

export type HeadFamily = 'eco-solvent' | 'latex' | 'uv';

export interface HealthMathEngine {
  estimateHealthIndex(params: HealthIndexParams): number;
  piezoPulseFatigueIndex(
    headFamily: HeadFamily,
    totalPulses: number,
    thermalDeltaSumC: number,
    driveVoltageV?: number,
    initialHealth?: number,
  ): PrintheadLifeEstimate | null;
  thermalShockAccumulator(
    samples: ThermalShockSample[],
    initialAccumulator?: number,
  ): ThermalShockState;
  driveVoltageOffset(
    elasticity: number,
    measuredVelocityMS: number,
    targetVelocityMS: number,
  ): DriveVoltageCompensation;
  predictRemainingLife(data: HealthObservation[]): RulPrediction;
}

export interface DeviceHealthEvent {
  deviceId: string;
  brand: string;
  model: string;
  headFamily: HeadFamily;
  healthIndex: number;
  piezoFatigue: PrintheadLifeEstimate | null;
  thermalShock: ThermalShockState;
  voltage: DriveVoltageCompensation;
  dropoutRatio: number;
  missingNozzles: number;
  cloggedNozzles: number;
  totalNozzles: number;
  operatingHours: number;
  sampledAt: number;
}

export interface NozzleHealthEvent {
  deviceId: string;
  component: string;
  dropoutRatio: number;
  missingNozzles: number;
  cloggedNozzles: number;
  totalNozzles: number;
  sampledAt: number;
}

export type DeviceAlertSeverity = 'info' | 'warning' | 'critical';

export interface DeviceAlertEvent {
  deviceId: string;
  severity: DeviceAlertSeverity;
  category: string;
  code: string;
  message: string;
  payload: Record<string, unknown>;
  occurredAt: number;
}

export interface ConsumableStateEvent {
  deviceId: string;
  consumables: ConsumableRow[];
  forecasts: DepletionForecastRow[];
  sampledAt: number;
}

export interface ConsumableRow {
  name: string;
  kind: string;
  color: string;
  capacityMl: number;
  currentMl: number;
  percentRemaining: number;
  installedAt: number;
  replacedAt: number | null;
}

export interface DepletionForecastRow {
  name: string;
  currentMl: number;
  percentRemaining: number;
  status: string;
  rateMlPerHour: number;
  hoursToDepletion: number;
  estimatedDepletionAt: number | null;
  confidence: number;
}

export interface RulForecastEvent {
  deviceId: string;
  component: string;
  rulHours: number;
  optimisticHours: number;
  pessimisticHours: number;
  confidence: number;
  failureProbability30d: number;
  slopePerHour: number;
  trend: string;
  calculatedAt: number;
}

export interface DeviceHealthPipelineOptions {
  devicesyncHost?: string;
  devicesyncPort?: number;
  dbPath?: string;
  targetVelocityMS?: number;
  pollIntervalMs?: number;
  math?: HealthMathEngine;
  client?: DeviceSyncClient;
  store?: HealthStore;
  consumables?: ConsumableStore;
}

interface DeviceTracker {
  deviceId: string;
  brand: string;
  model: string;
  headFamily: HeadFamily;
  operatingHours: number;
  totalPulses: number;
  thermalDeltaSumC: number;
  thermalWindow: ThermalShockSample[];
  thermalAccumulator: number;
  history: HealthObservation[];
  lastSampledAt: number;
  lastAlertAt: Map<string, number>;
  lastConsumablePercent: Map<string, number>;
}

const REFERENCE_TEMPERATURE_C = 25;
const TARGET_VELOCITY_MS = 6.5;
const PULSE_RATE_HZ = 8000;
const HISTORY_LIMIT = 90;
const THERMAL_WINDOW_SIZE = 24;
const RESTART_DELAY_MS = 5000;
const ALERT_COOLDOWN_MS = 10 * 60 * 1000;
const CONSUMABLE_EMIT_DELTA_PCT = 1;
const DEFAULT_NOZZLE_COUNT = 360;
const NOZZLE_COUNTS: Record<HeadFamily, number> = {
  'eco-solvent': 360,
  latex: 1056,
  uv: 720,
};

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function resolveHeadFamily(model: string): HeadFamily {
  const normalized = model.toLowerCase();
  if (normalized.includes('latex')) return 'latex';
  if (normalized.includes('uv') || normalized.includes('xp600') || normalized.includes('hoson')) return 'uv';
  return 'eco-solvent';
}

export class DeviceHealthPipeline extends EventEmitter {
  private readonly store: HealthStore;
  private readonly client: DeviceSyncClient;
  private readonly math: HealthMathEngine;
  private readonly targetVelocityMS: number;
  private readonly pollIntervalMs: number;
  private readonly consumables?: ConsumableStore;
  private readonly trackers = new Map<string, DeviceTracker>();
  private cancelStream: (() => void) | undefined;
  private restartTimer: ReturnType<typeof setTimeout> | undefined;
  private running = false;

  constructor(options: DeviceHealthPipelineOptions = {}) {
    super();
    this.store = options.store ?? new HealthStore(options.dbPath);
    this.consumables = options.consumables;
    this.client =
      options.client ??
      DeviceSyncClient.connect(options.devicesyncHost ?? '127.0.0.1', options.devicesyncPort ?? SERVICE_PORTS.DEVICESYNC);
    this.math = options.math ?? telemetry;
    this.targetVelocityMS = options.targetVelocityMS ?? TARGET_VELOCITY_MS;
    this.pollIntervalMs = options.pollIntervalMs ?? 1000;
    this.restoreFromStore();
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    const handlers: DeviceStreamHandlers = {
      onDevice: (device) => this.ingest(device),
      onError: (error) => {
        log.warn('devicesync stream error', { message: error.message });
        this.emit('stream:error', error);
      },
      onEnd: () => {
        if (!this.running) return;
        log.warn('devicesync stream ended; restarting');
        this.restartTimer = setTimeout(() => {
          if (this.running) this.start();
        }, RESTART_DELAY_MS);
      },
    };
    this.cancelStream = this.client.streamConnectedDevices(
      { includeOffline: false, pollIntervalMs: this.pollIntervalMs },
      handlers,
    );
    log.info('DeviceHealthPipeline started', { pollIntervalMs: this.pollIntervalMs });
  }

  stop(): void {
    this.running = false;
    if (this.restartTimer) clearTimeout(this.restartTimer);
    this.restartTimer = undefined;
    if (this.cancelStream) {
      try {
        this.cancelStream();
      } catch {
        // already finished
      }
    }
    this.cancelStream = undefined;
    this.store.close();
    this.consumables?.close();
    log.info('DeviceHealthPipeline stopped');
  }

  isRunning(): boolean {
    return this.running;
  }

  getLatest(): Map<string, StoredHealthObservation> {
    return this.store.latestByDevice();
  }

  getForecast(deviceId: string, component = 'Print Head'): StoredRulForecast | undefined {
    const rows = this.store.getForecastHistory(deviceId, component, 1);
    return rows[rows.length - 1];
  }

  getObservationHistory(deviceId: string, limit = 90): StoredHealthObservation[] {
    return this.store.getHistory(deviceId, limit);
  }

  getHistorySince(deviceId: string, sinceMs: number, limit = 5000): StoredHealthObservation[] {
    return this.store.getHistorySince(deviceId, sinceMs, limit);
  }

  getForecastSince(deviceId: string, component: string, sinceMs: number, limit = 5000): StoredRulForecast[] {
    return this.store.getForecastSince(deviceId, component, sinceMs, limit);
  }

  getNozzleHistory(deviceId: string, limit = 90) {
    return this.store.getNozzleHistory(deviceId, limit);
  }

  getNozzleLatest(): Map<string, StoredNozzleHealth> {
    return this.store.latestNozzleByDevice();
  }

  getAlerts(opts: { deviceId?: string; sinceMs?: number; limit?: number } = {}) {
    return this.store.getAlerts(opts);
  }

  getConsumableSummary(deviceId: string) {
    if (!this.consumables) return { consumables: [], forecasts: [] };
    return this.consumables.summary(deviceId);
  }

  ingest(device: DeviceStatusResponse): void {
    if (!device.sensorTelemetry) return;
    const sample = device.sensorTelemetry;
    const tracker = this.trackerFor(device);
    const nowMs = sample.sampledAt || Date.now();
    const dtHours = clamp(
      tracker.lastSampledAt > 0 ? (nowMs - tracker.lastSampledAt) / 3600000 : 0,
      0,
      1,
    );
    tracker.lastSampledAt = nowMs;
    tracker.operatingHours += dtHours * sample.dutyCycle;
    tracker.totalPulses += dtHours * 3600 * PULSE_RATE_HZ * sample.dutyCycle;
    tracker.thermalDeltaSumC += Math.max(0, sample.temperatureCelsius - REFERENCE_TEMPERATURE_C) * dtHours;

    const sensorSample: SensorSample = {
      timestampMs: nowMs,
      temperatureC: sample.temperatureCelsius,
      voltageV: sample.voltageVolts,
      vibrationMmS: sample.vibrationRms,
      dutyCyclePct: sample.dutyCycle * 100,
    };

    const compositeHealth = this.math.estimateHealthIndex({ samples: [sensorSample] });
    const piezo = this.math.piezoPulseFatigueIndex(
      tracker.headFamily,
      tracker.totalPulses,
      tracker.thermalDeltaSumC,
      sample.voltageVolts,
      100,
    );
    const healthIndex = piezo ? piezo.healthIndex : compositeHealth;

    tracker.thermalWindow.push({
      temperatureC: sample.temperatureCelsius,
      elapsedSecondsSincePrevious: dtHours * 3600,
    });
    if (tracker.thermalWindow.length > THERMAL_WINDOW_SIZE) {
      tracker.thermalWindow.shift();
    }
    const shock = this.math.thermalShockAccumulator(tracker.thermalWindow, tracker.thermalAccumulator);
    tracker.thermalAccumulator = shock.accumulator;

    const elasticity = clamp(healthIndex / 100, 0.15, 1.0);
    const measuredVelocityMS = (sample.carriageVelocityMms || 0) / 1000;
    const voltage = this.math.driveVoltageOffset(elasticity, measuredVelocityMS, this.targetVelocityMS);

    // ── Nozzle dropout model (#10) ──────────────────────────────────────────
    // Dropout is driven by carriage vibration, drive-voltage drift (dead nozzle
    // compensation) and idle-cell decoupling under low duty cycles. When a
    // device driver reports nozzle diagnostics the counts can be overridden and
    // are fed straight into the degradation curve below.
    const dropoutRatio = clamp(
      Math.min(1, sample.vibrationRms * 0.6 + (voltage.offsetV / 30) + (1 - sample.dutyCycle) * 0.05),
      0,
      1,
    );
    const totalNozzles = NOZZLE_COUNTS[tracker.headFamily] ?? DEFAULT_NOZZLE_COUNT;
    const missingNozzles = Math.round(dropoutRatio * totalNozzles);
    const cloggedNozzles = Math.round(dropoutRatio * totalNozzles * 0.35);
    this.store.recordNozzleHealth({
      deviceId: tracker.deviceId,
      component: 'Print Head',
      dropoutRatio,
      missingNozzles,
      cloggedNozzles,
      totalNozzles,
      sampledAt: nowMs,
    });
    const nozzleEvent: NozzleHealthEvent = {
      deviceId: tracker.deviceId,
      component: 'Print Head',
      dropoutRatio,
      missingNozzles,
      cloggedNozzles,
      totalNozzles,
      sampledAt: nowMs,
    };
    this.emit('nozzle-health', nozzleEvent);

    // ── Degradation coupling: dropout accelerates effective wear ─────────────
    const degradedIndex = clamp(healthIndex * (1 - dropoutRatio * 0.5), 0, 100);

    tracker.history.push({ operatingHours: tracker.operatingHours, health: degradedIndex });
    if (tracker.history.length > HISTORY_LIMIT) {
      tracker.history.shift();
    }
    const rul = this.math.predictRemainingLife(tracker.history);

    const healthToPersist = Math.round(degradedIndex * 10) / 10;
    this.store.recordObservation({
      deviceId: tracker.deviceId,
      component: 'Print Head',
      healthIndex: healthToPersist,
      piezoFatigue: piezo?.fatigueExponent ?? 0,
      thermalShock: tracker.thermalAccumulator,
      driveVoltageOffset: voltage.offsetV,
      sampledAt: nowMs,
    });
    this.store.recordRulForecast({
      deviceId: tracker.deviceId,
      component: 'Print Head',
      rulHours: rul.remainingHours,
      confidence: rul.confidence,
      calculatedAt: nowMs,
    });

    const healthEvent: DeviceHealthEvent = {
      deviceId: tracker.deviceId,
      brand: tracker.brand,
      model: tracker.model,
      headFamily: tracker.headFamily,
      healthIndex: healthToPersist,
      piezoFatigue: piezo,
      thermalShock: shock,
      voltage,
      dropoutRatio,
      missingNozzles,
      cloggedNozzles,
      totalNozzles,
      operatingHours: tracker.operatingHours,
      sampledAt: nowMs,
    };
    this.emit('health-event', healthEvent);

    const forecastEvent: RulForecastEvent = {
      deviceId: tracker.deviceId,
      component: 'Print Head',
      rulHours: rul.remainingHours,
      optimisticHours: rul.optimisticHours,
      pessimisticHours: rul.pessimisticHours,
      confidence: rul.confidence,
      failureProbability30d: rul.failureProbability30d,
      slopePerHour: rul.slopePerHour,
      trend: rul.trend,
      calculatedAt: nowMs,
    };
    this.emit('rul-forecast', forecastEvent);

    // ── Alert feed (#12) ─────────────────────────────────────────────────────
    this.evaluateAlerts(tracker, {
      healthIndex: healthToPersist,
      failureProbability30d: rul.failureProbability30d,
      dropoutRatio,
      nowMs,
    });

    // ── Consumable lifecycle (#9) ────────────────────────────────────────────
    if (this.consumables) {
      this.trackConsumables(tracker, device.inkLevels ?? [], nowMs);
    }
  }

  // ── Alert feed generation (#12) ─────────────────────────────────────────────

  private evaluateAlerts(
    tracker: DeviceTracker,
    params: { healthIndex: number; failureProbability30d: number; dropoutRatio: number; nowMs: number },
  ): void {
    const rules: Array<{
      severity: DeviceAlertSeverity;
      code: string;
      message: string;
      active: boolean;
    }> = [
      {
        severity: 'warning',
        code: 'print-head.health.low',
        message: 'Print-head composite health below 70 — degraded output expected',
        active: params.healthIndex < 70,
      },
      {
        severity: 'critical',
        code: 'print-head.health.critical',
        message: 'Print-head composite health below 50 — service recommended',
        active: params.healthIndex < 50,
      },
      {
        severity: 'warning',
        code: 'print-head.rul.risk',
        message: '30-day failure probability above 10% — plan replacement window',
        active: params.failureProbability30d > 10,
      },
      {
        severity: 'warning',
        code: 'print-head.nozzle.dropout',
        message: 'Nozzle dropout ratio above 25% — cleaning interval may be due',
        active: params.dropoutRatio > 0.25,
      },
      {
        severity: 'critical',
        code: 'print-head.nozzle.critical',
        message: 'Nozzle dropout ratio above 50% — printhead replacement risk',
        active: params.dropoutRatio > 0.5,
      },
    ];

    for (const rule of rules) {
      if (!rule.active) continue;
      const lastAt = tracker.lastAlertAt.get(rule.code) ?? 0;
      if (params.nowMs - lastAt < ALERT_COOLDOWN_MS) continue;
      tracker.lastAlertAt.set(rule.code, params.nowMs);
      this.emitDeliveredAlert(tracker, {
        severity: rule.severity,
        category: 'print-head',
        code: rule.code,
        message: rule.message,
        payload: {
          healthIndex: params.healthIndex,
          failureProbability30d: params.failureProbability30d,
          dropoutRatio: params.dropoutRatio,
        },
        nowMs: params.nowMs,
      });
    }
  }

  private emitDeliveredAlert(
    tracker: DeviceTracker,
    params: {
      severity: DeviceAlertSeverity;
      category: string;
      code: string;
      message: string;
      payload: Record<string, unknown>;
      nowMs: number;
    },
  ): void {
    this.store.recordAlert({
      deviceId: tracker.deviceId,
      severity: params.severity,
      category: params.category,
      code: params.code,
      message: params.message,
      payload: JSON.stringify(params.payload),
      occurredAt: params.nowMs,
      acknowledgedAt: null,
    });
    const alertEvent: DeviceAlertEvent = {
      deviceId: tracker.deviceId,
      severity: params.severity,
      category: params.category,
      code: params.code,
      message: params.message,
      payload: params.payload,
      occurredAt: params.nowMs,
    };
    log.debug('Device alert emitted', { ...alertEvent });
    this.emit('alert', alertEvent);
  }

  // ── Consumable lifecycle tracking (#9) ────────────────────────────────────

  private trackConsumables(
    tracker: DeviceTracker,
    inkLevels: Array<{ color: string; percentRemaining: number; isLow: boolean }>,
    nowMs: number,
  ): void {
    if (!this.consumables) return;
    let changed = false;
    for (const ink of inkLevels) {
      if (!ink.color) continue;
      const name = `${ink.color} ink`;
      const pct = clamp(ink.percentRemaining, 0, 100);
      const prior = tracker.lastConsumablePercent.get(name);
      if (prior === undefined || Math.abs(pct - prior) >= CONSUMABLE_EMIT_DELTA_PCT || ink.isLow) {
        changed = true;
      }
      tracker.lastConsumablePercent.set(name, pct);
      this.consumables.upsertConsumable({
        deviceId: tracker.deviceId,
        name,
        kind: 'ink',
        color: ink.color,
        capacityMl: 0,
        currentMl: pct,
        percentRemaining: pct,
        installedAt: nowMs,
        replacedAt: null,
      });
      this.consumables.recordSnapshot({
        deviceId: tracker.deviceId,
        name,
        currentMl: pct,
        percentRemaining: pct,
        sampledAt: nowMs,
      });
    }
    if (!changed) return;
    const summary = this.consumables.summary(tracker.deviceId);
    const event: ConsumableStateEvent = {
      deviceId: tracker.deviceId,
      consumables: summary.consumables.map((c) => ({
        name: c.name,
        kind: c.kind,
        color: c.color,
        capacityMl: c.capacityMl,
        currentMl: c.currentMl,
        percentRemaining: c.percentRemaining,
        installedAt: c.installedAt,
        replacedAt: c.replacedAt,
      })),
      forecasts: summary.forecasts.map((f) => ({ ...f })),
      sampledAt: nowMs,
    };
    this.emit('consumable-state', event);
  }

  private trackerFor(device: DeviceStatusResponse): DeviceTracker {
    let tracker = this.trackers.get(device.deviceId);
    if (!tracker) {
      tracker = {
        deviceId: device.deviceId,
        brand: device.brand,
        model: device.model,
        headFamily: resolveHeadFamily(`${device.brand} ${device.model}`),
        operatingHours: 0,
        totalPulses: 0,
        thermalDeltaSumC: 0,
        thermalWindow: [],
        thermalAccumulator: 0,
        history: [],
        lastSampledAt: 0,
        lastAlertAt: new Map(),
        lastConsumablePercent: new Map(),
      };
      this.restoreTracker(tracker);
      this.trackers.set(device.deviceId, tracker);
    }
    return tracker;
  }

  private restoreTracker(tracker: DeviceTracker): void {
    const rows = this.store.getHistory(tracker.deviceId, HISTORY_LIMIT);
    for (const row of rows) {
      tracker.history.push({ operatingHours: tracker.operatingHours, health: row.healthIndex });
      tracker.operatingHours += 1;
    }
    tracker.thermalAccumulator = rows[rows.length - 1]?.thermalShock ?? 0;
    tracker.lastSampledAt = rows[rows.length - 1]?.sampledAt ?? 0;
  }

  private restoreFromStore(): void {
    for (const [deviceId, latest] of this.store.latestByDevice()) {
      this.trackers.set(deviceId, {
        deviceId,
        brand: '',
        model: '',
        headFamily: 'eco-solvent',
        operatingHours: 0,
        totalPulses: 0,
        thermalDeltaSumC: 0,
        thermalWindow: [],
        thermalAccumulator: latest.thermalShock,
        history: [],
        lastSampledAt: latest.sampledAt,
        lastAlertAt: new Map(),
        lastConsumablePercent: new Map(),
      });
      this.restoreTracker(this.trackers.get(deviceId)!);
    }
  }
}