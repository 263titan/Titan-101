import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { createStepExecutor, type CallRpc, type DeviceSyncLike, type TruePathLike } from './step-executor';
import type { QueuedJob } from '../queue/job-queue';

const baseJob: QueuedJob = {
  id: 'job-1',
  pipelineId: 'cut-basic',
  assetPaths: [],
  metadata: {},
  priority: 'normal',
  status: 'pending',
  attempt: 0,
  maxAttempts: 3,
  enqueuedAt: new Date().toISOString(),
  progress: 0,
  currentStep: 'queued',
};

const rpcOk: CallRpc = async (_fn, _req, _opts) => ({}) as never;

function truepathRawOf(response: unknown): TruePathLike {
  return {
    optimizeCutPath: (_req, _meta, _opts, cb) => {
      cb(null, response as never);
      return { cancel: () => {} } as never;
    },
  };
}

function rpcCapturing(capture: { lastRequest: unknown; opts: Record<string, unknown> }): CallRpc {
  return async (fn, request, opts) => {
    capture.lastRequest = request;
    capture.opts = opts ?? {};
    const deadline = new Date(Date.now() + 45_000);
    const res = await new Promise((resolve, reject) => fn(request as never, deadline, (err, r) => (err ? reject(err) : resolve(r))));
    return res as never;
  };
}

