// ─────────────────────────────────────────────────────────────────────────────
// Hybrid Step Executor
// Routes pipeline steps to either a live gRPC service (@titan/networking) or an
// in-process fallback where no service exists (import-authority, titan-rip and
// plotvision do not expose RPC endpoints in this monorepo yet).
//
// gRPC routes:  truepath/OptimisePath (+ OptimizeCutPath alias), devicesync/SendJob
// Local routes: import-authority/ScanFile, titanrippen/RipJob, plotvision/DetectMarks
// ─────────────────────────────────────────────────────────────────────────────
import * as fs from 'fs';
import path from 'path';
import * as grpc from '@grpc/grpc-js';
import { createLogger, SERVICE_PORTS } from '@titan/common';
import type { truepath as tp } from '@titan/networking';
import type { SendJobRequest, SendJobResponse, ListDevicesResponse } from '@titan/networking';
import type { QueuedJob } from '../queue/job-queue.js';
import type { StepResult } from './pipeline-worker.js';

const log = createLogger('titanflow:step-executor');

export type StepExecutor = (service: string, rpc: string, job: QueuedJob, stepName: string) => Promise<StepResult>;

export interface CallRpc {
  <Req, Res>(
    rpcFn: (req: Req, deadline: grpc.Deadline, cb: grpc.requestCallback<Res>) => grpc.ClientUnaryCall,
    request: Req,
    opts?: { deadlineMs?: number; serviceName?: string; retries?: number },
  ): Promise<Res>;
}

/** Structural subset of the generated TruePathClient used by the executor. */
export interface TruePathLike {
  optimizeCutPath(
    request: tp.OptimizeCutPathRequest,
    metadata: grpc.Metadata,
    options: Partial<grpc.CallOptions>,
    callback: grpc.requestCallback<tp.OptimizeCutPathResponse>,
  ): grpc.ClientUnaryCall;
}

/** Structural subset of DeviceSyncClient (high-level promise wrapper). */
export interface DeviceSyncLike {
  sendJob(request: SendJobRequest, deadlineMs?: number): Promise<SendJobResponse>;
  listDevices(deadlineMs?: number): Promise<ListDevicesResponse>;
}

export interface StepExecutorOptions {
  host?: string;
  truepathPort?: number;
  devicesyncPort?: number;
  /** Inject the low-level RPC wrapper (defaults to @titan/networking callRpc). */
  rpc?: CallRpc;
  /** Inject the TruePath gRPC client (defaults to a fresh TruePathClient). */
  truepathRaw?: TruePathLike;
  /** Inject the DeviceSync client (defaults to DeviceSyncClient.connect). */
  devicesync?: DeviceSyncLike;
  /** Maximum acceptable import file size in bytes. */
  maxImportBytes?: number;
}

const ALLOWED_IMPORT_EXTENSIONS = new Set([
  '.pdf', '.png', '.jpg', '.jpeg', '.tif', '.tiff', '.svg', '.ai', '.eps', '.bmp', '.webp', '.gif', '.ps',
]);
const DEFAULT_MAX_IMPORT_BYTES = 100 * 1024 * 1024;
const TRUEPATH_DEADLINE_MS = 45_000;
const SENDJOB_DEADLINE_MS = 120_000;
const LIST_DEVICES_DEADLINE_MS = 8_000;

function numMeta(meta: Record<string, string>, key: string, fallback: number): number {
  const v = Number(meta[key]);
  return Number.isFinite(v) ? v : fallback;
}

function toPoint(v: unknown): tp.Point {
  const obj = (v ?? {}) as { x?: unknown; y?: unknown };
  const arr = Array.isArray(v) ? v : [];
  const x = Number(obj.x ?? arr[0] ?? 0);
  const y = Number(obj.y ?? arr[1] ?? 0);
  return { x: Number.isFinite(x) ? x : 0, y: Number.isFinite(y) ? y : 0 };
}

/** Accepts either a bare point array [[x,y],...] or {points:[...], closed, layer, ...}. */
function toPathInput(v: unknown): tp.PathInput | null {
  if (!v || typeof v !== 'object') return null;
  const obj = v as Record<string, unknown>;
  const rawPoints = Array.isArray(obj.points) ? obj.points : Array.isArray(v) ? v : [];
  const points = rawPoints.map(toPoint);
  if (points.length < 2) return null;
  return {
    points,
    closed: obj.closed !== undefined ? Boolean(obj.closed) : true,
    layer: typeof obj.layer === 'string' ? obj.layer : undefined,
    bladeOffset: obj.bladeOffset !== undefined ? Number(obj.bladeOffset) : undefined,
    overcut: obj.overcut !== undefined ? Number(obj.overcut) : undefined,
  };
}

