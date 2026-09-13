import type { DeviceStatusResponse } from '@titan/networking';
import type { DeviceSyncClient } from '@titan/networking';
import {
  DeviceHealthPipeline,
  type HealthMathEngine,
} from './device-health-pipeline.js';
import { HealthStore } from './health-store.js';

function sensorDevice(overrides: Partial<DeviceStatusResponse> = {}): DeviceStatusResponse {
  return {
    deviceId: 'dev-1',
    brand: 'Roland',
    model: 'VG2-640',
    portAddress: '192.168.1.10:9100',
    connectionType: 2,
    isConnected: true,
    isListening: true,
    baudRate: 0,
    state: 3,
    inkLevels: [],
    currentJobId: '',
    jobProgress: 0,
    errorCodes: [],
    lastSeenAt: 1700000000000,
    sensorTelemetry: {
      temperatureCelsius: 32,
      voltageVolts: 28,
      vibrationRms: 0.1,
      dutyCycle: 0.4,
      motorLoad: 0.2,
      carriageVelocityMms: 6500,
      sampledAt: 1700000000000,
    },
    ...overrides,
  } as DeviceStatusResponse;
}

describe('DeviceHealthPipeline', () => {
  function setup() {
    const math = {
      estimateHealthIndex: jest.fn(() => 90),
      piezoPulseFatigueIndex: jest.fn(() => ({
        healthIndex: 80,
        fatigueExponent: 0.42,
        pulseRatio: 0.05,
      })),
      thermalShockAccumulator: jest.fn(() => ({
        accumulator: 3,
        maxRateCPerMin: 1.5,
        stressIndex: 15,
      })),
      driveVoltageOffset: jest.fn(() => ({
        offsetV: 4,
        driveVoltageV: 32,
        updatedVelocityMS: 6.5,
      })),
      predictRemainingLife: jest.fn(() => ({
        remainingHours: 2500,
        optimisticHours: 2800,
        pessimisticHours: 1800,
        confidence: 0.8,
        failureProbability30d: 3.5,
        slopePerHour: -0.004,
        trend: 'degrading',
      })),
    } satisfies HealthMathEngine;

    const store = new HealthStore(':memory:');
    let handlers: { onDevice: (d: DeviceStatusResponse) => void; onError?: () => void; onEnd?: () => void } | undefined;
    const cancel = jest.fn();
    const client = {
      streamConnectedDevices: jest.fn((_req: unknown, h: typeof handlers) => {
        handlers = h;
        return cancel;
      }),
      dispose: jest.fn(),
    } as unknown as DeviceSyncClient;

    const pipeline = new DeviceHealthPipeline({ store, client, math });
    return { math, store, cancel, pipeline, getHandlers: () => handlers! };
  }

  it('computes physics models and persists observation + RUL forecast', () => {
    const { math, store, cancel, pipeline, getHandlers } = setup();
    const events: unknown[] = [];
    const forecasts: unknown[] = [];
    pipeline.on('health-event', (e) => events.push(e));
    pipeline.on('rul-forecast', (f) => forecasts.push(f));

    pipeline.start();
    getHandlers().onDevice(sensorDevice());

    expect(math.estimateHealthIndex).toHaveBeenCalledTimes(1);
    const sampleArg = (math.estimateHealthIndex as jest.Mock).mock.calls[0]![0].samples[0];
    expect(sampleArg).toMatchObject({
      temperatureC: 32,
      voltageV: 28,
      vibrationMmS: 0.1,
      dutyCyclePct: 40,
    });

    expect(math.piezoPulseFatigueIndex).toHaveBeenCalledWith(
      'eco-solvent', expect.any(Number), expect.any(Number), 28, 100,
    );
    expect(math.driveVoltageOffset).toHaveBeenCalledWith(0.8, 6.5, 6.5);
    expect(math.thermalShockAccumulator).toHaveBeenCalled();
    expect(math.predictRemainingLife).toHaveBeenCalledTimes(1);

    const history = store.getHistory('dev-1');
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      deviceId: 'dev-1',
      component: 'Print Head',
      healthIndex: 80,
      piezoFatigue: 0.42,
      thermalShock: 3,
      driveVoltageOffset: 4,
    });

    const forecastRows = store.getForecastHistory('dev-1', 'Print Head');
    expect(forecastRows).toHaveLength(1);
    expect(forecastRows[0]!.rulHours).toBeCloseTo(2500, 5);

    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ deviceId: 'dev-1', healthIndex: 80, headFamily: 'eco-solvent' });
    expect(forecasts).toHaveLength(1);
    expect(forecasts[0]).toMatchObject({ deviceId: 'dev-1', rulHours: 2500 });

    pipeline.stop();
    expect(cancel).toHaveBeenCalled();
  });

  it('resolves head family from model and converts mm/s to m/s', () => {
    const { math, pipeline, getHandlers } = setup();
    pipeline.start();

    getHandlers().onDevice(sensorDevice({ deviceId: 'dev-hp', brand: 'HP', model: 'Latex 700W' }));
    getHandlers().onDevice(sensorDevice({ deviceId: 'dev-xp', brand: 'Hoson', model: 'XP600' }));

    expect((math.piezoPulseFatigueIndex as jest.Mock).mock.calls[0][0]).toBe('latex');
    expect((math.piezoPulseFatigueIndex as jest.Mock).mock.calls[1][0]).toBe('uv');

    const elasticities = (math.driveVoltageOffset as jest.Mock).mock.calls.map((c) => c[0]);
    expect(elasticities.every((e) => e === 0.8)).toBe(true);

    pipeline.stop();
  });

  it('skips devices without live sensor telemetry', () => {
    const { math, store, pipeline, getHandlers } = setup();
    pipeline.start();

    const quiet = sensorDevice({ deviceId: 'dev-quiet' });
    delete quiet.sensorTelemetry;
    getHandlers().onDevice(quiet);

    expect(math.estimateHealthIndex).not.toHaveBeenCalled();
    expect(store.count()).toBe(0);

    pipeline.stop();
  });

  it('restores per-device history from the store on construction', () => {
    const { store, pipeline } = setup();
    store.recordObservation({
      deviceId: 'dev-1',
      component: 'Print Head',
      healthIndex: 85,
      piezoFatigue: 0.2,
      thermalShock: 6,
      driveVoltageOffset: 2,
      sampledAt: 1700000000000,
    });
    const restored = new DeviceHealthPipeline({ store, client: {} as DeviceSyncClient, math: {
      estimateHealthIndex: jest.fn(),
      piezoPulseFatigueIndex: jest.fn(),
      thermalShockAccumulator: jest.fn(() => ({ accumulator: 0, maxRateCPerMin: 0, stressIndex: 0 })),
      driveVoltageOffset: jest.fn(() => ({ offsetV: 0, driveVoltageV: 28, updatedVelocityMS: 6.5 })),
      predictRemainingLife: jest.fn(() => ({
        remainingHours: 100, optimisticHours: 120, pessimisticHours: 80, confidence: 0.5,
        failureProbability30d: 10, slopePerHour: -0.1, trend: 'degrading',
      })),
    } });
    expect(restored.getLatest().get('dev-1')?.thermalShock).toBeCloseTo(6, 5);
    expect(pipeline.isRunning()).toBe(false);
  });
});