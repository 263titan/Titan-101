// ─────────────────────────────────────────────────────────────────────────────
// TitanDaemon — Hot Folder Watchdog
// Monitors directories using low-level OS file-system events (fs.watch),
// instantly triggering automated prepress actions when a file arrives.
// ─────────────────────────────────────────────────────────────────────────────
import { EventEmitter } from 'events';
import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';
import crypto from 'crypto';
import { createLogger, now } from '@titan/common';

const log = createLogger('titandaemon:hotfolder');

// ── Types ────────────────────────────────────────────────────────────────────
export interface HotFolder {
  id: string;
  name: string;
  path: string;
  isActive: boolean;
  watchId: fsSync.FSWatcher | null;
  actions: HotFolderAction[];
  createdAt: string;
  fileCount: number;
  lastFileAt: string | null;
}

export interface HotFolderAction {
  type: 'preflight' | 'rip-and-print' | 'cut-path-optimize' | 'copy' | 'move' | 'webhook' | 'custom';
  config: Record<string, unknown>;
  enabled: boolean;
  order: number;
}

export interface HotFileEvent {
  folderId: string;
  folderName: string;
  filePath: string;
  fileName: string;
  eventType: 'added' | 'changed' | 'removed';
  timestamp: string;
  sizeBytes: number;
  checksum?: string;
}

interface HotFolderConfig {
  pollIntervalMs: number;
  debounceMs: number;
  maxFileSizeBytes: number;
  allowedExtensions: string[];
  quarantinePath: string;
  processedPath: string;
}

const DEFAULT_CONFIG: HotFolderConfig = {
  pollIntervalMs: 1000,
  debounceMs: 500,
  maxFileSizeBytes: 1_073_741_824, // 1 GB
  allowedExtensions: ['.pdf', '.ai', '.eps', '.svg', '.dxf', '.tiff', '.tif', '.png', '.jpg', '.jpeg', '.bmp'],
  quarantinePath: '/tmp/titan-quarantine',
  processedPath: '/tmp/titan-processed',
};

// ── Hot Folder Watchdog ──────────────────────────────────────────────────────
export class HotFolderWatchdog extends EventEmitter {
  private readonly config: HotFolderConfig;
  private readonly folders = new Map<string, HotFolder>();
  private readonly debounceTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly processedFiles = new Set<string>();
  private running = false;

