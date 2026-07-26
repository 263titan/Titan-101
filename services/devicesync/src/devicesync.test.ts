import { MockRasterStream } from './mock-raster-stream.js';
import { RolandDriver } from './drivers/roland-driver.js';
import { MimakiDriver } from './drivers/mimaki-driver.js';
import { HpLatexDriver } from './drivers/hp-latex-driver.js';
import { DeviceRegistry } from './drivers/device-registry.js';

describe('MockRasterStream', () => {
  it('emits the correct number of tiles', async () => {
    const stream = new MockRasterStream({ tileWidthPx: 32, tileHeightPx: 32, tileIntervalMs: 5 }, 10);
    const tiles: unknown[] = [];

    await new Promise<void>((resolve) => {
      stream.on('tile', ({ metadata }) => {
        tiles.push(metadata);
      });
      stream.on('stream:complete', () => resolve());
      stream.start();
    });

    expect(tiles).toHaveLength(10);
    expect((tiles[0] as { tileIndex: number }).tileIndex).toBe(0);
    expect((tiles[9] as { tileIndex: number }).tileIndex).toBe(9);
  });

  it('emits start event with config', async () => {
    const stream = new MockRasterStream({ tileWidthPx: 32, tileHeightPx: 32, tileIntervalMs: 5 }, 2);
    const startInfo: unknown[] = [];

    await new Promise<void>((resolve) => {
      stream.on('stream:start', (info) => startInfo.push(info));
      stream.on('stream:complete', () => resolve());
      stream.start();
    });

    expect(startInfo).toHaveLength(1);
    expect((startInfo[0] as { config: { tileWidthPx: number } }).config.tileWidthPx).toBe(32);
  });

  it('reports progress correctly', () => {
    const stream = new MockRasterStream({}, 100);
    expect(stream.progress()).toBe(0);
  });
});

describe('Mock Drivers', () => {
  it('Roland driver sends job and returns jobId', async () => {
    const driver = new RolandDriver();
    const jobId = await driver.sendJob(Buffer.alloc(1024));
    expect(jobId).toContain('roland-ej640-');
    const status = await driver.getStatus();
    expect(status.state).toBe('busy');
    expect(status.currentJobId).toBe(jobId);
    await driver.cancelJob(jobId);
  });

  it('Mimaki driver sends job and returns jobId', async () => {
    const driver = new MimakiDriver();
    const jobId = await driver.sendJob(Buffer.alloc(2048));
    expect(jobId).toContain('mimaki-cjv150-');
    expect((await driver.getStatus()).state).toBe('busy');
    await driver.cancelJob(jobId);
  });

  it('HP Latex driver simulates warm-up on connect', async () => {
    const driver = new HpLatexDriver();
    await driver.connect('192.168.1.100');
    const status = await driver.getStatus();
    expect(status.state).toBe('idle');
    expect(status.inkLevels.length).toBe(7);
  });

  it('all drivers cancel jobs cleanly', async () => {
    for (const Driver of [RolandDriver, MimakiDriver, HpLatexDriver]) {
      const driver = new Driver();
      const jobId = await driver.sendJob(Buffer.alloc(512));
      await driver.cancelJob(jobId);
      const status = await driver.getStatus();
      expect(status.state).toBe('idle');
      expect(status.currentJobId).toBeUndefined();
    }
  });
});

describe('DeviceRegistry', () => {
  it('registers mock devices in non-production', () => {
    const registry = new DeviceRegistry();
    const devices = registry.list();
    expect(devices.length).toBeGreaterThanOrEqual(3);
  });

  it('gets device by id', () => {
    const registry = new DeviceRegistry();
    const device = registry.get('mimaki-cjv150-001');
    expect(device).toBeDefined();
    expect(device?.vendor).toBe('Mimaki');
  });

  it('updates device status', () => {
    const registry = new DeviceRegistry();
    registry.updateStatus('hp-latex-315-001', { state: 'busy', jobProgress: 45 });
    const device = registry.get('hp-latex-315-001');
    expect(device?.state).toBe('busy');
    expect(device?.jobProgress).toBe(45);
  });
});
