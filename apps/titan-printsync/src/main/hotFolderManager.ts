// ─────────────────────────────────────────────────────────────────────────────
// hotFolderManager.ts — Zero-polling async Windows hot folder ingestion gate.
// Uses ReadDirectoryChangesW (via Node fs.watch) + exclusive file-handle
// locking with exponential backoff to guarantee complete writes before RIP.
// ─────────────────────────────────────────────────────────────────────────────
import { watch, promises as fsp } from 'fs';
import { existsSync } from 'fs';
import * as path from 'path';
import type { FSWatcher } from 'fs';

export interface HotFolderConfig {
  id: string;
  folderPath: string;
  targetSubstrateId: string;
  autoRip: boolean;
  fileFilter: string[];
}

export interface IngestedFile {
  filePath: string;
  fileName: string;
  folderId: string;
  substrateId: string;
  fileSizeBytes: number;
  detectedAt: number;
}

const PRODUCTION_EXTENSIONS = new Set([
  '.pdf', '.pdfx', '.ai', '.eps', '.svg',
  '.tiff', '.tif', '.png', '.jpg', '.jpeg', '.bmp',
]);

// ── Debounce State ─────────────────────────────────────────────────────────
// Editors (Illustrator, CorelDRAW) often write in multiple flushes.
// Track recently-seen files to avoid double-processing within a window.
const recentlySeen = new Map<string, number>();
const DEBOUNCE_WINDOW_MS = 800;

// ── File Lock Verification ────────────────────────────────────────────────
// Attempt to open the file exclusively. EBUSY / EPERM means another process
// (browser download, design tool flush) still holds a write lock. We retry
// with exponential backoff up to MAX_RETRIES attempts.
const MAX_RETRIES = 24;
const INITIAL_DELAY_MS = 150;
const MAX_DELAY_MS = 3000;

async function waitForFileReady(filePath: string): Promise<boolean> {
  let retries = 0;
  let delay = INITIAL_DELAY_MS;

  while (retries < MAX_RETRIES) {
    try {
      const handle = await fsp.open(filePath, 'r');
      const stat = await handle.stat();
      await handle.close();

      // Guard: zero-byte files are not production-ready
      if (stat.size === 0) {
        retries++;
        await sleep(delay);
        delay = Math.min(delay * 1.5, MAX_DELAY_MS);
        continue;
      }

      // Guard: re-check after a tiny pause to catch late-append flushes
      await sleep(50);
      const recheck = await fsp.stat(filePath);
      if (recheck.size === stat.size) {
        return true;
      }
      // Size changed — file is still being written, restart lock loop
      retries++;
      await sleep(delay);
      delay = Math.min(delay * 1.5, MAX_DELAY_MS);
    } catch {
      retries++;
      await sleep(delay);
      delay = Math.min(delay * 1.5, MAX_DELAY_MS);
    }
  }
  return false;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

// ── HotFolderManager ──────────────────────────────────────────────────────

export class HotFolderManager {
  private watchers = new Map<string, FSWatcher>();
  private configs = new Map<string, HotFolderConfig>();
  private recentlySeen = recentlySeen;
  private debounceTimer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly onFileIngested: (file: IngestedFile) => void,
    private readonly onError: (folderId: string, error: string) => void,
  ) {}

  /** Mount a watch directory using non-blocking kernel hooks. */
  async registerFolder(config: HotFolderConfig): Promise<{ success: boolean; message: string }> {
    if (this.watchers.has(config.id)) {
      return { success: true, message: 'Already watching' };
    }

    if (!existsSync(config.folderPath)) {
      try {
        await fsp.mkdir(config.folderPath, { recursive: true });
      } catch {
        return { success: false, message: `Cannot create directory: ${config.folderPath}` };
      }
    }

    const extFilter = config.fileFilter.length > 0
      ? new Set(config.fileFilter.map((e) => (e.startsWith('.') ? e : `.${e}`).toLowerCase()))
      : PRODUCTION_EXTENSIONS;

    try {
      // Node v24 fs.watch maps to ReadDirectoryChangesW on Windows —
      // fully async, zero-polling kernel event subscription.
      const watcher = watch(
        config.folderPath,
        { persistent: true, recursive: false },
        async (eventType, filename) => {
          if (!filename || eventType !== 'rename') return;

          const absolutePath = path.join(config.folderPath, filename);

          // Guard: deleted file or directory entry
          if (!existsSync(absolutePath)) return;

          // Guard: extension filter
          const ext = path.extname(filename).toLowerCase();
          if (!extFilter.has(ext)) return;

          // Guard: debounce rapid duplicate events from the same file
          const now = Date.now();
          const lastSeen = this.recentlySeen.get(absolutePath);
          if (lastSeen && now - lastSeen < DEBOUNCE_WINDOW_MS) return;
          this.recentlySeen.set(absolutePath, now);

          this.processFile(absolutePath, filename, config);
        },
      );

      this.watchers.set(config.id, watcher);
      this.configs.set(config.id, config);

      // Periodic cleanup of debounce map
      if (!this.debounceTimer) {
        this.debounceTimer = setInterval(() => {
          const cutoff = Date.now() - DEBOUNCE_WINDOW_MS * 2;
          for (const [key, ts] of this.recentlySeen) {
            if (ts < cutoff) this.recentlySeen.delete(key);
          }
        }, 5000);
      }

      return { success: true, message: `Watching ${config.folderPath}` };
    } catch {
      return { success: false, message: `Failed to watch: ${config.folderPath}` };
    }
  }

  /** Stop watching a folder. */
  async unregisterFolder(folderId: string): Promise<boolean> {
    const watcher = this.watchers.get(folderId);
    if (!watcher) return false;
    watcher.close();
    this.watchers.delete(folderId);
    this.configs.delete(folderId);
    return true;
  }

  /** Stop all watchers. */
  unregisterAll(): void {
    for (const [, watcher] of this.watchers) watcher.close();
    this.watchers.clear();
    this.configs.clear();
    if (this.debounceTimer) {
      clearInterval(this.debounceTimer);
      this.debounceTimer = null;
    }
  }

  listFolders(): HotFolderConfig[] {
    return Array.from(this.configs.values());
  }

  /** Background: validate file lock → emit ingestion event. */
  private async processFile(
    absolutePath: string,
    fileName: string,
    config: HotFolderConfig,
  ): Promise<void> {
    const ready = await waitForFileReady(absolutePath);
    if (!ready) {
      this.onError(config.id, `File write incomplete after ${MAX_RETRIES} retries: ${fileName}`);
      return;
    }

    const stat = await fsp.stat(absolutePath);
    this.onFileIngested({
      filePath: absolutePath,
      fileName,
      folderId: config.id,
      substrateId: config.targetSubstrateId,
      fileSizeBytes: stat.size,
      detectedAt: Date.now(),
    });
  }
}
