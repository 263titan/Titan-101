import { TelemetryBuffer, TelemetryStore } from './telemetry-bridge';

describe('TelemetryBridge', () => {
  describe('TelemetryBuffer', () => {
    test('push and getRecent', () => {
      const buf = new TelemetryBuffer(10);
      buf.push({
        eventType: 'job:submitted',
        timestamp: '2025-01-01T00:00:00.000Z',
        payload: { file: 'test.pdf' },
      });
      buf.push({
        eventType: 'job:completed',
        timestamp: '2025-01-01T00:00:01.000Z',
        payload: { file: 'test.pdf' },
      });

      const recent = buf.getRecent(5);
      expect(recent).toHaveLength(2);
      expect(recent[0]!.eventType).toBe('job:submitted');
    });

    test('respects max size', () => {
      const buf = new TelemetryBuffer(3);
      for (let i = 0; i < 5; i++) {
        buf.push({
          eventType: 'job:submitted',
          timestamp: new Date().toISOString(),
          payload: { index: i },
        });
      }
      expect(buf.size()).toBe(3);
      expect(buf.getRecent(10)).toHaveLength(3);
    });

    test('getByType filters correctly', () => {
      const buf = new TelemetryBuffer(100);
      buf.push({ eventType: 'job:submitted', timestamp: new Date().toISOString(), payload: {} });
      buf.push({ eventType: 'job:completed', timestamp: new Date().toISOString(), payload: {} });
      buf.push({ eventType: 'job:submitted', timestamp: new Date().toISOString(), payload: {} });

      const submits = buf.getByType('job:submitted');
      expect(submits).toHaveLength(2);
    });

    test('getByJobId filters correctly', () => {
      const buf = new TelemetryBuffer(100);
      buf.push({ eventType: 'job:stage', timestamp: new Date().toISOString(), jobId: 'j1', payload: {} });
      buf.push({ eventType: 'job:stage', timestamp: new Date().toISOString(), jobId: 'j2', payload: {} });
      buf.push({ eventType: 'job:completed', timestamp: new Date().toISOString(), jobId: 'j1', payload: {} });

      const j1Events = buf.getByJobId('j1');
      expect(j1Events).toHaveLength(2);
    });

    test('clear empties buffer', () => {
      const buf = new TelemetryBuffer(10);
      buf.push({ eventType: 'system:heartbeat', timestamp: new Date().toISOString(), payload: {} });
      buf.clear();
      expect(buf.size()).toBe(0);
    });

    test('buffers device health and RUL forecast events', () => {
      const buf = new TelemetryBuffer(100);
      buf.push({
        eventType: 'device:health-event',
        timestamp: new Date().toISOString(),
        payload: { deviceId: 'dev-1', healthIndex: 80 },
      });
      buf.push({
        eventType: 'device:rul-forecast',
        timestamp: new Date().toISOString(),
        payload: { deviceId: 'dev-1', rulHours: 2500 },
      });

      const health = buf.getByType('device:health-event');
      expect(health).toHaveLength(1);
      expect(health[0]!.payload.deviceId).toBe('dev-1');
      const forecasts = buf.getByType('device:rul-forecast');
      expect(forecasts).toHaveLength(1);
      expect(forecasts[0]!.payload.rulHours).toBe(2500);
    });
  });

  describe('TelemetryStore', () => {
    test('store and query', () => {
      const store = new TelemetryStore(1000);
      store.store({
        eventType: 'job:completed',
        timestamp: '2025-01-01T00:00:00.000Z',
        jobId: 'j1',
        payload: { file: 'test.pdf' },
      });

      const results = store.query({ jobId: 'j1' });
      expect(results).toHaveLength(1);
      expect(results[0]!.eventType).toBe('job:completed');
      expect(results[0]!.jobId).toBe('j1');
    });

    test('query by eventType', () => {
      const store = new TelemetryStore(1000);
      store.store({ eventType: 'job:submitted', timestamp: new Date().toISOString(), payload: {} });
      store.store({ eventType: 'job:completed', timestamp: new Date().toISOString(), payload: {} });

      const completed = store.query({ eventType: 'job:completed' });
      expect(completed).toHaveLength(1);
    });

    test('query by since', () => {
      const store = new TelemetryStore(1000);
      store.store({ eventType: 'job:submitted', timestamp: '2025-01-01T00:00:00.000Z', payload: {} });
      store.store({ eventType: 'job:completed', timestamp: '2025-06-01T00:00:00.000Z', payload: {} });

      const results = store.query({ since: '2025-03-01T00:00:00.000Z' });
      expect(results).toHaveLength(1);
      expect(results[0]!.timestamp).toBe('2025-06-01T00:00:00.000Z');
    });

    test('respects max size', () => {
      const store = new TelemetryStore(5);
      for (let i = 0; i < 10; i++) {
        store.store({ eventType: 'job:stage', timestamp: new Date().toISOString(), payload: { i } });
      }
      expect(store.count()).toBe(5);
    });

    test('query with limit', () => {
      const store = new TelemetryStore(1000);
      for (let i = 0; i < 20; i++) {
        store.store({ eventType: 'job:stage', timestamp: new Date().toISOString(), payload: { i } });
      }
      const results = store.query({ limit: 5 });
      expect(results).toHaveLength(5);
    });

    test('empty query returns empty array', () => {
      const store = new TelemetryStore(1000);
      const results = store.query({});
      expect(results).toHaveLength(0);
    });
  });
});
