// ─────────────────────────────────────────────────────────────────────────────
// Titan PrintSync — Tile Decode Worker Pool
//
// Maintains a bounded set of `tileDecodeWorker` threads. Each decode request is
// dispatched to a free worker so the synchronous native `decode_tile` call never
// blocks the main-process event loop (which would freeze IPC + the 0/N counter).
// Workers killed by their internal watchdog (decode stall) are replaced; their
// in-flight request is resolved as an error so the caller can fall back to the
// sharp software decoder.
// ─────────────────────────────────────────────────────────────────────────────
import { Worker } from 'node:worker_threads';
import path from 'node:path';

export interface DecodeTileRequest {
  filePath: string;
  tileX: number;
  tileY: number;
  tileSize: number;
  scale: number;
  timeoutMs?: number;
}

export interface DecodeTileResult {
  ok: boolean;
  tileX: number;
  tileY: number;
  width: number;
  height: number;
  rgba: Uint8Array | null;
  error?: string;
}

const POOL_SIZE = 3;
const WORKER_TIMEOUT_MS = 8000;

interface Pending {
  resolve: (r: DecodeTileResult) => void;
  worker: Worker | null;
  settled: boolean;
}

class TileDecodePool {
  private idSeq = 0;
  private workers: Worker[] = [];
  private busy = new Set<Worker>();
  private queue: Array<{ id: number; req: DecodeTileRequest; pending: Pending }> = [];
  private pending = new Map<number, Pending>();
  private workerPath: string;

  constructor() {
    this.workerPath = path.join(__dirname, 'tileDecodeWorker.js');
    for (let i = 0; i < POOL_SIZE; i++) this.spawnWorker();
  }

  private spawnWorker() {
    const worker = new Worker(this.workerPath);
    worker.on('message', (msg: { id: number; ok: boolean; tileX: number; tileY: number; width: number; height: number; rgba?: Uint8Array; error?: string }) => {
      this.busy.delete(worker);
      this.settle(msg.id, {
        ok: msg.ok,
        tileX: msg.tileX,
        tileY: msg.tileY,
        width: msg.width,
        height: msg.height,
        rgba: msg.ok && msg.rgba ? msg.rgba : null,
        error: msg.error,
      });
      this.drain();
    });
    worker.on('error', (err) => {
      console.error('[tileDecodePool] worker error', (err as Error).message);
      this.failOwnedByWorker(worker);
      this.replaceWorker(worker);
    });
    worker.on('exit', () => {
      this.failOwnedByWorker(worker);
      this.replaceWorker(worker);
    });
    this.workers.push(worker);
  }

  private replaceWorker(dead: Worker) {
    const idx = this.workers.indexOf(dead);
    if (idx >= 0) this.workers.splice(idx, 1);
    this.busy.delete(dead);
    try { dead.terminate(); } catch { /* already gone */ }
    this.spawnWorker();
    this.drain();
  }

  private failOwnedByWorker(worker: Worker) {
    // The worker died mid-decode (likely the watchdog). The native call either
    // never finished or the thread was killed — resolve as an error so the
    // caller's sharp fallback path renders the tile.
    for (const [id, pending] of this.pending) {
      if (pending.worker === worker && !pending.settled) {
        pending.settled = true;
        pending.resolve({ ok: false, tileX: 0, tileY: 0, width: 0, height: 0, rgba: null, error: 'worker terminated (decode stall)' });
        this.pending.delete(id);
      }
    }
  }

  private settle(id: number, result: DecodeTileResult) {
    const pending = this.pending.get(id);
    if (!pending || pending.settled) return;
    pending.settled = true;
    pending.resolve(result);
    this.pending.delete(id);
  }

  private drain() {
    while (this.queue.length > 0) {
      const free = this.workers.find((w) => !this.busy.has(w));
      if (!free) break;
      const item = this.queue.shift()!;
      this.busy.add(free);
      item.pending.worker = free;
      free.postMessage({
        id: item.id,
        ...item.req,
        timeoutMs: item.req.timeoutMs ?? WORKER_TIMEOUT_MS,
      });
    }
  }

  decodeTile(req: DecodeTileRequest): Promise<DecodeTileResult> {
    return new Promise((resolve) => {
      const id = ++this.idSeq;
      const pending: Pending = { resolve, worker: null, settled: false };
      this.pending.set(id, pending);
      this.queue.push({ id, req, pending });
      this.drain();
    });
  }

  dispose() {
    for (const w of this.workers) {
      try { w.terminate(); } catch { /* ignore */ }
    }
    this.workers = [];
    this.busy.clear();
  }
}

let singleton: TileDecodePool | null = null;

export function getTileDecodePool(): TileDecodePool {
  if (!singleton) singleton = new TileDecodePool();
  return singleton;
}