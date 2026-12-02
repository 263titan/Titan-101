describe('exact native geometry bridge', () => {
  const subject = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }];
  const clip = [{ x: 5, y: 5 }, { x: 15, y: 5 }, { x: 15, y: 15 }, { x: 5, y: 15 }];

  function loadBridge(engine?: Record<string, (...args: unknown[]) => Promise<unknown>>) {
    jest.resetModules();
    if (engine) {
      Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: { titanPlotsync: { engine } },
      });
    } else {
      Reflect.deleteProperty(globalThis, 'window');
    }
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('./engine-bridge') as typeof import('./engine-bridge');
  }

  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'window');
    jest.resetModules();
  });

  it('fails closed when the native bridge is unavailable', async () => {
    const bridge = loadBridge();
    await expect(bridge.exactBooleanOperation(subject, clip, 'union')).resolves.toMatchObject({
      polygons: [], exact: false, source: 'unavailable',
    });
  });

  it('preserves a successful empty native result as exact', async () => {
    const bridge = loadBridge({
      booleanOperation: async () => ({ success: true, polygons: [] }),
    });
    await expect(bridge.exactBooleanOperation(subject, clip, 'intersect')).resolves.toEqual({
      polygons: [], exact: true, source: 'native-rust',
    });
  });

  it('rejects malformed native polygon coordinates', async () => {
    const bridge = loadBridge({
      booleanOperation: async () => ({
        success: true,
        polygons: [[{ x: 0, y: 0 }, { x: Number.NaN, y: 1 }, { x: 2, y: 2 }]],
      }),
    });
    await expect(bridge.exactBooleanOperation(subject, clip, 'union')).resolves.toMatchObject({
      polygons: [], exact: false, source: 'unavailable',
    });
  });

  it('does not invoke native operations for invalid inputs', async () => {
    const booleanOperation = jest.fn(async () => ({ success: true, polygons: [] }));
    const offsetPolygon = jest.fn(async () => ({ success: true, polygons: [] }));
    const bridge = loadBridge({ booleanOperation, offsetPolygon });

    await bridge.exactBooleanOperation([{ x: 0, y: 0 }], clip, 'union');
    await bridge.exactOffsetPolygon(subject, 5, 'round', 0);
    expect(booleanOperation).not.toHaveBeenCalled();
    expect(offsetPolygon).not.toHaveBeenCalled();
  });

  it('reports IPC failures without substituting approximate geometry', async () => {
    const bridge = loadBridge({
      offsetPolygon: async () => { throw new Error('IPC unavailable'); },
    });
    await expect(bridge.exactOffsetPolygon(subject, 2)).resolves.toMatchObject({
      polygons: [], exact: false, source: 'unavailable', error: 'IPC unavailable',
    });
  });
});