  constructor(config: Partial<HotFolderConfig> = {}) {
    super();
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  async start(): Promise<void> {
    this.running = true;
    await fs.mkdir(this.config.quarantinePath, { recursive: true });
    await fs.mkdir(this.config.processedPath, { recursive: true });

    // Start watching all registered folders
    for (const folder of this.folders.values()) {
      if (folder.isActive) {
        await this._startWatching(folder);
      }
    }

    log.info('Hot Folder Watchdog started', {
      folders: this.folders.size,
      allowedExts: this.config.allowedExtensions.length,
    });
  }

  stop(): void {
    this.running = false;
    for (const folder of this.folders.values()) {
      this._stopWatching(folder);
    }
    for (const timer of this.debounceTimers.values()) {
      clearTimeout(timer);
    }
    this.debounceTimers.clear();
    log.info('Hot Folder Watchdog stopped');
  }

  // ── Folder management ─────────────────────────────────────────────────────
  async addFolder(name: string, dirPath: string, actions: HotFolderAction[] = []): Promise<HotFolder> {
    // Ensure directory exists
    await fs.mkdir(dirPath, { recursive: true });

    const folder: HotFolder = {
      id: `hf-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
      name,
      path: dirPath,
      isActive: true,
      watchId: null,
      actions: actions.length > 0 ? actions : [{
        type: 'preflight', config: {}, enabled: true, order: 0,
      }],
      createdAt: now(),
      fileCount: 0,
      lastFileAt: null,
    };

    this.folders.set(folder.id, folder);

    if (this.running) {
      await this._startWatching(folder);
    }

    log.info('Hot folder added', { id: folder.id, name, path: dirPath });
    return folder;
  }

  removeFolder(folderId: string): boolean {
    const folder = this.folders.get(folderId);
    if (!folder) return false;

    this._stopWatching(folder);
    this.folders.delete(folderId);
    log.info('Hot folder removed', { id: folderId, name: folder.name });
    return true;
  }

  pauseFolder(folderId: string): void {
    const folder = this.folders.get(folderId);
    if (folder) {
      this._stopWatching(folder);
      folder.isActive = false;
      log.info('Hot folder paused', { id: folderId });
    }
  }

  resumeFolder(folderId: string): void {
    const folder = this.folders.get(folderId);
    if (folder && this.running) {
      folder.isActive = true;
      void this._startWatching(folder);
      log.info('Hot folder resumed', { id: folderId });
    }
  }

  // ── Watching ──────────────────────────────────────────────────────────────
  private async _startWatching(folder: HotFolder): Promise<void> {
    try {
      // Scan existing files first
      const existingFiles = await fs.readdir(folder.path);
      folder.fileCount = existingFiles.length;

      // Start watching for changes
      folder.watchId = fsSync.watch(folder.path, (eventType, fileName) => {
        if (!fileName || !this.running) return;

        // Debounce: many editors write in multiple steps
        const key = `${folder.id}:${fileName}`;
        if (this.debounceTimers.has(key)) {
          clearTimeout(this.debounceTimers.get(key)!);
        }

        this.debounceTimers.set(key, setTimeout(() => {
          this.debounceTimers.delete(key);
          void this._handleFileEvent(folder, fileName, eventType === 'rename' ? 'added' : 'changed');
        }, this.config.debounceMs));
      });

      folder.watchId.on('error', (err) => {
        log.error('Watch error', err instanceof Error ? err : new Error(String(err)));
      });

      log.debug('Started watching folder', { id: folder.id, path: folder.path });
    } catch (e) {
      log.error('Failed to start watching folder', e instanceof Error ? e : new Error(String(e)));
    }
  }

  private _stopWatching(folder: HotFolder): void {
    if (folder.watchId) {
      folder.watchId.close();
      folder.watchId = null;
    }
  }

  // ── File event handling ───────────────────────────────────────────────────
  private async _handleFileEvent(folder: HotFolder, fileName: string, eventType: 'added' | 'changed' | 'removed'): Promise<void> {
    const filePath = path.join(folder.path, fileName);

    // Check if file exists (may have been quickly created and deleted)
    let stat: import('fs').Stats;
    try {
      stat = await fs.stat(filePath);
    } catch {
      // File no longer exists — emit removal event
      this.emit('file:removed', {
        folderId: folder.id,
        folderName: folder.name,
        filePath,
        fileName,
        eventType: 'removed',
        timestamp: now(),
        sizeBytes: 0,
      } satisfies HotFileEvent);
      return;
    }

    // Skip directories
    if (stat.isDirectory()) return;

    // Check file extension
    const ext = path.extname(fileName).toLowerCase();
    if (!this.config.allowedExtensions.includes(ext)) {
      log.debug('Skipping file with disallowed extension', { fileName, ext });
      return;
    }

    // Check file size
    if (stat.size > this.config.maxFileSizeBytes) {
      log.warn('File exceeds max size', { fileName, size: stat.size, max: this.config.maxFileSizeBytes });
      // Move to quarantine
      try {
        const quarantineDest = path.join(this.config.quarantinePath, fileName);
        await fs.rename(filePath, quarantineDest);
        log.info('File quarantined', { fileName, dest: quarantineDest });
      } catch { /* ignore */ }
      return;
    }

    // Skip already-processed files (for 'changed' events)
    const fileKey = `${filePath}:${stat.mtimeMs}`;
    if (this.processedFiles.has(fileKey) && eventType === 'changed') return;
    this.processedFiles.add(fileKey);

    // Compute checksum
    const data = await fs.readFile(filePath);
    const checksum = crypto.createHash('sha256').update(data).digest('hex');

    folder.fileCount++;
    folder.lastFileAt = now();

    const event: HotFileEvent = {
      folderId: folder.id,
      folderName: folder.name,
      filePath,
      fileName,
      eventType,
      timestamp: now(),
      sizeBytes: stat.size,
      checksum,
    };

    this.emit('file:detected', event);
    log.info('File detected', { folder: folder.name, file: fileName, event: eventType, size: stat.size });

    // Execute configured actions
    if (eventType === 'added' || eventType === 'changed') {
      await this._executeActions(folder, event);
    }
  }

  private async _executeActions(folder: HotFolder, event: HotFileEvent): Promise<void> {
    const sortedActions = [...folder.actions].filter(a => a.enabled).sort((a, b) => a.order - b.order);

    for (const action of sortedActions) {
      try {
        switch (action.type) {
          case 'preflight':
            log.info('Running preflight check', { file: event.fileName });
            this.emit('action:preflight', { folder, event, action });
            break;

          case 'rip-and-print':
            log.info('Queuing RIP + print', { file: event.fileName });
            this.emit('action:rip-print', { folder, event, action });
            break;

          case 'cut-path-optimize':
            log.info('Running cut path optimization', { file: event.fileName });
            this.emit('action:cut-optimize', { folder, event, action });
            break;

          case 'copy':
            if (action.config['dest']) {
              const dest = path.join(action.config['dest'] as string, event.fileName);
              await fs.copyFile(event.filePath, dest);
              log.info('File copied', { from: event.filePath, to: dest });
            }
            break;

          case 'move': {
            const moveDest = path.join(
              action.config['dest'] as string ?? this.config.processedPath,
              event.fileName,
            );
            await fs.rename(event.filePath, moveDest);
            log.info('File moved', { from: event.filePath, to: moveDest });
            break;
          }

          case 'webhook':
            if (action.config['url']) {
              fetch(action.config['url'] as string, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(event),
              }).catch(e => log.warn('Webhook failed', { error: e instanceof Error ? e.message : String(e) }));
            }
            break;

          case 'custom':
            this.emit('action:custom', { folder, event, action });
            break;
        }
      } catch (e) {
        log.error(`Action '${action.type}' failed`, e instanceof Error ? e : new Error(String(e)));
        this.emit('action:error', { folder, event, action, error: e });
      }
    }
  }

  // ── Public queries ────────────────────────────────────────────────────────
  getFolders(): HotFolder[] {
    return Array.from(this.folders.values());
  }

  getFolder(folderId: string): HotFolder | undefined {
    return this.folders.get(folderId);
  }

  getStats(): {
    totalFolders: number;
    activeFolders: number;
    totalFilesDetected: number;
  } {
    let activeFolders = 0;
    let totalFiles = 0;
    for (const folder of this.folders.values()) {
      if (folder.isActive) activeFolders++;
      totalFiles += folder.fileCount;
    }
    return { totalFolders: this.folders.size, activeFolders, totalFilesDetected: totalFiles };
  }
}
