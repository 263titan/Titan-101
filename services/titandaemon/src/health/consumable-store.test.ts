import { ConsumableStore } from './consumable-store.js';

describe('ConsumableStore', () => {
  it('upserts consumables and tracks refill lifecycle', () => {
    const store = new ConsumableStore(':memory:');
    const t0 = 1700000000000;
    store.upsertConsumable({
      deviceId: 'dev-1', name: 'C ink', kind: 'ink', color: 'C',
      capacityMl: 0, currentMl: 60, percentRemaining: 60,
      installedAt: t0, replacedAt: null,
    });
    store.upsertConsumable({
      deviceId: 'dev-1', name: 'M ink', kind: 'ink', color: 'M',
      capacityMl: 0, currentMl: 15, percentRemaining: 15,
      installedAt: t0, replacedAt: null,
    });

    let list = store.listConsumables('dev-1');
    expect(list).toHaveLength(2);

    // Refill: level rises → replacement lifecycle stamps.
    store.upsertConsumable({
      deviceId: 'dev-1', name: 'C ink', kind: 'ink', color: 'C',
      capacityMl: 0, currentMl: 100, percentRemaining: 100,
      installedAt: t0 + 1000, replacedAt: null,
    });
    list = store.listConsumables('dev-1');
    expect(list).toHaveLength(2);
    const cyan = list.find((c) => c.name === 'C ink')!;
    expect(cyan.percentRemaining).toBe(100);
    expect(cyan.replacedAt).not.toBeNull();
    expect(cyan.installedAt).toBe(t0 + 1000);

    store.close();
  });

  it('computes a depletion forecast from observed snapshots', () => {
    const store = new ConsumableStore(':memory:');
    const t0 = 1700000000000;
    store.upsertConsumable({
      deviceId: 'dev-1', name: 'K ink', kind: 'ink', color: 'K',
      capacityMl: 0, currentMl: 50, percentRemaining: 50,
      installedAt: t0, replacedAt: null,
    });
    // Steady drain: 100 → 50 over 10 hours → -5 oz/h.
    for (let i = 0; i <= 10; i++) {
      const pct = 100 - i * 5;
      store.recordSnapshot({
        deviceId: 'dev-1', name: 'K ink',
        currentMl: pct, percentRemaining: pct, sampledAt: t0 + i * 3600000,
      });
    }

    const forecast = store.computeDepletion('dev-1', 'K ink')!;
    expect(forecast.rateMlPerHour).toBeCloseTo(-5, 1);
    expect(forecast.hoursToDepletion).toBeCloseTo(10, 1);
    expect(forecast.estimatedDepletionAt).not.toBeNull();
    expect(forecast.confidence).toBeGreaterThan(0.9);
    expect(forecast.status).toBe('ok');

    store.close();
  });

  it('flags low and empty consumables', () => {
    const store = new ConsumableStore(':memory:');
    store.upsertConsumable({
      deviceId: 'dev-1', name: 'W ink', kind: 'ink', color: 'W',
      capacityMl: 0, currentMl: 8, percentRemaining: 8,
      installedAt: 1700000000000, replacedAt: null,
    });
    store.upsertConsumable({
      deviceId: 'dev-1', name: 'V ink', kind: 'ink', color: 'V',
      capacityMl: 0, currentMl: 0, percentRemaining: 0,
      installedAt: 1700000000000, replacedAt: null,
    });
    expect(store.computeDepletion('dev-1', 'W ink')!.status).toBe('low');
    expect(store.computeDepletion('dev-1', 'V ink')!.status).toBe('empty');
    store.close();
  });
});