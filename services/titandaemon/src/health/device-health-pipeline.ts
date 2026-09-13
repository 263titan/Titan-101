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
import { HealthStore, type StoredHealthObservation, type StoredRulForecast } from './health-store.js';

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
  operatingHours: number;
  sampledAt: number;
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
}

const REFERENCE_TEMPERATURE_C = 25;
const TARGET_VELOCITY_MS = 6.5;
const PULSE_RATE_HZ = 8000;
const HISTORY_LIMIT = 90;
const THERMAL_WINDOW_SIZE = 24;
const RESTART_DELAY_MS = 5000;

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
  private readonly trackers = new Map<string, DeviceTracker>();
  private cancelStream: (() => void) | undefined;
  private restartTimer: ReturnType<typeof setTimeout> | undefined;
  private running = false;

  constructor(options: DeviceHealthPipelineOptions = {}) {
    super();
    this.store = options.store ?? new HealthStore(options.dbPath);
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

    tracker.history.push({ operatingHours: tracker.operatingHours, health: healthIndex });
    if (tracker.history.length > HISTORY_LIMIT) {
      tracker.history.shift();
    }
    const rul = this.math.predictRemainingLife(tracker.history);

    this.store.recordObservation({
      deviceId: tracker.deviceId,
      component: 'Print Head',
      healthIndex,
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
      healthIndex,
      piezoFatigue: piezo,
      thermalShock: shock,
      voltage,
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
      });
      this.restoreTracker(this.trackers.get(deviceId)!);
    }
  }
}