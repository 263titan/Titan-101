import * as grpc from '@grpc/grpc-js';
import http from 'http';
import { createLogger, SERVICE_PORTS, DEFAULT_BLADE_OFFSET_MM, DEFAULT_OVERCUT_MM } from '@titan/common';

const log = createLogger('truepath');
const PORT = SERVICE_PORTS.TRUEPATH;

interface Point { x: number; y: number }
interface PathInput { points: Point[]; closed: boolean; layer?: string; bladeOffset?: number; overcut?: number }
interface PathResult { data: string; format: string; pathCount: number }
interface Bounds { minX: number; minY: number; maxX: number; maxY: number }

function pathLength(points: Point[]): number {
  let len = 0;
  for (let i = 1; i < points.length; i++) {
    const dx = points[i]!.x - points[i - 1]!.x;
    const dy = points[i]!.y - points[i - 1]!.y;
    len += Math.sqrt(dx * dx + dy * dy);
  }
  if (points.length > 1) {
    const dx = points[0]!.x - points[points.length - 1]!.x;
    const dy = points[0]!.y - points[points.length - 1]!.y;
    len += Math.sqrt(dx * dx + dy * dy);
  }
  return len;
}

function nearestNeighborOrder(paths: PathInput[]): number[] {
  const n = paths.length;
  if (n <= 1) return [0];
  const centroids: Point[] = paths.map(p => {
    const cx = p.points.reduce((s, pt) => s + pt.x, 0) / p.points.length;
    const cy = p.points.reduce((s, pt) => s + pt.y, 0) / p.points.length;
    return { x: cx, y: cy };
  });
  const visited = new Set<number>();
  const order: number[] = [];
  let current = 0;
  visited.add(0);
  order.push(0);
  while (order.length < n) {
    let best = -1;
    let bestDist = Infinity;
    const { x: cx, y: cy } = centroids[current]!;
    for (let i = 0; i < n; i++) {
      if (visited.has(i)) continue;
      const dx = centroids[i]!.x - cx;
      const dy = centroids[i]!.y - cy;
      const d = dx * dx + dy * dy;
      if (d < bestDist) { bestDist = d; best = i; }
    }
    if (best === -1) break;
    visited.add(best);
    order.push(best);
    current = best;
  }
  return order;
}

function formatHPGL2(paths: PathInput[], order: number[]): string {
  const lines: string[] = [];
  lines.push('IN;SP1;');
  let prevX = 0;
  let prevY = 0;
  for (const idx of order) {
    const path = paths[idx]!;
    if (path.points.length === 0) continue;
    const x0 = Math.round(path.points[0]!.x * 40);
    const y0 = Math.round(path.points[0]!.y * 40);
    lines.push(`PU${prevX},${prevY};PD${x0},${y0};`);
    for (let i = 1; i < path.points.length; i++) {
      const x = Math.round(path.points[i]!.x * 40);
      const y = Math.round(path.points[i]!.y * 40);
      lines.push(`PD${x},${y};`);
    }
    if (path.closed && path.points.length > 2) {
      lines.push(`PD${x0},${y0};`);
    }
    prevX = x0; prevY = y0;
  }
  lines.push('SP0;IN;');
  return lines.join('\n');
}

function formatGPGL(paths: PathInput[], order: number[]): string {
  const lines: string[] = [];
  for (const idx of order) {
    const path = paths[idx]!;
    if (path.points.length === 0) continue;
    if (path.closed) lines.push('SP1;');
    else lines.push('SP2;');
    for (const pt of path.points) {
      lines.push(`PU${Math.round(pt.x * 1000)},${Math.round(pt.y * 1000)};`);
    }
    lines.push('PD;');
  }
  lines.push('SP0;');
  return lines.join('\n');
}

function computeBounds(paths: PathInput[]): Bounds {
  let minX = Infinity; let minY = Infinity;
  let maxX = -Infinity; let maxY = -Infinity;
  for (const path of paths) {
    for (const pt of path.points) {
      if (pt.x < minX) minX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y > maxY) maxY = pt.y;
    }
  }
  return { minX, minY, maxX, maxY };
}

