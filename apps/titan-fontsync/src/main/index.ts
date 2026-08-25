// ─────────────────────────────────────────────────────────────────────────────
// Titan FontSync — Electron Main Process
// Font library management, cloud sync, network activation, missing font repair.
// ─────────────────────────────────────────────────────────────────────────────
import {
  app, BrowserWindow, ipcMain, shell, protocol, net,
  session, nativeTheme, dialog,
} from 'electron';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';
import fs from 'fs/promises';
import { mkdirSync } from 'fs';
import { createLogger, TITAN_VERSION } from '@titan/common';
import * as grpc from '@grpc/grpc-js';

const log = createLogger('fontsync:main');
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const DEV_MODE = process.env['TITAN_DEV_MODE'] === '1';
if (DEV_MODE) {
  const dataDir = path.join(os.tmpdir(), 'TitanFontSync', 'dev', String(process.pid), 'user-data');
  const cacheDir = path.join(dataDir, 'cache');
  const sessionDir = path.join(dataDir, 'session');
  try { mkdirSync(cacheDir, { recursive: true }); mkdirSync(sessionDir, { recursive: true }); } catch { /* Electron reports failures if unavailable. */ }
  app.setPath('userData', dataDir);
  app.setPath('sessionData', sessionDir);
  app.setPath('cache', cacheDir);
  app.commandLine.appendSwitch('disable-gpu');
  app.commandLine.appendSwitch('disable-gpu-compositing');
  app.commandLine.appendSwitch('in-process-gpu');
  app.commandLine.appendSwitch('disk-cache-dir', cacheDir);
  app.disableHardwareAcceleration();
}

// ── Types ────────────────────────────────────────────────────────────────────
interface FontMetadata {
  family: string;
  style: string;
  weight: number;
  format: string;
  filePath: string;
  checksum: string;
}

interface FontSyncState {
  fonts: FontMetadata[];
  activeFonts: ActivationRecord[];
  cloudSyncEnabled: boolean;
  lastSyncAt: string | null;
  missingFonts: MissingFontEntry[];
}

interface ActivationRecord {
  activationId: string;
  fontPath: string;
  activatedAt: string;
}

interface MissingFontEntry {
  family: string;
  style: string;
  weight: number;
  substitutes: FontMetadata[];
  sourceJob: string;
}

interface SyncConfig {
  cloudEndpoint: string;
  teamId: string;
  syncIntervalMs: number;
  autoSync: boolean;
}

// ── gRPC connection to fontsrv ───────────────────────────────────────────────
const FONTSRV_PORT = 50056;
let fontsrvClient: grpc.Client | null = null;

function getFontsrvClient(): grpc.Client {
  if (!fontsrvClient) {
    fontsrvClient = new grpc.Client(`localhost:${FONTSRV_PORT}`, grpc.credentials.createInsecure());
  }
  return fontsrvClient;
}

function grpcCall<TReq, TRes>(method: string, request: TReq): Promise<TRes> {
  return new Promise((resolve, reject) => {
    const client = getFontsrvClient();
    const deadline = new Date();
    deadline.setSeconds(deadline.getSeconds() + 10);

    client.makeUnaryRequest(
      `/titan.fontsrv.v1.FontSrv/${method}`,
      (r: TReq) => Buffer.from(JSON.stringify(r)),
      (b: Buffer) => JSON.parse(b.toString()) as TRes,
      request,
      { deadline },
      (err: grpc.ServiceError | null, response: TRes | undefined) => {
        if (err) reject(err);
        else resolve(response as TRes);
      },
    );
  });
}

// ── Font library persistence ─────────────────────────────────────────────────
const LIBRARY_PATH = path.join(app.getPath('userData'), 'font-library.json');

async function loadLibrary(): Promise<FontSyncState> {
  try {
    const data = await fs.readFile(LIBRARY_PATH, 'utf-8');
    return JSON.parse(data) as FontSyncState;
  } catch {
    return {
      fonts: [],
      activeFonts: [],
      cloudSyncEnabled: false,
      lastSyncAt: null,
      missingFonts: [],
    };
  }
}

async function saveLibrary(state: FontSyncState): Promise<void> {
  await fs.writeFile(LIBRARY_PATH, JSON.stringify(state, null, 2));
}

// ── Font hashing ─────────────────────────────────────────────────────────────
import crypto from 'crypto';



// ── Sync config persistence ──────────────────────────────────────────────────
const SYNC_CONFIG_PATH = path.join(app.getPath('userData'), 'sync-config.json');

