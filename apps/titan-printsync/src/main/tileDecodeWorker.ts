// ─────────────────────────────────────────────────────────────────────────────
// Titan PrintSync — Tile Decode Worker (worker_thread)
//
// The native N-API `decode_tile` (titan-imagedecode) is *synchronous*. Running
// it on the main-process thread blocks the entire Electron event loop — IPC,
// timers and the progress counter all freeze at 0/N. This worker offloads the
// blocking native call to a dedicated thread so the main process stays
// responsive. A watchdog forcibly terminates the thread if a decode stalls
// (e.g. an interrupted mmap / locked file handle), guaranteeing the renderer
// always receives a resolve or a graceful error — never a permanent hang.
// ─────────────────────────────────────────────────────────────────────────────
import { parentPort, threadId } from 'node:worker_threads';
import path from 'node:path';
import fs from 'node:fs';

const NATIVE_DEFAULT_TIMEOUT_MS = 8000;

interface DecodeRequest {
  id: number;
  filePath: string;
  tileX: number;
  tileY: number;
  tileSize: number;
  scale: number;
  timeoutMs: number;
}

let bridge: Record<string, unknown> | null = null;
let watchdog: NodeJS.Timeout | null = null;

type DecodeFn = (p: string, x: number, y: number, s: number, sc: number) => { width: number; height: number; rgba: Uint8Array };

function resolveNativeBridgePath(): string | null {
  const candidates = [
    path.resolve(__dirname, '../../../../engines/titan-engine-bridge/index.node'),
    path.resolve(process.cwd(), 'engines/titan-engine-bridge/index.node'),
    path.resolve((process as unknown as { resourcesPath?: string }).resourcesPath ?? '', 'engines/titan-engine-bridge/index.node'),
    path.resolve(__dirname, '../engines/titan-engine-bridge/index.node'),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) return candidate;
    } catch { /* ignore */ }
  }
  return null;
}

function loadDecode(): DecodeFn | null {
  try {
    if (!bridge) {
      const bridgePath = resolveNativeBridgePath();
      if (bridgePath) {
        bridge = require(bridgePath) as Record<string, unknown>;
      }
    }
    if (!bridge) return null;
    // N-API v3 camelCases the Rust fn name; the Rust `decode_tile` exports as
    // `decodeTile`. (Object fields such as tile_x/tile_y remain snake_case.)
    return typeof bridge.decodeTile === 'function'
      ? (bridge.decodeTile as unknown as DecodeFn)
      : null;
  } catch (err) {
    console.error(`[tile-worker:${threadId}] native bridge unavailable`, (err as Error).message);
    return null;
  }
}

parentPort!.on('message', (req: DecodeRequest) => {
  const id = req.id | 0;
  const filePath = String(req.filePath || '').replace(/^\\\\\?\\/, '');
  const tileX = req.tileX | 0;
  const tileY = req.tileY | 0;
  const tileSize = req.tileSize | 0;
  const scale = typeof req.scale === 'number' ? req.scale : 1;
  const timeoutMs = req.timeoutMs || NATIVE_DEFAULT_TIMEOUT_MS;

  armWatchdog(timeoutMs);

  const decode = loadDecode();
  if (!decode) {
    disarmWatchdog();
    parentPort!.postMessage({ id, ok: false, error: 'native decode unavailable' });
    return;
  }

  try {
    const raw = decode(filePath, tileX, tileY, tileSize, scale);
    disarmWatchdog();
    if (!raw || !raw.rgba) {
      parentPort!.postMessage({ id, ok: false, error: 'empty native tile' });
      return;
    }
    parentPort!.postMessage({
      id, ok: true,
      tileX, tileY,
      width: raw.width,
      height: raw.height,
      rgba: raw.rgba,
    });
  } catch (err) {
    disarmWatchdog();
    parentPort!.postMessage({ id, ok: false, error: (err as Error).message });
  }
});

/** Hard-exit only this worker thread if a synchronous decode exceeds the budget. */
function armWatchdog(timeoutMs: number) {
  disarmWatchdog();
  if (timeoutMs <= 0) return;
  watchdog = setTimeout(() => {
    console.error(`[tile-worker:${threadId}] native tile decode stalled (>${timeoutMs}ms) — terminating worker`);
    process.exit(42);
  }, timeoutMs);
  watchdog.unref?.();
}

function disarmWatchdog() {
  if (watchdog) {
    clearTimeout(watchdog);
    watchdog = null;
  }
}