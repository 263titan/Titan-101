import * as grpc from '@grpc/grpc-js';
import http from 'http';
import { createLogger, SERVICE_PORTS, getHealthCheckPort } from '@titan/common';

const log = createLogger('plotvision');
const PORT = SERVICE_PORTS.PLOTVISION;

interface Point { x: number; y: number }

function decodeBase64Image(data: string): { pixels: Uint8Array; width: number; height: number } | null {
  try {
    const raw = Buffer.from(data, 'base64');
    if (raw.length < 4) return null;
    const width = (raw[0]! << 24) | (raw[1]! << 16) | (raw[2]! << 8) | raw[3]!;
    const height = (raw[4]! << 24) | (raw[5]! << 16) | (raw[6]! << 8) | raw[7]!;
    if (width <= 0 || height <= 0 || raw.length < 8 + width * height) return null;
    const pixels = new Uint8Array(raw.buffer, raw.byteOffset + 8, width * height);
    return { pixels, width, height };
  } catch {
    return null;
  }
}

function otsuThreshold(pixels: Uint8Array): number {
  const hist = new Uint32Array(256);
  for (let i = 0; i < pixels.length; i++) hist[pixels[i]!] = hist[pixels[i]!]! + 1;
  const total = pixels.length;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i]!;
  let sumB = 0;
  let wB = 0;
  let wF = 0;
  let maxVar = 0;
  let threshold = 0;
  for (let i = 0; i < 256; i++) {
    wB += hist[i]!;
    if (wB === 0) continue;
    wF = total - wB;
    if (wF === 0) break;
    sumB += i * hist[i]!;
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const varBetween = wB * wF * (mB - mF) * (mB - mF);
    if (varBetween > maxVar) { maxVar = varBetween; threshold = i; }
  }
  return threshold;
}

function findBlobs(binary: Uint8Array, width: number, height: number): Array<{ cx: number; cy: number; pixels: number; bounds: { x: number; y: number; w: number; h: number } }> {
  const visited = new Uint8Array(binary.length);
  const blobs: Array<{ cx: number; cy: number; pixels: number; bounds: { x: number; y: number; w: number; h: number } }> = [];
  const stack: number[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      if (binary[idx]! > 0 && visited[idx] === 0) {
        stack.push(idx);
        visited[idx] = 1;
        let minX = x; let maxX = x; let minY = y; let maxY = y;
        let sumX = 0; let sumY = 0; let count = 0;
        while (stack.length > 0) {
          const pi = stack.pop()!;
          const px = pi % width;
          const py = (pi / width) | 0;
          sumX += px; sumY += py; count++;
          if (px < minX) minX = px; if (px > maxX) maxX = px;
          if (py < minY) minY = py; if (py > maxY) maxY = py;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              if (dx === 0 && dy === 0) continue;
              const nx = px + dx;
              const ny = py + dy;
              if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
              const ni = ny * width + nx;
              if (binary[ni]! > 0 && visited[ni] === 0) {
                visited[ni] = 1;
                stack.push(ni);
              }
            }
          }
        }
        if (count >= 4) {
          blobs.push({ cx: sumX / count, cy: sumY / count, pixels: count, bounds: { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 } });
        }
      }
    }
  }
  return blobs;
}

function scorePattern(blob: { cx: number; cy: number; bounds: { x: number; y: number; w: number; h: number } }, width: number, height: number, markType: string): number {
  const aspect = blob.bounds.w / Math.max(blob.bounds.h, 1);
  const size = Math.sqrt(blob.bounds.w * blob.bounds.h);
  const centerDist = Math.sqrt((blob.cx / width - 0.5) ** 2 + (blob.cy / height - 0.5) ** 2);
  let score = 0;
  if (markType === 'cross') {
    score = (1 - Math.abs(aspect - 1) * 2) * 0.5 + (1 - centerDist) * 0.3 + Math.min(size / 50, 1) * 0.2;
  } else if (markType === 'circle') {
    score = (1 - Math.abs(aspect - 1) * 3) * 0.5 + (1 - centerDist) * 0.3 + Math.min(size / 40, 1) * 0.2;
  } else if (markType === 'triangle') {
    score = (1 - Math.abs(aspect - 0.866) * 2) * 0.5 + (1 - centerDist) * 0.3 + Math.min(size / 60, 1) * 0.2;
  } else {
    score = (1 - Math.abs(aspect - 1) * 2) * 0.4 + (1 - centerDist) * 0.3 + Math.min(size / 45, 1) * 0.3;
  }
  return Math.max(0, Math.min(1, score));
}