async function main(): Promise<void> {
  const server = new grpc.Server();
  const mkMethod = (p: string) => ({
    path: p, requestStream: false, responseStream: false,
    requestSerialize: (r: unknown) => Buffer.from(JSON.stringify(r)),
    requestDeserialize: (b: Buffer) => JSON.parse(b.toString()) as unknown,
    responseSerialize: (r: unknown) => Buffer.from(JSON.stringify(r)),
    responseDeserialize: (b: Buffer) => JSON.parse(b.toString()) as unknown,
  });

  server.addService({
    OptimizeCutPath: mkMethod('/titan.truepath.v1.TruePath/OptimizeCutPath'),
    GetDefaultConfig: mkMethod('/titan.truepath.v1.TruePath/GetDefaultConfig'),
    EstimateJob: mkMethod('/titan.truepath.v1.TruePath/EstimateJob'),
  } as unknown as grpc.ServiceDefinition, {
    OptimizeCutPath: (call: grpc.ServerUnaryCall<{
      paths: PathInput[];
      outputFormat: 'hpgl2' | 'gpgl' | 'binary';
      bladeOffset: number;
      overcut: number;
      cornerSmooth: boolean;
      perforation: boolean;
      perforationLength?: number;
      sequencer: boolean;
    }, unknown>, cb: grpc.sendUnaryData<unknown>) => {
      try {
        const req = call.request;
        const originalLength = req.paths.reduce((s, p) => s + pathLength(p.points), 0);

        let order: number[];
        if (req.sequencer && req.paths.length > 1) {
          order = nearestNeighborOrder(req.paths);
        } else {
          order = req.paths.map((_, i) => i);
        }

        const bladeOffset = req.bladeOffset ?? DEFAULT_BLADE_OFFSET_MM;
        const overcut = req.overcut ?? DEFAULT_OVERCUT_MM;

        let data: string;
        let format: string;
        if (req.outputFormat === 'hpgl2') {
          data = formatHPGL2(req.paths, order);
          format = 'hpgl2';
        } else if (req.outputFormat === 'gpgl') {
          data = formatGPGL(req.paths, order);
          format = 'gpgl';
        } else {
          data = formatHPGL2(req.paths, order);
          format = 'binary';
        }

        const sequencedLength = (() => {
          let len = 0;
          for (let i = 0; i < order.length; i++) {
            len += pathLength(req.paths[order[i]!]!.points);
          }
          return len;
        })();

        const optimizedPaths: PathResult[] = [{
          data,
          format,
          pathCount: req.paths.length,
        }];

        cb(null, {
          optimizedPaths,
          stats: {
            originalLength: Math.round(originalLength * 100) / 100,
            optimizedLength: Math.round(sequencedLength * 100) / 100,
            travelSaved: Math.round((originalLength - sequencedLength) * 100) / 100,
          },
        });
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        log.error('OptimizeCutPath failed', new Error(msg));
        cb({ code: grpc.status.INTERNAL, message: msg });
      }
    },

    GetDefaultConfig: (_: unknown, cb: grpc.sendUnaryData<unknown>) => {
      try {
        cb(null, {
          bladeOffset: DEFAULT_BLADE_OFFSET_MM,
          overcut: DEFAULT_OVERCUT_MM,
          cornerSmooth: true,
          perforation: false,
          sequencer: true,
          outputFormat: 'hpgl2',
        });
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        cb({ code: grpc.status.INTERNAL, message: msg });
      }
    },

    EstimateJob: (call: grpc.ServerUnaryCall<{
      paths: PathInput[];
      bladeOffset: number;
    }, unknown>, cb: grpc.sendUnaryData<unknown>) => {
      try {
        const req = call.request;
        const estimatedLength = req.paths.reduce((s, p) => s + pathLength(p.points), 0);
        const bounds = computeBounds(req.paths);
        cb(null, {
          estimatedLength: Math.round(estimatedLength * 100) / 100,
          pathCount: req.paths.length,
          bounds,
        });
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        cb({ code: grpc.status.INTERNAL, message: msg });
      }
    },
  });

  await new Promise<void>((resolve, reject) => {
    server.bindAsync(`0.0.0.0:${PORT}`, grpc.ServerCredentials.createInsecure(), (err) => {
      if (err) { reject(err); return; }
      log.info('TruePath listening', { port: PORT });
      resolve();
    });
  });

  const healthPort = PORT + 1000;
  const healthServer = http.createServer((_req, res) => {
    if (_req.method === 'GET' && _req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', service: 'truepath', timestamp: new Date().toISOString() }));
    } else {
      res.writeHead(404);
      res.end();
    }
  });
  healthServer.listen(healthPort, '0.0.0.0', () => {
    log.info('Health check endpoint listening', { port: healthPort });
  });

  const shutdown = async () => {
    await new Promise<void>(r => server.tryShutdown(() => r()));
    process.exit(0);
  };
  process.on('uncaughtException', (err) => {
    console.error('[FATAL] Uncaught exception in truepath:', err);
    process.exit(1);
  });
  process.on('unhandledRejection', (reason) => {
    console.error('[FATAL] Unhandled rejection in truepath:', reason);
    process.exit(1);
  });
  process.on('SIGTERM', () => void shutdown());
  process.on('SIGINT', () => void shutdown());
  log.info('TruePath ready');
}

main().catch((e: unknown) => { log.error('TruePath fatal', e instanceof Error ? e : new Error(String(e))); process.exit(1); });
