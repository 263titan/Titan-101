import { TcpPrintServer, VirtualPrinterLoop, PacketType, createVirtualPrinter } from './tcp-print-server.js';

describe('TcpPrintServer', () => {
  let server: TcpPrintServer;
  const TEST_PORT = 19199;

  beforeEach(async () => {
    server = new TcpPrintServer(TEST_PORT);
    await server.start();
  });

  afterEach(async () => {
    await server.stop();
  });

  it('starts and reports stats', () => {
    const stats = server.stats();
    expect(stats.port).toBe(TEST_PORT);
    expect(stats.connectionsTotal).toBe(0);
    expect(stats.tilesReceived).toBe(0);
  });

  it('accepts a client connection', async () => {
    const client = new VirtualPrinterLoop({
      host: '127.0.0.1',
      port: TEST_PORT,
      jobId: 'test-job-1',
      totalTiles: 2,
      tileWidthPx: 128,
      tileHeightPx: 64,
      channels: 4,
      bitsPerSample: 8,
      dpi: 720,
      tileIntervalMs: 10,
    });

    await client.connect();
    const stats = server.stats();
    expect(stats.connectionsTotal).toBe(1);
    expect(stats.activeConnections).toBe(1);
    client.disconnect();
  });

  it('receives JOB_START and emits event', async () => {
    const jobPromise = new Promise<{ jobId: string; totalTiles: number }>((resolve) => {
      server.once('job:start', resolve);
    });

    const client = new VirtualPrinterLoop({
      host: '127.0.0.1',
      port: TEST_PORT,
      jobId: 'job-start-test',
      totalTiles: 1,
      tileWidthPx: 64,
      tileHeightPx: 32,
      channels: 4,
      bitsPerSample: 8,
      dpi: 360,
      tileIntervalMs: 100,
    });

    await client.connect();

    // Manually send JOB_START
    const payload = Buffer.from(JSON.stringify({ jobId: 'job-start-test', totalTiles: 1 }));
    const header = Buffer.alloc(12);
    Buffer.from([0x54, 0x49, 0x54, 0x4E]).copy(header, 0);
    header.writeUInt32LE(PacketType.JOB_START, 4);
    header.writeUInt32LE(payload.length, 8);
    client['socket']!.write(Buffer.concat([header, payload]));

    const received = await jobPromise;
    expect(received.jobId).toBe('job-start-test');
    expect(received.totalTiles).toBe(1);
    expect(server.stats().jobsReceived).toBe(1);

    client.disconnect();
  });

  it('receives tiles and tracks byte count', async () => {
    const tilePromise = new Promise<{ metadata: { tileId: string }; dataLength: number }>((resolve) => {
      server.once('tile:received', resolve);
    });

    const client = new VirtualPrinterLoop({
      host: '127.0.0.1',
      port: TEST_PORT,
      jobId: 'tile-test',
      totalTiles: 1,
      tileWidthPx: 32,
      tileHeightPx: 32,
      channels: 4,
      bitsPerSample: 8,
      dpi: 720,
      tileIntervalMs: 100,
    });

    await client.connect();

    // Manually send a tile
    const tileMeta = { tileId: 't0', jobId: 'tile-test', pageIndex: 0, tileIndex: 0, widthPx: 32, heightPx: 32, channels: 4, bitsPerSample: 8, dpi: 720, totalTiles: 1, dataLength: 4096 };
    const rasterData = Buffer.alloc(4096, 0xAB);
    const metaBuffer = Buffer.from(JSON.stringify(tileMeta));
    const nullTerm = Buffer.alloc(1);
    const tilePayload = Buffer.concat([metaBuffer, nullTerm, rasterData]);
    const header = Buffer.alloc(12);
    Buffer.from([0x54, 0x49, 0x54, 0x4E]).copy(header, 0);
    header.writeUInt32LE(PacketType.TILE_DATA, 4);
    header.writeUInt32LE(tilePayload.length, 8);
    client['socket']!.write(Buffer.concat([header, tilePayload]));

    const received = await tilePromise;
    expect(received.metadata.tileId).toBe('t0');
    expect(received.dataLength).toBe(4096);
    expect(server.stats().tilesReceived).toBe(1);
    expect(server.stats().bytesReceived).toBe(4096);

    client.disconnect();
  });

  it('receives full job cycle via VirtualPrinterLoop', async () => {
    const jobEndPromise = new Promise<{ jobId: string }>((resolve) => {
      server.once('job:end', resolve);
    });

    const printer = createVirtualPrinter(TEST_PORT);
    const printerConfig = (printer as unknown as { config: Record<string, unknown> }).config;
    printerConfig['jobId'] = 'full-cycle-test';
    printerConfig['totalTiles'] = 5;
    printerConfig['tileIntervalMs'] = 10;
    printerConfig['tileWidthPx'] = 64;
    printerConfig['tileHeightPx'] = 64;

    await printer.connect();
    await printer.startJob();

    const ended = await jobEndPromise;
    expect(ended.jobId).toBe('full-cycle-test');
    expect(server.stats().tilesReceived).toBeGreaterThanOrEqual(5);
    expect(server.stats().jobsReceived).toBe(1);

    printer.disconnect();
  });

  it('rejects packets with bad magic', async () => {
    const client = new VirtualPrinterLoop({
      host: '127.0.0.1',
      port: TEST_PORT,
      jobId: 'bad-magic',
      totalTiles: 1,
      tileWidthPx: 32,
      tileHeightPx: 32,
      channels: 4,
      bitsPerSample: 8,
      dpi: 720,
      tileIntervalMs: 100,
    });

    await client.connect();
    const badPacket = Buffer.alloc(12);
    badPacket.writeUInt32LE(0xDEADBEEF, 0); // bad magic
    badPacket.writeUInt32LE(PacketType.JOB_START, 4);
    badPacket.writeUInt32LE(0, 8);
    client['socket']!.write(badPacket);

    // Server should not crash, stats unchanged
    await new Promise(r => setTimeout(r, 50));
    expect(server.stats().jobsReceived).toBe(0);
    client.disconnect();
  });
});

describe('VirtualPrinterLoop factory', () => {
  it('createVirtualPrinter returns configured instance', () => {
    const printer = createVirtualPrinter(19200);
    expect(printer).toBeInstanceOf(VirtualPrinterLoop);
    expect(printer['config'].port).toBe(19200);
    expect(printer['config'].channels).toBe(4);
  });
});