function sobelEdge(pixels: Uint8Array, width: number, height: number): Float64Array {
  const mag = new Float64Array(width * height);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = y * width + x;
      const gx = -pixels[idx - width - 1]! - 2 * pixels[idx - 1]! - pixels[idx + width - 1]!
               + pixels[idx - width + 1]! + 2 * pixels[idx + 1]! + pixels[idx + width + 1]!;
      const gy = -pixels[idx - width - 1]! - 2 * pixels[idx - width]! - pixels[idx - width + 1]!
               + pixels[idx + width - 1]! + 2 * pixels[idx + width]! + pixels[idx + width + 1]!;
      mag[idx] = Math.sqrt(gx * gx + gy * gy);
    }
  }
  return mag;
}

function traceContours(binary: Uint8Array, width: number, height: number): Array<{ points: Point[]; closed: boolean }> {
  const visited = new Uint8Array(binary.length);
  const contours: Array<{ points: Point[]; closed: boolean }> = [];
  const dirs = [[1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1], [0, 1], [1, 1]];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      if (binary[idx]! > 0 && visited[idx] === 0) {
        visited[idx] = 1;
        const pts: Point[] = [{ x, y }];
        let cx = x; let cy = y; let dir = 0;
        const maxPts = 50000;
        for (let iter = 0; iter < maxPts; iter++) {
          let found = false;
          for (let d = 0; d < 8; d++) {
            const nd = (dir + d) % 8;
            const nx = cx + dirs[nd]![0]!;
            const ny = cy + dirs[nd]![1]!;
            if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
            const ni = ny * width + nx;
            if (binary[ni]! > 0) {
              if (nx === x && ny === y && pts.length > 4) { found = true; dir = nd; break; }
              if (visited[ni] === 0) visited[ni] = 1;
              pts.push({ x: nx, y: ny });
              cx = nx; cy = ny; dir = (nd + 5) % 8; found = true; break;
            }
          }
          if (!found) break;
          if (cx === x && cy === y && pts.length > 4) break;
        }
        const closed = pts.length > 2 && pts[0]!.x === pts[pts.length - 1]!.x && pts[0]!.y === pts[pts.length - 1]!.y;
        const simplified = rdpSimplify(pts, 0.5);
        if (simplified.length >= 3) contours.push({ points: simplified, closed });
      }
    }
  }
  return contours;
}

function rdpSimplify(points: Point[], epsilon: number): Point[] {
  if (points.length <= 2) return points;
  let dmax = 0;
  let idx = 0;
  const first = points[0]!;
  const last = points[points.length - 1]!;
  for (let i = 1; i < points.length - 1; i++) {
    const d = perpendicularDist(points[i]!, first, last);
    if (d > dmax) { dmax = d; idx = i; }
  }
  if (dmax > epsilon) {
    const left = rdpSimplify(points.slice(0, idx + 1), epsilon);
    const right = rdpSimplify(points.slice(idx), epsilon);
    return [...left.slice(0, -1), ...right];
  }
  return [first, last];
}

function perpendicularDist(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.sqrt(dx * dx + dy * dy);
  if (len === 0) return Math.sqrt((p.x - a.x) ** 2 + (p.y - a.y) ** 2);
  return Math.abs(dy * p.x - dx * p.y + b.x * a.y - b.y * a.x) / len;
}

