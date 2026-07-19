import { FluidCostSyncServer } from './sync/fluid-cost-sync-server';

describe('FluidCostSyncServer', () => {
  let server: FluidCostSyncServer;

  beforeEach(() => {
    server = new FluidCostSyncServer();
  });

  test('processEvent accumulates cumulative total', () => {
    server.processEvent({
      jobId: 'job-1',
      channelName: 'Cyan',
      consumedPicoliters: 1000,
      consumedMillilitres: 0.001,
      costPerLitre: 45.0,
      totalCost: 0.000045,
      timestamp: new Date().toISOString(),
      cumulativeTotalCost: 0,
    });

    expect(server.getCumulativeTotal()).toBeCloseTo(0.000045, 10);
  });

  test('processEvent accumulates channel data correctly', () => {
    server.processEvent({
      jobId: 'job-1',
      channelName: 'Cyan',
      consumedPicoliters: 500,
      consumedMillilitres: 0.0005,
      costPerLitre: 45.0,
      totalCost: 0.0000225,
      timestamp: new Date().toISOString(),
      cumulativeTotalCost: 0,
    });

    server.processEvent({
      jobId: 'job-1',
      channelName: 'Cyan',
      consumedPicoliters: 300,
      consumedMillilitres: 0.0003,
      costPerLitre: 45.0,
      totalCost: 0.0000135,
      timestamp: new Date().toISOString(),
      cumulativeTotalCost: 0,
    });

    const acc = server.getChannelAccumulator('Cyan');
    expect(acc).toBeDefined();
    expect(acc!.pico).toBe(800);
    expect(acc!.milli).toBeCloseTo(0.0008, 6);
    expect(acc!.cost).toBeCloseTo(0.000036, 10);
  });

  test('processEvent accumulates across multiple channels', () => {
    server.processEvent({
      jobId: 'job-1',
      channelName: 'Cyan',
      consumedPicoliters: 1000,
      consumedMillilitres: 0.001,
      costPerLitre: 45.0,
      totalCost: 0.000045,
      timestamp: new Date().toISOString(),
      cumulativeTotalCost: 0,
    });

    server.processEvent({
      jobId: 'job-1',
      channelName: 'Magenta',
      consumedPicoliters: 2000,
      consumedMillilitres: 0.002,
      costPerLitre: 52.0,
      totalCost: 0.000104,
      timestamp: new Date().toISOString(),
      cumulativeTotalCost: 0,
    });

    expect(server.getCumulativeTotal()).toBeCloseTo(0.000149, 10);
    expect(server.getChannelAccumulator('Cyan')).toBeDefined();
    expect(server.getChannelAccumulator('Magenta')).toBeDefined();
    expect(server.getChannelAccumulator('Yellow')).toBeUndefined();
  });

  test('reset clears all state', () => {
    server.processEvent({
      jobId: 'job-1',
      channelName: 'Cyan',
      consumedPicoliters: 1000,
      consumedMillilitres: 0.001,
      costPerLitre: 45.0,
      totalCost: 0.000045,
      timestamp: new Date().toISOString(),
      cumulativeTotalCost: 0,
    });

    server.reset();

    expect(server.getCumulativeTotal()).toBe(0);
    expect(server.getChannelAccumulator('Cyan')).toBeUndefined();
    expect(server.getSnapshots()).toHaveLength(0);
  });

  test('emits fluid-cost event on processEvent', () => {
    const received: unknown[] = [];
    server.on('fluid-cost', (event: unknown) => received.push(event));

    server.processEvent({
      jobId: 'job-1',
      channelName: 'Cyan',
      consumedPicoliters: 500,
      consumedMillilitres: 0.0005,
      costPerLitre: 45.0,
      totalCost: 0.0000225,
      timestamp: new Date().toISOString(),
      cumulativeTotalCost: 0,
    });

    expect(received).toHaveLength(1);
  });

  test('getSnapshots returns copies of all snapshots', () => {
    server.processEvent({
      jobId: 'job-1',
      channelName: 'Cyan',
      consumedPicoliters: 100,
      consumedMillilitres: 0.0001,
      costPerLitre: 45.0,
      totalCost: 0.0000045,
      timestamp: '2025-01-01T00:00:00.000Z',
      cumulativeTotalCost: 0,
    });

    server.processEvent({
      jobId: 'job-1',
      channelName: 'Magenta',
      consumedPicoliters: 200,
      consumedMillilitres: 0.0002,
      costPerLitre: 52.0,
      totalCost: 0.0000104,
      timestamp: '2025-01-01T00:00:01.000Z',
      cumulativeTotalCost: 0,
    });

    const snapshots = server.getSnapshots();
    expect(snapshots).toHaveLength(2);
    expect(snapshots[0]!.channels).toHaveLength(1);
    expect(snapshots[1]!.channels).toHaveLength(2);
  });

  test('createServiceDefinition returns valid gRPC definition', () => {
    const def = server.createServiceDefinition();
    const keys = Object.keys(def);
    expect(keys.some(k => k.includes('StreamFluidCosts'))).toBe(true);
    expect(keys.some(k => k.includes('GetFluidCostSnapshot'))).toBe(true);
  });

  test('getHandlers returns StreamFluidCosts and GetFluidCostSnapshot', () => {
    const handlers = server.getHandlers();
    expect(typeof handlers.StreamFluidCosts).toBe('function');
    expect(typeof handlers.GetFluidCostSnapshot).toBe('function');
  });
});
