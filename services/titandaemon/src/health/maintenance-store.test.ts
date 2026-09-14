import { MaintenanceStore } from './maintenance-store.js';

describe('MaintenanceStore', () => {
  it('upserts maintenance tasks keyed per device + component + type', () => {
    const store = new MaintenanceStore(':memory:');
    const now = Date.now();

    store.upsertTask({
      deviceId: 'dev-1', component: 'Print Head', taskType: 'print-head.service',
      title: 'Print head service', intervalHours: 2000,
      nextDueAt: now + 2000 * 3600000, lastCompletedAt: null,
    });
    store.upsertTask({
      deviceId: 'dev-1', component: 'Print Head', taskType: 'print-head.service',
      title: 'Print head service', intervalHours: 1800,
      nextDueAt: now + 1800 * 3600000, lastCompletedAt: null,
    });
    store.upsertTask({
      deviceId: 'dev-1', component: 'Ink System', taskType: 'ink.filter',
      title: 'Ink filter replacement', intervalHours: 4000,
      nextDueAt: now + 4000 * 3600000, lastCompletedAt: null,
    });

    const tasks = store.listTasks('dev-1');
    expect(tasks).toHaveLength(2);
    const head = tasks.find((t) => t.taskType === 'print-head.service')!;
    expect(head.intervalHours).toBe(1800);
    expect(head.status).toBe('scheduled');

    store.close();
  });

  it('derives due / overdue status from nextDueAt', () => {
    const store = new MaintenanceStore(':memory:');
    const now = Date.now();

    store.upsertTask({
      deviceId: 'dev-1', component: 'Print Head', taskType: 'print-head.service',
      title: 'Print head service', intervalHours: 1000,
      nextDueAt: now + 24 * 3600000, lastCompletedAt: null,
    });
    store.upsertTask({
      deviceId: 'dev-1', component: 'Ink System', taskType: 'ink.filter',
      title: 'Ink filter replacement', intervalHours: 1000,
      nextDueAt: now - 3600000, lastCompletedAt: null,
    });

    const tasks = store.listTasks('dev-1');
    expect(tasks.find((t) => t.taskType === 'print-head.service')!.status).toBe('due');
    expect(tasks.find((t) => t.taskType === 'ink.filter')!.status).toBe('overdue');

    store.close();
  });

  it('records completions into history and advances the due window', () => {
    const store = new MaintenanceStore(':memory:');
    const before = Date.now();

    const result = store.recordCompletion({
      deviceId: 'dev-1', component: 'Print Head', taskType: 'print-head.service',
      title: 'Print head service', intervalHours: 1000,
    }, 'user marked done');

    expect(result.nextDueAt).toBeGreaterThan(before + 900 * 3600000);
    expect(store.listHistory('dev-1')).toHaveLength(1);
    expect(store.listHistory('dev-1')[0]!.note).toBe('user marked done');

    const task = store.listTasks('dev-1').find((t) => t.taskType === 'print-head.service')!;
    expect(task.nextDueAt).toBe(result.nextDueAt);
    expect(task.lastCompletedAt).not.toBeNull();

    store.close();
  });
});