import Database from 'better-sqlite3';
import { HealthStore } from './health-store';

function makeStore(): HealthStore {
  return new HealthStore(undefined, new Database(':memory:'));
}

describe('health-store', () => {
  it('records and reads back observations in chronological order', () => {
    const store = makeStore();
    store.recordObservation({ deviceId: 'd1', timestamp: 2000, health: 80, trend: 'stable', jobCount: 2, operatingHours: 48 });
    store.recordObservation({ deviceId: 'd1', timestamp: 1000, health: 90, trend: 'stable', jobCount: 1, operatingHours: 24 });
    const history = store.getHistory('d1');
    expect(history.map((h) => h.timestamp)).toEqual([1000, 2000]);
    expect(history[1]).toMatchObject({ deviceId: 'd1', health: 80, jobCount: 2 });
    store.close();
  });

  it('isolates histories per device', () => {
    const store = makeStore();
    store.recordObservation({ deviceId: 'a', timestamp: 1000, health: 90, trend: 'stable', jobCount: 1, operatingHours: 24 });
    store.recordObservation({ deviceId: 'b', timestamp: 1000, health: 70, trend: 'degrading', jobCount: 5, operatingHours: 120 });
    expect(store.getHistory('a')).toHaveLength(1);
    expect(store.getHistory('b')[0]).toMatchObject({ health: 70, trend: 'degrading' });
    expect(store.count()).toBe(2);
    expect(store.count('a')).toBe(1);
    store.close();
  });

  it('returns the newest observation per device', () => {
    const store = makeStore();
    store.recordObservation({ deviceId: 'a', timestamp: 1000, health: 90, trend: 'stable', jobCount: 1, operatingHours: 24 });
    store.recordObservation({ deviceId: 'a', timestamp: 2000, health: 85, trend: 'degrading', jobCount: 2, operatingHours: 48 });
    const latest = store.latestByDevice();
    expect(latest.get('a')).toMatchObject({ timestamp: 2000, health: 85 });
    store.close();
  });

  it('prunes observations older than the retention window', () => {
    const store = makeStore();
    const old = Date.now() - 200 * 86400000;
    store.recordObservation({ deviceId: 'a', timestamp: old, health: 90, trend: 'stable', jobCount: 1, operatingHours: 24 });
    store.recordObservation({ deviceId: 'a', timestamp: Date.now(), health: 88, trend: 'stable', jobCount: 2, operatingHours: 48 });
    expect(store.prune(180)).toBe(1);
    expect(store.getHistory('a')).toHaveLength(1);
    store.close();
  });

  it('returns empty history for unknown devices', () => {
    const store = makeStore();
    expect(store.getHistory('nope')).toEqual([]);
    expect(store.count('nope')).toBe(0);
    store.close();
  });

  it('saves and reads back forecasts in chronological order', () => {
    const store = makeStore();
    const id1 = store.saveForecast({
      deviceId: 'd1', component: 'Print Head', timestamp: 1000, healthPercent: 90,
      remainingHours: 2000, optimisticHours: 2200, pessimisticHours: 1800,
      confidence: 80, failureProbability30d: 0.05, slopePerHour: -0.02, trend: 'stable',
    });
    const id2 = store.saveForecast({
      deviceId: 'd1', component: 'Print Head', timestamp: 2000, healthPercent: 85,
      remainingHours: 1750, optimisticHours: 1950, pessimisticHours: 1550,
      confidence: 82, failureProbability30d: 0.07, slopePerHour: -0.03, trend: 'degrading',
    });
    expect(id2).toBeGreaterThan(id1);
    const history = store.getForecastHistory('d1', 'Print Head');
    expect(history.map((h) => h.timestamp)).toEqual([1000, 2000]);
    expect(history[1]).toMatchObject({
      deviceId: 'd1', component: 'Print Head', healthPercent: 85,
      remainingHours: 1750, confidence: 82, trend: 'degrading',
    });
    store.close();
  });

  it('isolates forecast histories per device and component', () => {
    const store = makeStore();
    store.saveForecast({
      deviceId: 'a', component: 'Blade', timestamp: 1000, healthPercent: 50,
      remainingHours: 120, optimisticHours: 140, pessimisticHours: 100,
      confidence: 70, failureProbability30d: 0.4, slopePerHour: -0.25, trend: 'degrading',
    });
    store.saveForecast({
      deviceId: 'b', component: 'Blade', timestamp: 1000, healthPercent: 60,
      remainingHours: 200, optimisticHours: 220, pessimisticHours: 180,
      confidence: 70, failureProbability30d: 0.3, slopePerHour: -0.2, trend: 'degrading',
    });
    expect(store.getForecastHistory('a', 'Blade')).toHaveLength(1);
    expect(store.getForecastHistory('a', 'Blade')[0]).toMatchObject({ deviceId: 'a', healthPercent: 50 });
    expect(store.getForecastHistory('b', 'Blade')[0]).toMatchObject({ deviceId: 'b', healthPercent: 60 });
    expect(store.getForecastHistory('a', 'Media Roller')).toEqual([]);
    store.close();
  });
});