async function loadSyncConfig(): Promise<SyncConfig> {
  try {
    const data = await fs.readFile(SYNC_CONFIG_PATH, 'utf-8');
    return JSON.parse(data) as SyncConfig;
  } catch {
    return {
      cloudEndpoint: 'https://api.titan-suite.com/sync/fonts',
      teamId: '',
      syncIntervalMs: 30_000,
      autoSync: true,
    };
  }
}

async function saveSyncConfig(config: SyncConfig): Promise<void> {
  await fs.writeFile(SYNC_CONFIG_PATH, JSON.stringify(config, null, 2));
}

// ── Window creation ──────────────────────────────────────────────────────────
let mainWindow: BrowserWindow | null = null;

async function createWindow(): Promise<BrowserWindow> {
  const win = new BrowserWindow({
    width: 1000,
    height: 700,
    minWidth: 800,
    minHeight: 560,
    title: 'Titan FontSync',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0D0D1A' : '#FFFFFF',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 16, y: 14 },
    frame: process.platform !== 'darwin',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: !DEV_MODE,
    },
  });

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [
          "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' https://api.titan-suite.com",
        ],
      },
    });
  });

  win.once('ready-to-show', () => {
    win.show();
    log.info('FontSync window shown');
  });

  if (process.env['ELECTRON_RENDERER_URL']) {
    await win.loadURL(process.env['ELECTRON_RENDERER_URL']);
  } else {
    await win.loadFile(path.join(__dirname, '../renderer/index.html'));
  }

  return win;
}