describe('createStepExecutor()', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'titanflow-step-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  test('import-authority/ScanFile validates a real file', async () => {
    const file = path.join(tmpDir, 'a.pdf');
    fs.writeFileSync(file, 'hello');
    const job = { ...baseJob, assetPaths: [file] };
    const executor = createStepExecutor();
    const result = await executor('import-authority', 'ScanFile', job, 'preflight');
    expect(result.success).toBe(true);
    expect(result.output).toMatchObject({ sources: 1, authority: 'import-authority' });
  });

  test('import-authority/ScanFile rejects a missing asset', async () => {
    const job = { ...baseJob, assetPaths: [path.join(tmpDir, 'gone.png')] };
    const executor = createStepExecutor();
    const result = await executor('import-authority', 'ScanFile', job, 'preflight');
    expect(result.success).toBe(false);
    expect(result.error).toContain('not found');
  });

  test('import-authority/ScanFile rejects an unsupported extension', async () => {
    const file = path.join(tmpDir, 'data.bin');
    fs.writeFileSync(file, Buffer.alloc(16));
    const job = { ...baseJob, assetPaths: [file] };
    const executor = createStepExecutor({ maxImportBytes: 1024 });
    const result = await executor('import-authority', 'ScanFile', job, 'preflight');
    expect(result.success).toBe(false);
    expect(result.error).toContain('Unsupported file type');
  });

  test('titanrippen/RipJob fallback succeeds and flags in-process resolution', async () => {
    const file = path.join(tmpDir, 'art.pdf');
    fs.writeFileSync(file, 'x');
    const job = { ...baseJob, assetPaths: [file], metadata: { resolution: '600' } };
    const executor = createStepExecutor();
    const result = await executor('titanrippen', 'RipJob', job, 'rip');
    expect(result.success).toBe(true);
    expect(result.output).toMatchObject({ resolution: 600, status: 'simulated' });
  });

  test('titanrippen/RipJob fallback fails on missing asset', async () => {
    const job = { ...baseJob, assetPaths: [path.join(tmpDir, 'nope.pdf')] };
    const executor = createStepExecutor();
    const result = await executor('titanrippen', 'RipJob', job, 'rip');
    expect(result.success).toBe(false);
    expect(result.error).toContain('asset(s) not found');
  });

  test('plotvision/DetectMarks fallback reports no marks', async () => {
    const executor = createStepExecutor();
    const result = await executor('plotvision', 'DetectMarks', baseJob, 'align');
    expect(result.success).toBe(true);
    expect(result.output).toMatchObject({ marksDetected: false });
  });

  test('unknown service/rpc returns failure without throwing', async () => {
    const executor = createStepExecutor();
    const result = await executor('spotty', 'Nope', baseJob, 'x');
    expect(result.success).toBe(false);
    expect(result.error).toContain('No step executor registered');
  });

  test('truepath/OptimisePath routes parsed paths to the injected client', async () => {
    const capture: { lastRequest: unknown; opts: Record<string, unknown> } = { lastRequest: null, opts: {} };
    const executor = createStepExecutor({
      devicesync: { sendJob: async () => ({ success: true, jobId: 'j' }), listDevices: async () => ({ devices: [] }) },
      truepathRaw: truepathRawOf({
        optimizedPaths: [{ data: 'hp', format: 'hpgl2', pathCount: 2 }],
        stats: { originalLength: 10, optimizedLength: 9, travelSaved: 1 },
      }),
      rpc: rpcCapturing(capture),
    });
    const job: QueuedJob = {
      ...baseJob,
      pipelineId: 'cut-basic',
      metadata: {
        paths: JSON.stringify([
          { points: [[0, 0], [10, 0], [10, 10], [0, 10]], closed: true },
          { points: [[20, 20], [30, 20] as [number, number]] },
        ]),
        bladeOffset: '0.3',
      },
    };
    const result = await executor('truepath', 'OptimisePath', job, 'optimise');
    expect(result.success).toBe(true);
    expect(result.output).toMatchObject({ service: 'truepath', pathCount: 2 });
    const req = capture.lastRequest as { paths: Array<{ points: { x: number; y: number }[] }> };
    expect(req.paths).toHaveLength(2);
    expect(req.paths[0]!.points).toHaveLength(4);
    expect(capture.opts.retries).toBe(1);
  });

  test('truepath/OptimizeCutPath alias routes to the RPC', async () => {
    const capture: { lastRequest: unknown; opts: Record<string, unknown> } = { lastRequest: null, opts: {} };
    const executor = createStepExecutor({
      truepathRaw: truepathRawOf({ optimizedPaths: [], stats: undefined }),
      rpc: rpcCapturing(capture),
    });
    const job: QueuedJob = { ...baseJob, metadata: { paths: '[]' } };
    const result = await executor('truepath', 'OptimizeCutPath', job, 'optimise');
    expect(result.success).toBe(true);
  });

  test('truepath without paths returns success with zero count', async () => {
    const executor = createStepExecutor({
      truepathRaw: truepathRawOf({ optimizedPaths: [], stats: undefined }),
      rpc: rpcOk,
    });
    const result = await executor('truepath', 'OptimisePath', baseJob, 'optimise');
    expect(result.success).toBe(true);
    expect(result.output).toMatchObject({ pathCount: 0 });
  });

  test('devicesync/SendJob spools a local file to a device', async () => {
    const file = path.join(tmpDir, 'job.rtl');
    fs.writeFileSync(file, Buffer.from([1, 2, 3, 4]));
    const sent: Array<{ deviceId: string; data: string }> = [];
    const devicesync: DeviceSyncLike = {
      sendJob: async (req) => {
        sent.push({ deviceId: req.deviceId, data: req.data });
        return { success: true, jobId: 'spool-1' };
      },
      listDevices: async () => ({ devices: [] }),
    };
    const executor = createStepExecutor({ devicesync });
    const job: QueuedJob = {
      ...baseJob,
      assetPaths: [file],
      metadata: { pick: 'tape' },
      deviceId: 'dev-42',
    };
    const result = await executor('devicesync', 'SendJob', job, 'print');
    expect(result.success).toBe(true);
    expect(result.output).toMatchObject({ deviceId: 'dev-42', jobId: 'spool-1', bytesSent: 4 });
    expect(sent[0]!.deviceId).toBe('dev-42');
    expect(Buffer.from(sent[0]!.data, 'base64')).toEqual(Buffer.from([1, 2, 3, 4]));
  });

  test('devicesync/SendJob auto-discovers a connected device', async () => {
    const devicesync: DeviceSyncLike = {
      listDevices: async () => ({ devices: [{ deviceId: 'auto-9', vendor: 'rol', model: 'cut', type: 'cutter', connected: true }, { deviceId: 'off-1', vendor: 'rol', model: 'cut', type: 'cutter', connected: false }] }),
      sendJob: async (req) => ({ success: true, jobId: req.jobId }),
    };
    const executor = createStepExecutor({ devicesync });
    const file = path.join(tmpDir, 'x.plt');
    fs.writeFileSync(file, 'IN;PU;');
    const job = { ...baseJob, assetPaths: [file], metadata: {} };
    const result = await executor('devicesync', 'SendJob', job, 'cut');
    expect(result.success).toBe(true);
    expect(result.output).toMatchObject({ deviceId: 'auto-9' });
  });

  test('devicesync/SendJob fails without any device', async () => {
    const devicesync: DeviceSyncLike = {
      listDevices: async () => ({ devices: [] }),
      sendJob: async () => ({ success: false, jobId: '' }),
    };
    const executor = createStepExecutor({ devicesync });
    const result = await executor('devicesync', 'SendJob', baseJob, 'cut');
    expect(result.success).toBe(false);
    expect(result.error).toContain('no target device');
  });

  test('devicesync/SendJob returns failure when the device rejects softly', async () => {
    const devicesync: DeviceSyncLike = {
      listDevices: async () => ({ devices: [{ deviceId: 'd1', vendor: 'rol', model: 'cut', type: 'cutter', connected: true }] }),
      sendJob: async () => ({ success: false, jobId: '' }),
    };
    const executor = createStepExecutor({ devicesync });
    const file = path.join(tmpDir, 'y.rtl');
    fs.writeFileSync(file, 'raster');
    const job = { ...baseJob, assetPaths: [file], deviceId: 'd1' };
    const result = await executor('devicesync', 'SendJob', job, 'cut');
    expect(result.success).toBe(false);
    expect(result.error).toContain('rejected');
  });
});

describe('exported helpers (rpc wrapper shape)', () => {
  test('CallRpc callback-driven flow resolves the RPC response', async () => {
    const capture: { lastRequest: unknown; opts: Record<string, unknown> } = { lastRequest: null, opts: {} };
    const executor = createStepExecutor({
      truepathRaw: truepathRawOf({ optimizedPaths: [], stats: undefined }),
      rpc: rpcCapturing(capture),
    });
    const result = await executor('truepath', 'OptimisePath', baseJob, 'optimise');
    expect(result.success).toBe(true);
    expect(capture.opts.serviceName).toBe('truepath');
  });
});