/** Geometry for truepath arrives as a JSON string under metadata['paths']. */
function parsePaths(meta: Record<string, string>): tp.PathInput[] {
  const raw = meta['paths'];
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const out: tp.PathInput[] = [];
    for (const item of parsed) {
      const pi = toPathInput(item);
      if (pi) out.push(pi);
    }
    return out;
  } catch {
    return [];
  }
}

function resolveDeviceId(job: QueuedJob, meta: Record<string, string>): string | undefined {
  return job.deviceId ?? meta['deviceId'] ?? meta['device_id'] ?? undefined;
}

function encodePayload(job: QueuedJob, meta: Record<string, string>): Buffer {
  const explicit = meta['payload'];
  if (explicit) return Buffer.from(explicit, 'base64');
  if (job.assetPaths.length === 1) return fs.readFileSync(job.assetPaths[0]!);
  const manifest = job.assetPaths.map(p => ({
    name: path.basename(p),
    data: fs.readFileSync(p).toString('base64'),
  }));
  return Buffer.from(JSON.stringify(manifest));
}

async function runImportScan(job: QueuedJob, maxBytes: number): Promise<StepResult> {
  const scanned: Array<Record<string, unknown>> = [];
  const missing: string[] = [];
  let rejected: string | null = null;
  for (const asset of job.assetPaths) {
    let st: fs.Stats;
    try {
      st = fs.statSync(asset);
    } catch {
      missing.push(asset);
      continue;
    }
    const ext = path.extname(asset).toLowerCase();
    if (!ALLOWED_IMPORT_EXTENSIONS.has(ext)) {
      rejected = `Unsupported file type '${ext}' (${asset})`;
      break;
    }
    if (st.size <= 0) {
      rejected = `File is empty (${asset})`;
      break;
    }
    if (st.size > maxBytes) {
      rejected = `File exceeds ${maxBytes}-byte import cap (${asset})`;
      break;
    }
    scanned.push({ path: asset, bytes: st.size });
  }
  if (rejected) return { success: false, error: `Preflight failed: ${rejected}` };
  if (missing.length > 0) {
    return { success: false, error: `Preflight failed: asset(s) not found: ${missing.join(', ')}` };
  }
  return {
    success: true,
    output: {
      authority: 'import-authority',
      scanned,
      sources: scanned.length,
      byteTotal: scanned.reduce((sum, s) => sum + (s.bytes as number), 0),
    },
  };
}

/**
 * In-process stand-in until the Titan RIP engine is exposed over gRPC.
 * Performs real file validation and reports what a spool would rasterise.
 */
async function runRipFallback(job: QueuedJob): Promise<StepResult> {
  if (job.assetPaths.length === 0) return { success: false, error: 'RipJob: no assets to rasterise' };
  const missing: string[] = [];
  for (const asset of job.assetPaths) {
    try {
      fs.statSync(asset);
    } catch {
      missing.push(asset);
    }
  }
  if (missing.length > 0) return { success: false, error: `RipJob: asset(s) not found: ${missing.join(', ')}` };
  const resolution = numMeta(job.metadata, 'resolution', 300);
  return {
    success: true,
    output: {
      engine: 'titan-rip (in-process fallback)',
      assets: job.assetPaths.map(a => path.basename(a)),
      resolution,
      status: 'simulated',
      note: 'No titan-rip gRPC service registered; step resolved in-process',
    },
  };
}

/** No camera feed is attached to the pipeline, so marks are never present. */
async function runDetectMarksFallback(): Promise<StepResult> {
  return {
    success: true,
    output: {
      marksDetected: false,
      source: 'in-process fallback',
      note: 'No registration-mark camera feed attached to pipeline',
    },
  };
}

async function runOptimise(rpc: CallRpc, raw: TruePathLike, job: QueuedJob): Promise<StepResult> {
  const meta = job.metadata;
  const paths = parsePaths(meta);
  const request: tp.OptimizeCutPathRequest = {
    paths,
    outputFormat: numMeta(meta, 'outputFormat', 0),
    bladeOffset: numMeta(meta, 'bladeOffset', 0.25),
    overcut: numMeta(meta, 'overcut', 0.5),
    cornerSmooth: meta['cornerSmooth'] === 'true',
    perforation: meta['perforation'] === 'true',
    sequencer: meta['sequencer'] !== 'false',
  };
  const adapter = (req: tp.OptimizeCutPathRequest, deadline: grpc.Deadline, cb: grpc.requestCallback<tp.OptimizeCutPathResponse>): grpc.ClientUnaryCall =>
    raw.optimizeCutPath(req, new grpc.Metadata(), { deadline }, cb);
  const res = await rpc(adapter, request, { deadlineMs: TRUEPATH_DEADLINE_MS, serviceName: 'truepath', retries: 1 });
  const head = res.optimizedPaths?.[0];
  log.info('TruePath optimisation complete', {
    pathCount: head?.pathCount ?? paths.length,
    originalLength: res.stats?.originalLength,
    optimizedLength: res.stats?.optimizedLength,
  });
  return {
    success: true,
    output: {
      service: 'truepath',
      format: head?.format ?? '',
      bytes: head?.data?.length ?? 0,
      pathCount: head?.pathCount ?? paths.length,
      stats: res.stats,
    },
  };
}

