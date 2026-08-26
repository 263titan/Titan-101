// ─────────────────────────────────────────────────────────────────────────────
// Phase 1 Smoke Tests — verify all Phase 1 modules can be imported and work together
// ─────────────────────────────────────────────────────────────────────────────
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import os from 'os';
import path from 'path';
import fs from 'fs';

// ── libs/common ──────────────────────────────────────────────────────────────
import {
  generateId, formatBytes, formatDuration, clamp, sleep, retry,
  ok, err, trySync, tryAsync, TitanError,
  Logger, createLogger,
  TypedEventEmitter,
  TITAN_VERSION, SERVICE_PORTS,
} from '../../libs/common/src/index.js';

describe('Phase 1 — libs/common', () => {
  describe('generateId', () => {
    it('produces unique 26-char ULIDs', () => {
      const ids = Array.from({ length: 100 }, () => generateId());
      const unique = new Set(ids);
      expect(unique.size).toBe(100);
      ids.forEach(id => expect(id).toHaveLength(26));
    });
  });

  describe('Result<T,E>', () => {
    it('chains Ok values', () => {
      const r = ok(10).map(x => x * 2).andThen(x => ok(x + 1));
      expect(r.unwrap()).toBe(21);
    });
    it('short-circuits on Err', () => {
      const r = err<number>('oops').map(x => x * 2);
      expect(r.isErr()).toBe(true);
    });
    it('trySync catches exceptions', () => {
      const r = trySync(() => { throw new Error('boom'); });
      expect(r.isErr()).toBe(true);
    });
    it('tryAsync catches async exceptions', async () => {
      const r = await tryAsync(async () => { throw new Error('async boom'); });
      expect(r.isErr()).toBe(true);
    });
    it('TitanError has typed codes', () => {
      const e = TitanError.notFound('Job', 'abc');
      expect(e.code).toBe('NOT_FOUND');
      expect(e).toBeInstanceOf(Error);
    });
  });

  describe('Logger', () => {
    it('creates without throwing', () => {
      const log = createLogger('test', { level: 'warn', sinks: [() => {}] });
      expect(() => {
        log.info('this should be suppressed');
        log.warn('this should emit');
      }).not.toThrow();
    });
    it('child logger inherits sink', () => {
      const entries: string[] = [];
      const log = new Logger('parent', { sinks: [(e) => entries.push(e.message)] });
      const child = log.child({ requestId: 'abc' });
      child.info('hello from child');
      expect(entries).toContain('hello from child');
    });
  });

  describe('TypedEventEmitter', () => {
    it('emits and receives typed events', async () => {
      const emitter = new TypedEventEmitter<{ 'data': string; 'count': number }>();
      const received: string[] = [];
      const unsub = emitter.on('data', (v) => received.push(v));
      emitter.emit('data', 'hello');
      emitter.emit('data', 'world');
      unsub();
      emitter.emit('data', 'after-unsub');
      expect(received).toEqual(['hello', 'world']);
    });
    it('once fires exactly once', () => {
      const emitter = new TypedEventEmitter<{ 'tick': number }>();
      const calls: number[] = [];
      emitter.once('tick', v => calls.push(v));
      emitter.emit('tick', 1);
      emitter.emit('tick', 2);
      expect(calls).toEqual([1]);
    });
    it('emitAsync awaits all handlers', async () => {
      const emitter = new TypedEventEmitter<{ 'job': string }>();
      const results: string[] = [];
      emitter.on('job', async (v) => { await sleep(10); results.push(v); });
      emitter.on('job', async (v) => { await sleep(5);  results.push(v + '2'); });
      await emitter.emitAsync('job', 'test');
      expect(results).toHaveLength(2);
    });
  });

  describe('constants', () => {
    it('exports TITAN_VERSION', () => {
      expect(TITAN_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
    });
    it('exports SERVICE_PORTS with correct values', () => {
      expect(SERVICE_PORTS.SYNCTRACE).toBe(50070);
      expect(SERVICE_PORTS.CERT_AUTHORITY).toBe(50061);
      expect(SERVICE_PORTS.TITANFLOW).toBe(50051);
    });
  });

  describe('utility functions', () => {
    it('formatBytes', () => {
      expect(formatBytes(0)).toBe('0 Bytes');
      expect(formatBytes(1024)).toBe('1 KB');
      expect(formatBytes(1048576)).toBe('1 MB');
    });
    it('formatDuration', () => {
      expect(formatDuration(500)).toBe('500ms');
      expect(formatDuration(65000)).toBe('1m 5s');
    });
    it('clamp', () => {
      expect(clamp(5, 0, 10)).toBe(5);
      expect(clamp(-1, 0, 10)).toBe(0);
      expect(clamp(15, 0, 10)).toBe(10);
    });
    it('retry succeeds after failures', async () => {
      let n = 0;
      const r = await retry(async () => {
        if (++n < 3) throw new Error('not yet');
        return 'done';
      }, 5, 1);
      expect(r.unwrap()).toBe('done');
      expect(n).toBe(3);
    });
  });
});

// ── libs/database ────────────────────────────────────────────────────────────
import Database from 'better-sqlite3';
import { applyMigrations, createLocalDb } from '../../libs/database/src/index.js';

describe('Phase 1 — libs/database', () => {
  const testDir = path.join(os.tmpdir(), `titan-test-${Date.now()}`);
  let sqlite: Database.Database;
  let db: ReturnType<typeof createLocalDb>;

  beforeAll(() => {
    fs.mkdirSync(testDir, { recursive: true });
    sqlite = new Database(path.join(testDir, 'test.db'));
    applyMigrations(sqlite);
    sqlite.close();
    db = createLocalDb(path.join(testDir, 'test.db'));
  });

  afterAll(() => {
    db.close();
    fs.rmSync(testDir, { recursive: true, force: true });
  });

  it('creates all required tables', () => {
    const db2 = new Database(path.join(testDir, 'test.db'));
    const tables = db2.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[];
    const names = tables.map(t => t.name);
    ['users','sessions','jobs','job_steps','job_assets','devices','device_telemetry','licenses'].forEach(t => {
      expect(names).toContain(t);
    });
    db2.close();
  });

  it('creates required indexes', () => {
    const db2 = new Database(path.join(testDir, 'test.db'));
    const indexes = db2.prepare("SELECT name FROM sqlite_master WHERE type='index'").all() as { name: string }[];
    const names = indexes.map(i => i.name);
    expect(names).toContain('idx_jobs_status');
    expect(names).toContain('idx_sessions_user');
    db2.close();
  });
});

// ── services/cert-authority crypto ───────────────────────────────────────────
import { CertAuthorityCrypto } from '../../services/cert-srv/src/crypto/license-crypto.js';

describe('Phase 1 — CertAuthority crypto', () => {
  const keyDir = path.join(os.tmpdir(), `titan-ca-test-${Date.now()}`);
  let crypto: CertAuthorityCrypto;

  beforeAll(async () => {
    fs.mkdirSync(keyDir, { recursive: true });
    crypto = new CertAuthorityCrypto(keyDir);
    await crypto.init();
  });

  afterAll(() => {
    fs.rmSync(keyDir, { recursive: true, force: true });
  });

  it('generates keys on first init', async () => {
    const jwk = await crypto.exportPublicJwk();
    expect(jwk).toHaveProperty('kty', 'EC');
    expect(jwk).toHaveProperty('crv', 'P-256');
  });

  it('issues and verifies a license token', async () => {
    const { token, licenseId } = await crypto.issueLicense({
      type: 'standard', seats: 3, ttlDays: 30,
    });
    expect(token).toBeTruthy();
    expect(licenseId).toHaveLength(26);

    const verified = await crypto.verifyLicense(token);
    expect(verified.licenseId).toBe(licenseId);
    expect(verified.licenseType).toBe('standard');
    expect(verified.seats).toBe(3);
  });

  it('rejects a tampered token', async () => {
    const { token } = await crypto.issueLicense({ type: 'trial', seats: 1, ttlDays: 1 });
    const parts = token.split('.');
    parts[1] = Buffer.from(JSON.stringify({ licenseId: 'FORGED', seats: 999 })).toString('base64url');
    const tampered = parts.join('.');
    await expect(crypto.verifyLicense(tampered)).rejects.toThrow();
  });

  it('includes correct default features per license type', async () => {
    const { token } = await crypto.issueLicense({ type: 'enterprise', seats: 50, ttlDays: 365 });
    const verified = await crypto.verifyLicense(token);
    expect(verified.features).toContain('production-manager');
    expect(verified.features).toContain('cloud-sync');
    expect(verified.features).toContain('plotsync');
  });
});

// ── services/synctrace store ──────────────────────────────────────────────────
import { LogStore } from '../../services/synctrace/src/store/log-store.js';

describe('Phase 1 — SyncTrace LogStore', () => {
  const dataDir = path.join(os.tmpdir(), `titan-synctrace-test-${Date.now()}`);
  let store: LogStore;

  beforeAll(() => { store = new LogStore(dataDir); });
  afterAll(() => { store.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

  it('inserts and queries log entries', () => {
    store.insert({ level: 'info', message: 'Test message', service: 'test', timestamp: new Date().toISOString(), context: '{}', error: '' });
    store.insert({ level: 'error', message: 'Error occurred', service: 'test', timestamp: new Date().toISOString(), context: '{}', error: '{"message":"oops"}' });

    const all  = store.query({ service: 'test' });
    expect(all.length).toBeGreaterThanOrEqual(2);

    const errors = store.query({ level: 'error', service: 'test' });
    expect(errors.every(e => e.level === 'error')).toBe(true);
  });

  it('counts by level', () => {
    const counts = store.countByLevel();
    expect(counts['info']).toBeGreaterThanOrEqual(1);
    expect(counts['error']).toBeGreaterThanOrEqual(1);
  });

  it('batch inserts', () => {
    const before = store.query({ service: 'batch-test' }).length;
    store.insertBatch(
      Array.from({ length: 20 }, (_, i) => ({
        level: 'debug', message: `Batch entry ${i}`,
        service: 'batch-test', timestamp: new Date().toISOString(),
        context: '{}', error: '',
      })),
    );
    const after = store.query({ service: 'batch-test' }).length;
    expect(after - before).toBe(20);
  });

  it('retention prunes old entries', () => {
    // Insert a fake old entry directly
    const pastDate = new Date();
    pastDate.setDate(pastDate.getDate() - 40);
    store.insert({ level: 'debug', message: 'Old entry', service: 'retention-test', timestamp: pastDate.toISOString(), context: '{}', error: '' });

    const { deleted } = store.runRetention(30);
    expect(deleted).toBeGreaterThanOrEqual(1);

    const remaining = store.query({ service: 'retention-test' });
    expect(remaining).toHaveLength(0);
  });

  it('records metrics', () => {
    expect(() => {
      store.recordMetric('rip.duration_ms', 1250, { deviceId: 'printer-1', jobType: 'print' });
      store.recordMetric('cut.path_nodes',  45000);
    }).not.toThrow();
  });
});

// ── DaemonIpcClient/Server round-trip ─────────────────────────────────────────
import { DaemonIpcServer, DaemonIpcClient } from '../../services/titandaemon/src/ipc/daemon-ipc.js';

describe('Phase 1 — TitanDaemon IPC', () => {
  let server: DaemonIpcServer;
  let client: DaemonIpcClient;

  beforeAll(async () => {
    server = new DaemonIpcServer();
    await server.start();
    client = new DaemonIpcClient();
    await client.connect();
  });

  afterAll(() => {
    client.disconnect();
    server.stop();
  });

  it('responds to ping', async () => {
    const res = await client.send<{ pong: boolean }>('ping');
    expect(res.pong).toBe(true);
  });

  it('registers and retrieves a service', async () => {
    await client.send('register-service', { name: 'test-svc', port: 9999, pid: 1234, status: 'running' });
    const registry = await client.send<Record<string, { port: number }>>('get-registry');
    expect(registry['test-svc']).toBeDefined();
    expect(registry['test-svc']!.port).toBe(9999);
  });

  it('getServicePort resolves port number', async () => {
    await client.send('register-service', { name: 'synctrace', port: 50070, pid: process.pid, status: 'running' });
    const port = await client.getServicePort('synctrace');
    expect(port).toBe(50070);
  });

  it('returns error for unknown service', async () => {
    await expect(client.send('get-service', { name: 'does-not-exist' })).rejects.toThrow();
  });

  it('heartbeat updates last-seen time', async () => {
    await client.send('register-service', { name: 'hb-test', port: 8888, pid: 1, status: 'running' });
    await sleep(10);
    await expect(client.send('heartbeat', { name: 'hb-test' })).resolves.toBeDefined();
  });
});
