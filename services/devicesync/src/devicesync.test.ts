import { MockRasterStream } from './mock-raster-stream.js';
import { RolandDriver } from './drivers/roland-driver.js';
import { MimakiDriver } from './drivers/mimaki-driver.js';
import { HpLatexDriver } from './drivers/hp-latex-driver.js';
import { DeviceRegistry } from './drivers/device-registry.js';
import { now } from '@titan/common';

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
  it('starts empty — no seeded demo devices, only live discovery', () => {
    const registry = new DeviceRegistry();
    expect(registry.list()).toEqual([]);
  });

  it('registers and resolves discovered devices', () => {
    const registry = new DeviceRegistry();
    registry.register({
      id: 'test-cutter-001', name: 'AM.CO.ZA V-Smart V3-1660', vendor: 'AM.CO.ZA', model: 'V-Smart V3-1660',
      type: 'cutter', protocol: 'usb', address: 'COM4', driverVersion: '1.0.0', state: 'idle',
      inkLevels: [], errorCodes: [],
      capabilities: { maxWidthMm: 1660, colorChannels: [], maxDpi: 0, supportsCut: true, supportsPrint: false },
      connectedAt: now(), lastSeenAt: now(),
    });
    const device = registry.get('test-cutter-001');
    expect(device).toBeDefined();
    expect(device?.vendor).toBe('AM.CO.ZA');
  });

  it('updates device status', () => {
    const registry = new DeviceRegistry();
    registry.register({
      id: 'test-cutter-002', name: 'GCC Jaguar V', vendor: 'GCC', model: 'Jaguar V LX',
      type: 'cutter', protocol: 'usb', address: 'COM5', driverVersion: '1.0.0', state: 'idle',
      inkLevels: [], errorCodes: [],
      capabilities: { maxWidthMm: 1300, colorChannels: [], maxDpi: 0, supportsCut: true, supportsPrint: false },
      connectedAt: now(), lastSeenAt: now(),
    });
    registry.updateStatus('test-cutter-002', { state: 'busy', jobProgress: 45 });
    const device = registry.get('test-cutter-002');
    expect(device?.state).toBe('busy');
    expect(device?.jobProgress).toBe(45);
  });
});