async function runSendJob(devicesync: DeviceSyncLike, job: QueuedJob): Promise<StepResult> {
  const meta = job.metadata;
  let deviceId = resolveDeviceId(job, meta);
  if (!deviceId) {
    try {
      const listing = await devicesync.listDevices(LIST_DEVICES_DEADLINE_MS);
      deviceId = (listing.devices ?? []).find(d => d.connected)?.deviceId;
    } catch {
      log.warn('Device auto-discovery failed while resolving SendJob target');
    }
  }
  if (!deviceId) {
    return { success: false, error: 'SendJob: no target device (job.deviceId unset and no connected devices)' };
  }
  if (job.assetPaths.length === 0 && !meta['payload']) {
    return { success: false, error: 'SendJob: job has no assets and no payload to spool' };
  }
  let payload: Buffer;
  try {
    payload = encodePayload(job, meta);
  } catch (e) {
    return { success: false, error: `SendJob: ${e instanceof Error ? e.message : String(e)}` };
  }
  const request: SendJobRequest = { deviceId, jobId: meta['jobId'] ?? '', data: payload.toString('base64') };
  const res = await devicesync.sendJob(request, SENDJOB_DEADLINE_MS);
  if (!res.success) return { success: false, error: 'SendJob: device rejected the job' };
  log.info('Job spooled to device', { deviceId, jobId: res.jobId, bytes: payload.length });
  return { success: true, output: { deviceId, jobId: res.jobId, bytesSent: payload.length } };
}

/**
 * Builds the hybrid executor. gRPC clients and the RPC wrapper are created
 * lazily on first use so construction stays side-effect free (and testable
 * with injected fakes).
 */
export function createStepExecutor(opts: StepExecutorOptions = {}): StepExecutor {
  const host = opts.host ?? 'localhost';
  const truepathPort = opts.truepathPort ?? SERVICE_PORTS.TRUEPATH;
  const devicesyncPort = opts.devicesyncPort ?? SERVICE_PORTS.DEVICESYNC;
  const maxImportBytes = opts.maxImportBytes ?? DEFAULT_MAX_IMPORT_BYTES;

  let rpc = opts.rpc;
  let truepathRaw = opts.truepathRaw;
  let devicesync = opts.devicesync;
  let initError: string | null = null;

  async function ensureGrpc(): Promise<void> {
    if (initError || (rpc && truepathRaw && devicesync)) return;
    try {
      const net = await import('@titan/networking');
      rpc ??= net.callRpc;
      if (!truepathRaw) {
        const raw = new net.truepath.TruePathClient(`${host}:${truepathPort}`, grpc.credentials.createInsecure());
        truepathRaw = raw;
      }
      devicesync ??= net.DeviceSyncClient.connect(host, devicesyncPort);
    } catch (e) {
      initError = e instanceof Error ? e.message : String(e);
      log.error('Failed to initialise gRPC step clients', e instanceof Error ? e : new Error(String(e)));
    }
  }

  return async (service, rpcName, job, stepName) => {
    try {
      switch (service) {
        case 'import-authority':
          if (rpcName === 'ScanFile') return await runImportScan(job, maxImportBytes);
          break;
        case 'titanrippen':
          if (rpcName === 'RipJob') return await runRipFallback(job);
          break;
        case 'plotvision':
          if (rpcName === 'DetectMarks') return await runDetectMarksFallback();
          break;
        case 'devicesync':
          if (rpcName === 'SendJob') {
            await ensureGrpc();
            if (!devicesync) return { success: false, error: `SendJob: unable to create DeviceSync client${initError ? ` — ${initError}` : ''}` };
            return await runSendJob(devicesync, job);
          }
          break;
        case 'truepath':
          if (rpcName === 'OptimisePath' || rpcName === 'OptimizeCutPath') {
            await ensureGrpc();
            if (!rpc || !truepathRaw) {
              return { success: false, error: `OptimisePath: unable to create TruePath client${initError ? ` — ${initError}` : ''}` };
            }
            return await runOptimise(rpc, truepathRaw, job);
          }
          break;
      }
      return { success: false, error: `No step executor registered for '${service}/${rpcName}'` };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      log.warn('Step failed', { service, rpc: rpcName, step: stepName, error: msg });
      return { success: false, error: `${service}/${stepName}: ${msg}` };
    }
  };
}