// ── IPC handlers ─────────────────────────────────────────────────────────────
function registerIpcHandlers(): void {
  // ── Font scanning ─────────────────────────────────────────────────────────
  ipcMain.handle('font:scan-system', async () => {
    try {
      const result = await grpcCall<{ dirPath: string }, { fonts: FontMetadata[] }>('ScanFonts', { dirPath: '' });
      const state = await loadLibrary();
      state.fonts = result.fonts;
      await saveLibrary(state);
      log.info('System fonts scanned', { count: result.fonts.length });
      return { fonts: result.fonts, count: result.fonts.length };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      log.error('Font scan failed', e instanceof Error ? e : new Error(msg));
      return { fonts: [], count: 0, error: msg };
    }
  });

  ipcMain.handle('font:scan-directory', async (_event, dirPath: string) => {
    try {
      const result = await grpcCall<{ dirPath: string }, { fonts: FontMetadata[] }>('ScanFonts', { dirPath });
      return { fonts: result.fonts, count: result.fonts.length };
    } catch (e) {
      return { fonts: [], count: 0, error: e instanceof Error ? e.message : String(e) };
    }
  });

  // ── Font activation ───────────────────────────────────────────────────────
  ipcMain.handle('font:activate', async (_event, fontPath: string) => {
    try {
      const result = await grpcCall<{ fontPath: string }, ActivationRecord>('ActivateFont', { fontPath });
      const state = await loadLibrary();
      state.activeFonts.push(result);
      await saveLibrary(state);
      log.info('Font activated', { path: fontPath, activationId: result.activationId });
      return result;
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) };
    }
  });

  ipcMain.handle('font:deactivate', async (_event, activationId: string) => {
    try {
      await grpcCall<{ activationId: string }, { success: boolean }>('DeactivateFont', { activationId });
      const state = await loadLibrary();
      state.activeFonts = state.activeFonts.filter(a => a.activationId !== activationId);
      await saveLibrary(state);
      return { success: true };
    } catch (e) {
      return { success: false, error: e instanceof Error ? e.message : String(e) };
    }
  });

  ipcMain.handle('font:list-active', async () => {
    try {
      const result = await grpcCall<Record<string, never>, { fonts: ActivationRecord[] }>('ListFonts', {});
      return { fonts: result.fonts };
    } catch (e) {
      return { fonts: [], error: e instanceof Error ? e.message : String(e) };
    }
  });

  // ── Missing font detection ────────────────────────────────────────────────
  ipcMain.handle('font:analyze-job', async (_event, jobFilePath: string) => {
    try {
      const result = await grpcCall<{ jobFilePath: string }, { missing: MissingFontEntry[]; totalChecked: number }>(
        'AnalyzeJobFonts',
        { jobFilePath },
      );
      const state = await loadLibrary();
      state.missingFonts = result.missing;
      await saveLibrary(state);
      return result;
    } catch (e) {
      return { missing: [], totalChecked: 0, error: e instanceof Error ? e.message : String(e) };
    }
  });

  ipcMain.handle('font:find-substitutes', async (_event, fontFamily: string) => {
    try {
      const result = await grpcCall<{ fontFamily: string }, { substitutes: FontMetadata[] }>(
        'FindSubstitutes',
        { fontFamily },
      );
      return result;
    } catch (e) {
      return { substitutes: [], error: e instanceof Error ? e.message : String(e) };
    }
  });

  // ── Cloud sync ────────────────────────────────────────────────────────────
  ipcMain.handle('sync:get-config', async () => loadSyncConfig());

  ipcMain.handle('sync:set-config', async (_event, config: Partial<SyncConfig>) => {
    const current = await loadSyncConfig();
    const updated = { ...current, ...config };
    await saveSyncConfig(updated);
    return updated;
  });

  ipcMain.handle('sync:push-fonts', async () => {
    const state = await loadLibrary();
    const config = await loadSyncConfig();
    try {
      // Push local font hashes to cloud
      const fontHashes = state.fonts.map(f => ({
        family: f.family,
        style: f.style,
        weight: f.weight,
        format: f.format,
        checksum: f.checksum,
      }));

      const response = await fetch(`${config.cloudEndpoint}/push`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${config.teamId}`,
        },
        body: JSON.stringify({ fonts: fontHashes, teamId: config.teamId }),
      });

      if (!response.ok) throw new Error(`Push failed: ${response.status}`);

      const result = await response.json() as { synced: number; conflicts: number };
      state.lastSyncAt = new Date().toISOString();
      await saveLibrary(state);
      log.info('Font sync push completed', result);
      return result;
    } catch (e) {
      return { synced: 0, conflicts: 0, error: e instanceof Error ? e.message : String(e) };
    }
  });

  ipcMain.handle('sync:pull-fonts', async () => {
    const config = await loadSyncConfig();
    try {
      const response = await fetch(`${config.cloudEndpoint}/pull`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${config.teamId}`,
        },
        body: JSON.stringify({ teamId: config.teamId }),
      });

      if (!response.ok) throw new Error(`Pull failed: ${response.status}`);

      const result = await response.json() as {
        remoteFonts: FontMetadata[];
        missingLocal: string[];
        newRemote: string[];
      };

      const state = await loadLibrary();
      // Merge remote fonts that don't exist locally
      const localPaths = new Set(state.fonts.map(f => f.filePath));
      const newFonts = result.remoteFonts.filter(f => !localPaths.has(f.filePath));
      state.fonts.push(...newFonts);
      state.lastSyncAt = new Date().toISOString();
      await saveLibrary(state);

      log.info('Font sync pull completed', { newFonts: newFonts.length, missingLocal: result.missingLocal.length });
      return { pulled: newFonts.length, missingLocal: result.missingLocal, newRemote: result.newRemote };
    } catch (e) {
      return { pulled: 0, missingLocal: [], newRemote: [], error: e instanceof Error ? e.message : String(e) };
    }
  });

  ipcMain.handle('sync:get-status', async () => {
    const state = await loadLibrary();
    return {
      cloudSyncEnabled: state.cloudSyncEnabled,
      lastSyncAt: state.lastSyncAt,
      fontCount: state.fonts.length,
      activeCount: state.activeFonts.length,
    };
  });

  // ── Font packaging ────────────────────────────────────────────────────────
  ipcMain.handle('font:package-for-export', async (_event, { fontPaths, outputPath }: { fontPaths: string[]; outputPath: string }) => {
    try {
      const fontDir = path.join(app.getPath('userData'), 'fonts');
      const resolvedFontDir = path.resolve(fontDir);
      const resolvedOutput = path.resolve(outputPath);

      // Validate all font paths are within the app's font directory
      for (const fp of fontPaths) {
        const resolved = path.resolve(fp);
        if (!resolved.startsWith(resolvedFontDir)) {
          return { success: false, error: 'Font path must be within the app font library' };
        }
      }
      // Validate output is within user home
      const homeDir = require('os').homedir();
      if (!resolvedOutput.startsWith(path.resolve(homeDir))) {
        return { success: false, error: 'Output path must be within user home directory' };
      }

      const fonts: { name: string; data: Buffer; checksum: string }[] = [];
      for (const fp of fontPaths) {
        const data = await fs.readFile(fp);
        const checksum = crypto.createHash('sha256').update(data).digest('hex');
        fonts.push({ name: path.basename(fp), data, checksum });
      }

      // Create a simple ZIP-like bundle (concatenated fonts with manifest)
      const manifest = {
        version: TITAN_VERSION,
        exportedAt: new Date().toISOString(),
        fonts: fonts.map(f => ({ name: f.name, checksum: f.checksum, sizeBytes: f.data.length })),
      };

      await fs.writeFile(path.join(outputPath, 'manifest.json'), JSON.stringify(manifest, null, 2));
      for (const font of fonts) {
        await fs.writeFile(path.join(outputPath, 'fonts', font.name), font.data);
      }

      return { success: true, fontCount: fonts.length, outputPath };
    } catch (e) {
      return { success: false, error: e instanceof Error ? e.message : String(e) };
    }
  });

  // ── Library browsing ──────────────────────────────────────────────────────
  ipcMain.handle('font:get-library', async () => {
    const state = await loadLibrary();
    return { fonts: state.fonts, missingFonts: state.missingFonts };
  });

  ipcMain.handle('font:get-info', async (_event, filePath: string) => {
    try {
      const result = await grpcCall<{ filePath: string }, FontMetadata>('GetFontInfo', { filePath });
      return result;
    } catch {
      return null;
    }
  });

  ipcMain.handle('font:import', async () => {
    const result = await dialog.showOpenDialog(mainWindow!, {
      title: 'Import Fonts',
      filters: [{ name: 'Font Files', extensions: ['otf', 'ttf', 'woff2', 'type1'] }],
      properties: ['openFile', 'multiSelections'],
    });

    if (result.canceled) return { imported: 0 };

    let imported = 0;
    const state = await loadLibrary();
    const fontDir = path.join(app.getPath('userData'), 'fonts');
    await fs.mkdir(fontDir, { recursive: true });

    for (const filePath of result.filePaths) {
      try {
        const data = await fs.readFile(filePath);
        const destPath = path.join(fontDir, path.basename(filePath));
        await fs.writeFile(destPath, data);
        const checksum = crypto.createHash('sha256').update(data).digest('hex');

        state.fonts.push({
          family: path.basename(filePath, path.extname(filePath)),
          style: 'Regular',
          weight: 400,
          format: path.extname(filePath).slice(1) as string,
          filePath: destPath,
          checksum,
        });
        imported++;
      } catch (e) {
        log.warn('Failed to import font', { path: filePath, error: String(e) });
      }
    }

    await saveLibrary(state);
    return { imported, total: state.fonts.length };
  });

  // ── System ────────────────────────────────────────────────────────────────
  ipcMain.handle('system:open-external', async (_event, url: string) => {
    if (url.startsWith('https://') || url.startsWith('http://localhost')) {
      await shell.openExternal(url);
      return { success: true };
    }
    return { success: false };
  });

  ipcMain.handle('system:get-info', () => ({
    version: TITAN_VERSION,
    platform: process.platform,
    arch: process.arch,
  }));

  // ── Window ────────────────────────────────────────────────────────────────
  ipcMain.handle('window:minimize', () => mainWindow?.minimize());
  ipcMain.handle('window:maximize', () => {
    if (mainWindow?.isMaximized()) mainWindow.unmaximize();
    else mainWindow?.maximize();
  });
  ipcMain.handle('window:close', () => mainWindow?.close());

  // ── Theme ─────────────────────────────────────────────────────────────────
  ipcMain.handle('theme:get', () => ({
    shouldUseDark: nativeTheme.shouldUseDarkColors,
    themeSource: nativeTheme.themeSource,
  }));

  ipcMain.handle('theme:set', (_event, source: 'system' | 'light' | 'dark') => {
    nativeTheme.themeSource = source;
    return { themeSource: nativeTheme.themeSource };
  });
}

