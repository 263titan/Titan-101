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

  describe('windowed history queries (trend charts)', () => {
    it('queries observations and forecasts since a timestamp', () => {
      const t0 = 1700000000000;
      store.recordObservation({
        deviceId: 'dev-win', component: 'Print Head',
        healthIndex: 60, piezoFatigue: 0, thermalShock: 0, driveVoltageOffset: 0,
        sampledAt: t0 - 1000,
      });
      store.recordObservation({
        deviceId: 'dev-win', component: 'Print Head',
        healthIndex: 70, piezoFatigue: 0, thermalShock: 0, driveVoltageOffset: 0,
        sampledAt: t0,
      });
      store.recordRulForecast({
        deviceId: 'dev-win', component: 'Print Head',
        rulHours: 900, confidence: 0.7, calculatedAt: t0 - 1000,
      });
      store.recordRulForecast({
        deviceId: 'dev-win', component: 'Print Head',
        rulHours: 800, confidence: 0.7, calculatedAt: t0,
      });

      const since = store.getHistorySince('dev-win', t0);
      expect(since).toHaveLength(1);
      expect(since[0]!.healthIndex).toBeCloseTo(70, 5);

      const fcSince = store.getForecastSince('dev-win', 'Print Head', t0);
      expect(fcSince).toHaveLength(1);
      expect(fcSince[0]!.rulHours).toBeCloseTo(800, 5);

      expect(store.countObservationsSince(t0)).toBeGreaterThanOrEqual(1);
    });
  });

  describe('nozzle health', () => {
    it('records and reads nozzle dropout history', () => {
      const id = store.recordNozzleHealth({
        deviceId: 'dev-nozzle', component: 'Print Head',
        dropoutRatio: 0.12, missingNozzles: 43, cloggedNozzles: 7, totalNozzles: 360,
        sampledAt: 1700000000000,
      });
      expect(id).toBeGreaterThan(0);

      const history = store.getNozzleHistory('dev-nozzle');
      expect(history).toHaveLength(1);
      expect(history[0]).toMatchObject({
        deviceId: 'dev-nozzle', dropoutRatio: 0.12, missingNozzles: 43,
        cloggedNozzles: 7, totalNozzles: 360,
      });
      expect(store.latestNozzleByDevice().get('dev-nozzle')?.dropoutRatio).toBeCloseTo(0.12, 5);
    });
  });

  describe('device alerts feed', () => {
    it('records, acknowledges, filters and prunes alerts (#12)', () => {
      const t0 = 1700000000000;
      const a1 = store.recordAlert({
        deviceId: 'dev-alert', severity: 'warning', category: 'print-head',
        code: 'print-head.health.low', message: 'Health below threshold',
        payload: JSON.stringify({ healthIndex: 55 }), occurredAt: t0,
        acknowledgedAt: null,
      });
      const a2 = store.recordAlert({
        deviceId: 'dev-alert', severity: 'critical', category: 'print-head',
        code: 'print-head.health.critical', message: 'Health critical',
        payload: '{}', occurredAt: t0 + 1000, acknowledgedAt: null,
      });
      const a3 = store.recordAlert({
        deviceId: 'dev-other', severity: 'info', category: 'system',
        code: 'system.rebooted', message: 'Daemon rebooted',
        payload: '{}', occurredAt: t0 - 1000, acknowledgedAt: null,
      });

      const all = store.getAlerts({ limit: 10 });
      expect(all).toHaveLength(3);
      // Newest first.
      expect(all[0]!.code).toBe('print-head.health.critical');
      expect(all[0]!.acknowledgedAt).toBeNull();

      const devAlerts = store.getAlerts({ deviceId: 'dev-alert' });
      expect(devAlerts).toHaveLength(2);

      const since = store.getAlerts({ sinceMs: t0 });
      expect(since).toHaveLength(2);

      expect(store.acknowledgeAlert(a2)).toBe(true);
      expect(store.acknowledgeAlert(a2)).toBe(false); // already acknowledged

      const acknowledged = store.getAlerts({ deviceId: 'dev-alert' }).find((r) => r.id === a2)!;
      expect(acknowledged.acknowledgedAt).not.toBeNull();

      expect(store.countAlertsSince(0)).toBe(3);
      expect(store.pruneAlerts(-1)).toBe(3);
      expect(store.getAlerts()).toHaveLength(0);

      expect(a1).toBeGreaterThan(0);
      expect(a3).toBeGreaterThan(0);
    });
  });
});