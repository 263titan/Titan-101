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
});
