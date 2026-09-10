import fs from 'fs/promises';
import path from 'path';
import os from 'os';
import { DaemonCore } from './daemon-core';

describe('DaemonCore', () => {
  let tmpDir: string;

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'daemon-core-test-'));
  });

  afterAll(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  test('submitFile creates a pipeline job', async () => {
    const filePath = path.join(tmpDir, 'test.pdf');
    await fs.writeFile(filePath, Buffer.from('%PDF-1.4 test content for daemon'));

    const core = new DaemonCore({ enableEngineDispatch: false, enableTelemetry: false });
    const job = await core.submitFile(filePath);

    expect(job.id).toMatch(/^daemon-/);
    expect(job.fileName).toBe('test.pdf');
    expect(job.format).toBe('pdf');
    expect(job.securityHash).toMatch(/^[a-f0-9]{64}$/);
    expect(job.fileSizeBytes).toBeGreaterThan(0);

    core.reset();
  });

  test('submitBuffer creates a pipeline job from memory', async () => {
    const core = new DaemonCore({ enableEngineDispatch: false, enableTelemetry: false });
    const buffer = Buffer.from('%PDF-1.4 in-memory content');
    const job = await core.submitBuffer(buffer, 'in-memory.pdf');

    expect(job.id).toMatch(/^daemon-/);
    expect(job.filePath).toBe('memory://in-memory.pdf');
    expect(job.fileSizeBytes).toBe(buffer.byteLength);
  });

  test('pipeline processes job through import authority gate', async () => {
    const filePath = path.join(tmpDir, 'authority-test.svg');
    await fs.writeFile(filePath, Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><path d="M 0 0 L 100 100"/></svg>'));

    const core = new DaemonCore({ enableEngineDispatch: false, enableTelemetry: false });
    const events: string[] = [];
    core.on('job:submitted', () => events.push('submitted'));
    core.on('job:started', () => events.push('started'));
    core.on('job:completed', () => events.push('completed'));
    core.on('job:failed', () => events.push('failed'));
    core.on('job:quarantined', () => events.push('quarantined'));

    await core.submitFile(filePath);

    // Wait for async processing to complete (event loop based)
    await new Promise(r => setTimeout(r, 2000));

    expect(events).toContain('submitted');
    expect(events.some(e => e === 'completed' || e === 'quarantined')).toBe(true);
  });

  test('quarantine on empty file', async () => {
    const filePath = path.join(tmpDir, 'empty.pdf');
    await fs.writeFile(filePath, Buffer.alloc(0));
    jest.setTimeout(15000);

    const core = new DaemonCore({ enableEngineDispatch: false });
    const events: string[] = [];
    core.on('job:quarantined', () => events.push('quarantined'));
    core.on('job:failed', () => events.push('failed'));

    await core.submitFile(filePath);
    await new Promise(r => setTimeout(r, 2000));

    expect(events.length).toBeGreaterThanOrEqual(1);
  });

  test('getStats returns correct counters', async () => {
    const core = new DaemonCore({ enableEngineDispatch: false, enableTelemetry: false });
    const stats = core.getStats();

    expect(stats.activeJobs).toBe(0);
    expect(stats.queuedJobs).toBe(0);
    expect(stats.totalProcessed).toBe(0);
    expect(stats.totalFailed).toBe(0);
    expect(stats.maxMemoryBytes).toBeGreaterThan(0);
    expect(stats.memoryUtilizationPercent).toBe(0);
  });

  test('getActiveJobs returns empty array initially', () => {
    const core = new DaemonCore();
    expect(core.getActiveJobs()).toEqual([]);
  });

  test('cancelJob returns false for non-existent job', () => {
    const core = new DaemonCore();
    expect(core.cancelJob('non-existent')).toBe(false);
  });

  test('reset clears all state', async () => {
    const core = new DaemonCore({ enableEngineDispatch: false });
    const filePath = path.join(tmpDir, 'reset-test.pdf');
    await fs.writeFile(filePath, Buffer.from('%PDF-1.4 reset test'));
    await core.submitFile(filePath);
    await new Promise(r => setTimeout(r, 1000));

    core.reset();
    const stats = core.getStats();
    expect(stats.activeJobs).toBe(0);
    expect(stats.totalProcessed).toBe(0);
  });

  test('detects format from file extension', async () => {
    const formats = ['.pdf', '.svg', '.dxf', '.png', '.jpg'];
    const core = new DaemonCore({ enableEngineDispatch: false });

    for (const ext of formats) {
      const filePath = path.join(tmpDir, `format-test${ext}`);
      await fs.writeFile(filePath, Buffer.from(`test content for ${ext}`));
      const job = await core.submitFile(filePath);
      expect(job.format).not.toBe('unknown');
    }
    core.reset();
  });
});