function contourArea(points: Point[]): number {
  if (points.length < 3) return 0;
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const j = (i + 1) % points.length;
    area += points[i]!.x * points[j]!.y;
    area -= points[j]!.x * points[i]!.y;
  }
  return Math.abs(area) / 2;
}

function contourPerimeter(points: Point[]): number {
  let perim = 0;
  for (let i = 0; i < points.length; i++) {
    const j = (i + 1) % points.length;
    const dx = points[j]!.x - points[i]!.x;
    const dy = points[j]!.y - points[i]!.y;
    perim += Math.sqrt(dx * dx + dy * dy);
  }
  return perim;
}

function computeHomography(src: Point[], dst: Point[]): number[] | null {
  if (src.length < 4) return null;
  const n = src.length;
  const A: number[][] = [];
  const B: number[] = [];
  for (let i = 0; i < n; i++) {
    const sx = src[i]!.x; const sy = src[i]!.y;
    const dx = dst[i]!.x; const dy = dst[i]!.y;
    A.push([sx, sy, 1, 0, 0, 0, -dx * sx, -dx * sy]);
    B.push(dx);
    A.push([0, 0, 0, sx, sy, 1, -dy * sx, -dy * sy]);
    B.push(dy);
  }
  const h = solveLeastSquares(A, B);
  if (!h || h.length < 9) return null;
  return [h[0]!, h[1]!, h[2]!, h[3]!, h[4]!, h[5]!, h[6]!, h[7]!, 1];
}

function solveLeastSquares(A: number[][], B: number[]): number[] | null {
  const m = A.length;
  const n = A[0]!.length;
  const AtA: number[][] = Array.from({ length: n }, () => new Array(n).fill(0));
  const AtB: number[] = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      let s = 0;
      for (let k = 0; k < m; k++) s += A[k]![i]! * A[k]![j]!;
      AtA[i]![j] = s;
    }
    let s = 0;
    for (let k = 0; k < m; k++) s += A[k]![i]! * B[k]!;
    AtB[i] = s;
  }
  return gaussJordan(AtA, AtB);
}

function gaussJordan(A: number[][], B: number[]): number[] | null {
  const n = A.length;
  const M = A.map((row, i) => [...row, B[i]!]);
  for (let col = 0; col < n; col++) {
    let maxRow = col;
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(M[row]![col]!) > Math.abs(M[maxRow]![col]!)) maxRow = row;
    }
    [M[col], M[maxRow]] = [M[maxRow]!, M[col]!];
    if (Math.abs(M[col]![col]!) < 1e-12) return null;
    const piv = M[col]![col]!;
    for (let j = col; j <= n; j++) M[col]![j] = M[col]![j]! / piv;
    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = M[row]![col]!;
      for (let j = col; j <= n; j++) M[row]![j] = M[row]![j]! - factor * M[col]![j]!;
    }
  }
  return M.map(row => row[n]!);
}

function applyHomography(H: number[], x: number, y: number): Point {
  const w = H[6]! * x + H[7]! * y + 1;
  return { x: (H[0]! * x + H[1]! * y + H[2]!) / w, y: (H[3]! * x + H[4]! * y + H[5]!) / w };
}