// ── Protocol ─────────────────────────────────────────────────────────────────
if (process.defaultApp && process.argv.length >= 2) {
  app.setAsDefaultProtocolClient('titan', process.execPath, [path.resolve(process.argv[1]!)]);
} else {
  app.setAsDefaultProtocolClient('titan');
}

// ── App lifecycle ────────────────────────────────────────────────────────────
app.whenReady().then(async () => {
  protocol.handle('titan', (request) => {
    const filePath = request.url.replace('titan://', '');
    const baseDir = path.resolve(__dirname, '..');
    const fullPath = path.resolve(baseDir, filePath);
    if (!fullPath.startsWith(baseDir)) {
      return new Response('Forbidden', { status: 403 });
    }
    return net.fetch(`file://${fullPath}`);
  });

  registerIpcHandlers();
  mainWindow = await createWindow();

  app.on('activate', async () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = await createWindow();
    }
  });
}).catch((e: unknown) => {
  log.error('FontSync failed to start', e instanceof Error ? e : new Error(String(e)));
  app.quit();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('web-contents-created', (_event, contents) => {
  contents.on('will-navigate', (event, url) => {
    const parsedUrl = new URL(url);
    if (parsedUrl.protocol !== 'file:' && !url.startsWith('http://localhost')) {
      event.preventDefault();
    }
  });
});
