import os from 'os';
import path from 'path';
import fs from 'fs';
import { HealthStore } from './health-store.js';

describe('HealthStore', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'titan-health-'));
  const dbPath = path.join(dir, 'health.db');
  const store = new HealthStore(dbPath);

  afterAll(() => {
    store.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('records and reads a health observation', () => {
    const id = store.recordObservation({
      deviceId: 'dev-1',
      component: 'Print Head',
      healthIndex: 88.5,
      piezoFatigue: 0.31,
      thermalShock: 4.2,
      driveVoltageOffset: 1.8,
      sampledAt: 1700000000000,
    });
    expect(id).toBeGreaterThan(0);

    const history = store.getHistory('dev-1');
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      deviceId: 'dev-1',
      component: 'Print Head',
      healthIndex: 88.5,
      piezoFatigue: 0.31,
      thermalShock: 4.2,
      driveVoltageOffset: 1.8,
      sampledAt: 1700000000000,
    });
  });

  it('returns observations oldest-first and caps the limit', () => {
    for (let i = 0; i < 5; i++) {
      store.recordObservation({
        deviceId: 'dev-2',
        component: 'Print Head',
        healthIndex: 90 - i,
        piezoFatigue: 0,
        thermalShock: 0,
        driveVoltageOffset: 0,
        sampledAt: 1700000000000 + i * 1000,
      });
    }
    const all = store.getHistory('dev-2');
    expect(all).toHaveLength(5);
    expect(all[0]!.sampledAt).toBeLessThan(all[4]!.sampledAt);

    const limited = store.getHistory('dev-2', 3);
    expect(limited).toHaveLength(3);
    expect(limited[0]!.healthIndex).toBeCloseTo(90, 5);
    expect(limited[2]!.healthIndex).toBeCloseTo(88, 5);
  });

  it('tracks the newest observation per device', () => {
    store.recordObservation({
      deviceId: 'dev-1',
      component: 'Print Head',
      healthIndex: 70,
      piezoFatigue: 0,
      thermalShock: 0,
      driveVoltageOffset: 0,
      sampledAt: 1700000005000,
    });
    const latest = store.latestByDevice();
    expect(latest.get('dev-1')?.healthIndex).toBeCloseTo(70, 5);
  });

  it('counts rows per device and globally', () => {
    expect(store.count('dev-1')).toBe(2);
    expect(store.count()).toBe(7);
  });

  it('persists and reads RUL forecasts', () => {
    const id = store.recordRulForecast({
      deviceId: 'dev-1',
      component: 'Print Head',
      rulHours: 1250.5,
      confidence: 0.82,
      calculatedAt: 1700000006000,
    });
    expect(id).toBeGreaterThan(0);

    const rows = store.getForecastHistory('dev-1', 'Print Head');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      deviceId: 'dev-1',
      component: 'Print Head',
      rulHours: 1250.5,
      confidence: 0.82,
      calculatedAt: 1700000006000,
    });
  });

  it('prunes observations and forecasts past retention', () => {
    store.recordObservation({
      deviceId: 'dev-old',
      component: 'Print Head',
      healthIndex: 10,
      piezoFatigue: 0,
      thermalShock: 0,
      driveVoltageOffset: 0,
      sampledAt: Date.now() - 400 * 86400000,
    });
    store.recordRulForecast({
      deviceId: 'dev-old',
      component: 'Print Head',
      rulHours: 0,
      confidence: 0.1,
      calculatedAt: Date.now() - 400 * 86400000,
    });
    expect(store.count('dev-old')).toBe(1);
    const removed = store.prune(180);
    expect(removed).toBeGreaterThanOrEqual(2);
    expect(store.count('dev-old')).toBe(0);
  });
});