function estimateRadialDistortion(knownPoints: Array<{ image: Point; world: Point }>): { k1: number; k2: number; cx: number; cy: number; reprojectionError: number } {
  let cx = 0; let cy = 0;
  let sumX = 0; let sumY = 0;
  for (const p of knownPoints) { sumX += p.image.x; sumY += p.image.y; }
  cx = sumX / knownPoints.length;
  cy = sumY / knownPoints.length;

  const A: number[][] = [];
  const B: number[] = [];
  for (const p of knownPoints) {
    const dx = p.image.x - cx; const dy = p.image.y - cy;
    const r2 = dx * dx + dy * dy;
    const ux = p.world.x - cx; const uy = p.world.y - cy;
    A.push([dx * r2, dx * r2 * r2]);
    B.push(ux - dx);
    A.push([dy * r2, dy * r2 * r2]);
    B.push(uy - dy);
  }
  const sol = solveLeastSquares(A, B);
  const k1 = sol ? sol[0]! : 0;
  const k2 = sol ? sol[1]! : 0;

  let reprojectionError = 0;
  for (const p of knownPoints) {
    const dx = p.image.x - cx; const dy = p.image.y - cy;
    const r2 = dx * dx + dy * dy;
    const factor = 1 + k1 * r2 + k2 * r2 * r2;
    const px = cx + dx * factor;
    const py = cy + dy * factor;
    reprojectionError += Math.sqrt((px - p.world.x) ** 2 + (py - p.world.y) ** 2);
  }
  reprojectionError /= knownPoints.length;

  return { k1, k2, cx, cy, reprojectionError };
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
    DetectMarks: mkMethod('/titan.plotvision.v1.PlotVision/DetectMarks'),
    AlignJob: mkMethod('/titan.plotvision.v1.PlotVision/AlignJob'),
    TraceContours: mkMethod('/titan.plotvision.v1.PlotVision/TraceContours'),
    CalibrateCamera: mkMethod('/titan.plotvision.v1.PlotVision/CalibrateCamera'),
  } as unknown as grpc.ServiceDefinition, {
    DetectMarks: (call: grpc.ServerUnaryCall<{
      imageData: string; width: number; height: number;
      markType: 'cross' | 'circle' | 'triangle' | 'diamond'; threshold: number;
    }, unknown>, cb: grpc.sendUnaryData<unknown>) => {
      try {
        const req = call.request;
        const decoded = decodeBase64Image(req.imageData);
        if (!decoded || decoded.width !== req.width || decoded.height !== req.height) {
          cb({ code: grpc.status.INVALID_ARGUMENT, message: 'Invalid image data' }); return;
        }
        const t = req.threshold > 0 ? req.threshold : otsuThreshold(decoded.pixels);
        const binary = new Uint8Array(decoded.pixels.length);
        for (let i = 0; i < decoded.pixels.length; i++) binary[i] = decoded.pixels[i]! >= t ? 255 : 0;
        const blobs = findBlobs(binary, decoded.width, decoded.height);
        const marks = blobs.map(b => ({
          position: { x: Math.round(b.cx * 100) / 100, y: Math.round(b.cy * 100) / 100 },
          confidence: Math.round(scorePattern(b, decoded.width, decoded.height, req.markType) * 1000) / 1000,
          markType: req.markType,
        })).filter(m => m.confidence > 0.3).sort((a, b) => b.confidence - a.confidence);

        cb(null, { marks, markCount: marks.length });
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        log.error('DetectMarks failed', new Error(msg));
        cb({ code: grpc.status.INTERNAL, message: msg });
      }
    },

    AlignJob: (call: grpc.ServerUnaryCall<{
      marks: Array<{ position: Point; expected: Point }>;
      imageWidth: number; imageHeight: number;
    }, unknown>, cb: grpc.sendUnaryData<unknown>) => {
      try {
        const req = call.request;
        if (req.marks.length < 4) {
          cb({ code: grpc.status.INVALID_ARGUMENT, message: 'Need at least 4 point correspondences' }); return;
        }
        const src = req.marks.map(m => m.position);
        const dst = req.marks.map(m => m.expected);
        const H = computeHomography(src, dst);
        if (!H) {
          cb({ code: grpc.status.FAILED_PRECONDITION, message: 'Homography computation failed (collinear points?)' }); return;
        }

        let totalError = 0;
        for (const m of req.marks) {
          const projected = applyHomography(H, m.position.x, m.position.y);
          totalError += Math.sqrt((projected.x - m.expected.x) ** 2 + (projected.y - m.expected.y) ** 2);
        }
        const pixelError = totalError / req.marks.length;
        const confidence = Math.max(0, Math.min(1, 1 - pixelError / Math.max(req.imageWidth, req.imageHeight)));
        const aligned = pixelError < 2.0;

        cb(null, { homography: H, confidence: Math.round(confidence * 1000) / 1000, pixelError: Math.round(pixelError * 100) / 100, aligned });
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        log.error('AlignJob failed', new Error(msg));
        cb({ code: grpc.status.INTERNAL, message: msg });
      }
    },

    TraceContours: (call: grpc.ServerUnaryCall<{
      imageData: string; width: number; height: number; threshold: number;
    }, unknown>, cb: grpc.sendUnaryData<unknown>) => {
      try {
        const req = call.request;
        const decoded = decodeBase64Image(req.imageData);
        if (!decoded || decoded.width !== req.width || decoded.height !== req.height) {
          cb({ code: grpc.status.INVALID_ARGUMENT, message: 'Invalid image data' }); return;
        }
        const edges = sobelEdge(decoded.pixels, decoded.width, decoded.height);
        const t = req.threshold > 0 ? req.threshold : 50;
        const binary = new Uint8Array(decoded.pixels.length);
        for (let i = 0; i < edges.length; i++) binary[i] = edges[i]! >= t ? 255 : 0;
        const rawContours = traceContours(binary, decoded.width, decoded.height);
        const contours = rawContours.map(c => ({
          points: c.points,
          closed: c.closed,
          area: Math.round(contourArea(c.points) * 100) / 100,
          perimeter: Math.round(contourPerimeter(c.points) * 100) / 100,
        }));

        cb(null, { contours, contourCount: contours.length });
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        log.error('TraceContours failed', new Error(msg));
        cb({ code: grpc.status.INTERNAL, message: msg });
      }
    },

    CalibrateCamera: (call: grpc.ServerUnaryCall<{
      knownPoints: Array<{ image: Point; world: Point }>;
      imageWidth: number; imageHeight: number;
    }, unknown>, cb: grpc.sendUnaryData<unknown>) => {
      try {
        const req = call.request;
        if (req.knownPoints.length < 4) {
          cb({ code: grpc.status.INVALID_ARGUMENT, message: 'Need at least 4 point correspondences' }); return;
        }
        const result = estimateRadialDistortion(req.knownPoints);
        cb(null, {
          k1: Math.round(result.k1 * 1e9) / 1e9,
          k2: Math.round(result.k2 * 1e9) / 1e9,
          cx: Math.round(result.cx * 100) / 100,
          cy: Math.round(result.cy * 100) / 100,
          reprojectionError: Math.round(result.reprojectionError * 100) / 100,
        });
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        log.error('CalibrateCamera failed', new Error(msg));
        cb({ code: grpc.status.INTERNAL, message: msg });
      }
    },
  });

  await new Promise<void>((resolve, reject) => {
    server.bindAsync(`0.0.0.0:${PORT}`, grpc.ServerCredentials.createInsecure(), (err) => {
      if (err) { reject(err); return; }
      log.info('PlotVision listening', { port: PORT });
      resolve();
    });
  });

  const healthPort = getHealthCheckPort(PORT);
  const healthServer = http.createServer((_req, res) => {
    if (_req.method === 'GET' && _req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', service: 'plotvision', timestamp: new Date().toISOString() }));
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
    console.error('[FATAL] Uncaught exception in plotvision:', err);
    process.exit(1);
  });
  process.on('unhandledRejection', (reason) => {
    console.error('[FATAL] Unhandled rejection in plotvision:', reason);
    process.exit(1);
  });
  process.on('SIGTERM', () => void shutdown());
  process.on('SIGINT', () => void shutdown());
  log.info('PlotVision ready');
}

main().catch((e: unknown) => { log.error('PlotVision fatal', e instanceof Error ? e : new Error(String(e))); process.exit(1); });
