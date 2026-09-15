/* eslint-disable no-console */
// ─────────────────────────────────────────────────────────────────────────────
// Titan Design — Vector & Raster Design Studio
// Main Process (electron-vite)
// ─────────────────────────────────────────────────────────────────────────────
import { app, BrowserWindow, dialog, ipcMain, session, shell } from 'electron';
import { execFile } from 'child_process';
import { promisify } from 'util';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { getHardwareDriver } from './hardware-driver';
import { registerFontSyncIpc } from './font-sync';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const _require = createRequire(import.meta.url);
const execFileAsync = promisify(execFile);
const MAX_IMPORT_BYTES = 100 * 1024 * 1024;

let cachedNativeBridge: Record<string, unknown> | null = null;
function getNativeBridge(): Record<string, unknown> | null {
  if (cachedNativeBridge) return cachedNativeBridge;
  const candidates = [
    path.resolve(__dirname, '../../../../engines/titan-engine-bridge/index.node'),
    path.resolve(process.cwd(), 'engines/titan-engine-bridge/index.node'),
    path.resolve((process as unknown as { resourcesPath?: string }).resourcesPath ?? '', 'engines/titan-engine-bridge/index.node'),
    path.resolve(__dirname, '../engines/titan-engine-bridge/index.node'),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        cachedNativeBridge = _require(candidate) as Record<string, unknown>;
        return cachedNativeBridge;
      }
    } catch { /* try next candidate */ }
  }
  return null;
}

// Windows development machines with a blocked Chromium GPU/cache directory
// otherwise terminate the renderer before React can mount. The dev launcher
// opts into this safe mode; packaged builds keep Electron's normal acceleration.
if (process.env['TITAN_PLOTSYNC_SAFE_MODE'] === '1') {
  // Each dev-launched instance gets its own Chromium profile. This prevents
  // an already-open PlotSync window from holding the shared cache lock and
  // making the next launch report disk-cache access errors.
  const dataDir = path.join(os.tmpdir(), 'TitanPlotSync', 'dev', String(process.pid), 'user-data');
  const cacheDir = path.join(dataDir, 'cache');
  const sessionDir = path.join(dataDir, 'session');
  try { fs.mkdirSync(cacheDir, { recursive: true }); fs.mkdirSync(sessionDir, { recursive: true }); } catch { /* Electron will report a cache error if unavailable. */ }
  app.setPath('userData', dataDir);
  app.setPath('sessionData', sessionDir);
  app.setPath('cache', cacheDir);
  app.commandLine.appendSwitch('disable-gpu');
  app.commandLine.appendSwitch('disable-gpu-compositing');
  app.commandLine.appendSwitch('in-process-gpu');
  app.commandLine.appendSwitch('disk-cache-dir', cacheDir);
  app.disableHardwareAcceleration();
}


type ArtworkFormat = 'svg' | 'png' | 'jpeg' | 'webp' | 'gif' | 'bmp' | 'pdf' | 'eps' | 'ps' | 'ai' | 'tiff' | 'dxf';

interface ImportedArtworkPayload {
  name: string;
  format: ArtworkFormat;
  mimeType: string;
  dataUrl: string;
  renderedFrom?: string;
}

process.on('uncaughtException', (err) => {
  console.error('[PlotSync] Uncaught exception:', err);
});
process.on('unhandledRejection', (reason) => {
  console.error('[PlotSync] Unhandled rejection:', reason);
});

let mainWindow: BrowserWindow | null = null;

function bringWindowToFront(window: BrowserWindow): void {
  if (window.isDestroyed()) return;
  window.show();
  window.setSkipTaskbar(false);
  window.moveTop();
  window.focus();

  // A launcher-triggered process is not always treated as the foreground
  // application by Windows. Temporarily raising this one window makes the
  // first PlotSync launch visible without leaving it permanently on top.
  if (process.platform === 'win32') {
    window.setAlwaysOnTop(true, 'floating');
    setTimeout(() => {
      if (!window.isDestroyed()) window.setAlwaysOnTop(false);
    }, 1200);
  }

  app.focus({ steal: true });
  console.log('[PlotSync] Desktop window visible', { bounds: window.getBounds() });
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 600,
    title: 'Titan PlotSync — Vector Design & Cut',
    backgroundColor: '#0d0d1a',
    frame: false,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'hidden',
    trafficLightPosition: { x: 16, y: 14 },
    // Show the native desktop surface immediately. Waiting only for
    // ready-to-show can leave a child Electron process alive behind the
    // launcher when the renderer throws during its first React render.
    show: true,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      // Sandbox is always on. TITAN_PLOTSYNC_SAFE_MODE only selects a separate
      // Chromium profile + software rendering flags (see top of file) — it must
      // never weaken the renderer sandbox.
      sandbox: true,
    },
  });

  // Enforce Content Security Policy (mirrors PrintSync; dev server allowed only in dev).
  const DEV_SERVER_URL = process.env['ELECTRON_RENDERER_URL'];
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const csp = DEV_SERVER_URL
      ? "default-src 'self' http://localhost:*; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: https:; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self' http://localhost:* https://api.titan-suite.com wss://api.titan-suite.com"
      : "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: https:; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self' https://api.titan-suite.com wss://api.titan-suite.com";
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [csp],
      },
    });
  });

  // Lock down navigation: the renderer must never navigate away or pop windows.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (DEV_SERVER_URL && url.startsWith(DEV_SERVER_URL)) return;
    if (url.startsWith('file://')) return;
    event.preventDefault();
  });

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    console.error('[PlotSync] Renderer crashed:', details.reason, details.exitCode);
  });
  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription) => {
    console.error('[PlotSync] Failed to load:', errorCode, errorDescription);
  });
  mainWindow.webContents.on('console-message', ({ level, message, lineNumber, sourceId }) => {
    console.error(`[PlotSync] Renderer ${level}: ${message} (${sourceId}:${lineNumber})`);
  });
  let broughtToFront = false;
  const showOnce = () => {
    if (broughtToFront || !mainWindow || mainWindow.isDestroyed()) return;
    broughtToFront = true;
    bringWindowToFront(mainWindow);
  };
  mainWindow.webContents.on('did-finish-load', showOnce);
  mainWindow.once('ready-to-show', showOnce);

  if (process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL']);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));
  }

  mainWindow.on('closed', () => { mainWindow = null; });
  mainWindow.on('maximize', () => {
    mainWindow?.webContents.send('window:maximize-changed', true);
  });
  mainWindow.on('unmaximize', () => {
    mainWindow?.webContents.send('window:maximize-changed', false);
  });
}

import { registerDocumentHandlers } from '../document';
import { registerFileSystemHandlers } from '../filesystem';
import { registerColorHandlers } from '../color';
import { registerDevicesyncBridge } from './devicesync-bridge';

app.whenReady().then(() => {
  createWindow();
  
  // Register missing subsystem IPC channels
  registerDocumentHandlers();
  registerFileSystemHandlers();
  registerColorHandlers();
  registerDevicesyncBridge();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// ── IPC ──────────────────────────────────────────────────────────────────

ipcMain.handle('app:version', () => ({ version: '0.1.0', name: 'Titan PlotSync' }));
ipcMain.handle('app:platform', () => process.platform);

registerFontSyncIpc();

ipcMain.handle('window:minimize', () => mainWindow?.minimize());
ipcMain.handle('window:maximize', () => {
  if (mainWindow?.isMaximized()) mainWindow.unmaximize();
  else mainWindow?.maximize();
});
ipcMain.handle('window:close', () => mainWindow?.close());
ipcMain.handle('window:isMaximized', () => mainWindow?.isMaximized() ?? false);

// ── Artwork Import ───────────────────────────────────────────────────────

const artworkFilters: Electron.FileFilter[] = [
  { name: 'All supported artwork', extensions: ['svg', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'tif', 'tiff', 'pdf', 'eps', 'ps', 'ai', 'dxf'] },
  { name: 'Vector artwork', extensions: ['svg', 'eps', 'ps', 'ai', 'pdf', 'dxf'] },
  { name: 'Raster artwork', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'tif', 'tiff'] },
];

const rawArtworkMimeTypes: Partial<Record<ArtworkFormat, string>> = {
  svg: 'image/svg+xml',
  png: 'image/png',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
  dxf: 'image/vnd.dxf',
};

const requiresRasterization = new Set<ArtworkFormat>(['pdf', 'eps', 'ps', 'ai', 'tiff']);

ipcMain.handle('artwork:open', async (): Promise<{ ok: true; artwork: ImportedArtworkPayload } | { ok: false; cancelled?: boolean; error: string }> => {
  const openOptions: Electron.OpenDialogOptions = {
    title: 'Import Artwork',
    buttonLabel: 'Import Artwork',
    filters: artworkFilters,
    properties: ['openFile'],
  };
  const result = mainWindow
    ? await dialog.showOpenDialog(mainWindow, openOptions)
    : await dialog.showOpenDialog(openOptions);

  if (result.canceled || result.filePaths.length === 0) {
    return { ok: false, cancelled: true, error: 'Import cancelled' };
  }

  try {
    return { ok: true, artwork: await loadArtworkFile(result.filePaths[0]!) };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to import artwork';
    console.error('[PlotSync] Artwork import failed:', message);
    return { ok: false, error: message };
  }
});

async function loadArtworkFile(filePath: string): Promise<ImportedArtworkPayload> {
  const extension = path.extname(filePath).slice(1).toLowerCase();
  const format = extension === 'jpg' ? 'jpeg' : extension === 'tif' ? 'tiff' : extension as ArtworkFormat;

  if (!['svg', 'png', 'jpeg', 'webp', 'gif', 'bmp', 'pdf', 'eps', 'ps', 'ai', 'tiff', 'dxf'].includes(format)) {
    throw new Error(`.${extension || 'unknown'} files are not supported yet.`);
  }

  const stats = await fs.promises.stat(filePath);
  if (stats.size > MAX_IMPORT_BYTES) {
    throw new Error(`${path.basename(filePath)} is larger than the 100 MB import limit.`);
  }

  if (requiresRasterization.has(format)) {
    const png = await rasterizeArtwork(filePath);
    return {
      name: path.basename(filePath),
      format,
      mimeType: 'image/png',
      dataUrl: `data:image/png;base64,${png.toString('base64')}`,
      renderedFrom: format.toUpperCase(),
    };
  }

  const mimeType = rawArtworkMimeTypes[format]!;
  const data = await fs.promises.readFile(filePath);
  return {
    name: path.basename(filePath),
    format,
    mimeType,
    dataUrl: `data:${mimeType};base64,${data.toString('base64')}`,
  };
}

async function rasterizeArtwork(filePath: string): Promise<Buffer> {
  const magick = await resolveImageMagick();
  if (!magick) {
    throw new Error('PDF, EPS, AI, PS, and TIFF import requires ImageMagick. Install ImageMagick or import an SVG, PNG, JPEG, WebP, GIF, BMP, or DXF file.');
  }

  const tempDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'titan-plotsync-import-'));
  const outputPath = path.join(tempDir, 'artwork.png');
  try {
    await execFileAsync(magick, [
      '-density', '144',
      `${filePath}[0]`,
      '-background', 'none',
      '-alpha', 'on',
      '-strip',
      '-resize', '4096x4096>',
      `PNG32:${outputPath}`,
    ], { windowsHide: true, maxBuffer: 16 * 1024 * 1024 });
    return await fs.promises.readFile(outputPath);
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'unknown conversion error';
    throw new Error(`Could not render ${path.basename(filePath)} for import: ${detail}`);
  } finally {
    await fs.promises.rm(tempDir, { recursive: true, force: true });
  }
}

async function resolveImageMagick(): Promise<string | null> {
  const candidates = [
    process.env['TITAN_MAGICK_PATH'],
    'magick',
    'C:\\Program Files\\ImageMagick-7.1.2-Q16-HDRI\\magick.exe',
    'C:\\Program Files\\ImageMagick-7.1.1-Q16-HDRI\\magick.exe',
  ].filter((candidate): candidate is string => Boolean(candidate));

  for (const candidate of candidates) {
    try {
      await execFileAsync(candidate, ['-version'], { windowsHide: true, maxBuffer: 1024 * 1024 });
      return candidate;
    } catch {
      // Try the next known executable location.
    }
  }
  return null;
}

// ── Engine Bridge Handlers ──────────────────────────────────────────────

/** Load the native titan-engine-bridge N-API module (null when unavailable). */
async function loadNativeBridge(): Promise<Record<string, (...args: unknown[]) => unknown> | null> {
  return (getNativeBridge() as Record<string, (...args: unknown[]) => unknown> | null) ?? null;
}

// Exact Rust boolean operations (union / subtract / intersect / xor).
ipcMain.handle('engine:booleanOperation', async (_e, subject: Array<{ x: number; y: number }>, clip: Array<{ x: number; y: number }>, operation: string) => {
  try {
    const bridge = await loadNativeBridge();
    const fn = bridge?.boolean_operation as
      | ((subject: Array<{ x: number; y: number }>, clip: Array<{ x: number; y: number }>, op: string) => Array<Array<{ x: number; y: number }>>)
      | undefined;
    if (!fn) return { success: false, error: 'Native boolean engine unavailable' };
    const polygons = fn(subject, clip, operation);
    return { success: true, polygons, source: 'native-rust' };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
});

// Exact Rust polygon offsetting with round/bevel/miter joins and
// self-intersection cleanup — strictly better than the JS vertex-normal
// approximation used in the renderer fallback.
ipcMain.handle('engine:offsetPolygon', async (_e, points: Array<{ x: number; y: number }>, distance: number, joinStyle: string, tolerance: number) => {
  try {
    const bridge = await loadNativeBridge();
    const fn = bridge?.offset_polygon as
      | ((points: Array<{ x: number; y: number }>, distance: number, join: string, tolerance: number) => { single?: Array<{ x: number; y: number }>; multiple?: Array<Array<{ x: number; y: number }>> })
      | undefined;
    if (!fn) return { success: false, error: 'Native offset engine unavailable' };
    const result = fn(points, distance, joinStyle, tolerance);
    // offset_polygon returns serde_json { Single: [...], Multiple: [[...]] }
    // or napi object variants depending on the result arity.
    const asAny = result as unknown as { Single?: Array<{ x: number; y: number }>; Multiple?: Array<Array<{ x: number; y: number }>> };
    const polygons = asAny.Single
      ? [asAny.Single]
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      : asAny.Multiple ?? (Array.isArray((result as any)?.[0]?.x) ? result : []) as unknown as Array<Array<{ x: number; y: number }>>;
    return { success: true, polygons, source: 'native-rust' };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
});

ipcMain.handle('engine:getVersions', async () => {
  try {
    const bridge = getNativeBridge() as { engine_versions?: () => Record<string, string> } | null;
    return { 
      success: true, 
      versions: bridge?.engine_versions ? bridge.engine_versions() : { bridge: 'unknown' }
    };
  } catch {
    return { success: false, versions: { bridge: 'not-available' } };
  }
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
ipcMain.handle('engine:nestShapes', async (_e, shapes: any[][], containerWidth: number, containerHeight: number, options?: { iterations?: number; angleStep?: number; spacing?: number }) => {
  try {
    const bridge = getNativeBridge() as {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      nest_shapes?: (shapes: any[][], width: number, height: number) => any;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      nest_shapes_with_options?: (shapes: any[][], width: number, height: number, iterations: number, angleStep: number, spacing: number) => any;
    } | null;
    
    if (bridge?.nest_shapes_with_options || bridge?.nest_shapes) {
      const iterations = Math.max(1, Math.round(options?.iterations ?? 5));
      const angleStep = Math.max(1, options?.angleStep ?? 45);
      const spacing = Math.max(0, options?.spacing ?? 3);
      const result = bridge.nest_shapes_with_options
        ? bridge.nest_shapes_with_options(shapes, containerWidth, containerHeight, iterations, angleStep, spacing)
        : bridge.nest_shapes!(shapes, containerWidth, containerHeight);
      return { success: true, result: JSON.parse(result) };
    } else {
      // Fallback: simple row-based nesting
      const positions: Array<{ x: number; y: number; rotation: number }> = [];
      let currentX = 0;
      let currentY = 0;
      let rowHeight = 0;
      
      for (const shape of shapes) {
        const width = shape[1]?.x - shape[0]?.x || 100;
        const height = shape[2]?.y - shape[0]?.y || 100;
        
        if (currentX + width > containerWidth) {
          currentX = 0;
          currentY += rowHeight;
          rowHeight = 0;
        }
        
        positions.push({ x: currentX, y: currentY, rotation: 0 });
        currentX += width + Math.max(0, options?.spacing ?? 3);
        rowHeight = Math.max(rowHeight, height);
      }
      
      return {
        success: true,
        // Honest fallback: no native engine, so no real efficiency metrics.
        // The UI renders an "approximate" badge when these are null.
        result: {
          positions,
          efficiency: null,
          usedArea: null,
          rollWidth: containerWidth,
          rollLength: currentY + rowHeight,
          shapeCount: shapes.length,
          unplacedIds: [],
          optimizationTimeMs: 0,
          efficiencyScore: null,
          nfpQueries: 0,
          approximate: true,
        }
      };
    }
  } catch (error) {
    console.error('Nesting failed:', error);
    return { success: false, error: (error as Error).message };
  }
});

ipcMain.handle('engine:detectContour', async (_e, imageData: ImageData, threshold: number) => {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const bridge = getNativeBridge() as { detect_contour?: (imageData: any, width: number, height: number, threshold: number) => any } | null;
    
    if (bridge?.detect_contour) {
      const { width, height, data } = imageData;
      const result = bridge.detect_contour(data, width, height, threshold);
      return { success: true, result };
    } else {
      // Honest fallback: raw dark-pixel dump is NOT a contour. Report failure
      // so the UI can say the native engine is required instead of pretending
      // an unordered point cloud is a usable cut line.
      return { success: false, error: 'Native contour engine unavailable — bitmap tracing requires the Rust engine bridge.' };
    }
  } catch (error) {
    console.error('Contour detection failed:', error);
    return { success: false, error: (error as Error).message };
  }
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
ipcMain.handle('engine:optimizeCutPath', async (_e, cutPath: any[], bladeWidth: number, overcut: number) => {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const bridge = getNativeBridge() as { optimize_cut_path_simple?: (path: any[], bladeWidth: number, overcut: number) => any } | null;

    if (bridge?.optimize_cut_path_simple) {
      const result = bridge.optimize_cut_path_simple(cutPath, bladeWidth, overcut);
      return { success: true, result };
    } else {
      // Honest fallback: no native optimizer — say so instead of returning the
      // input unchanged labelled as "optimized".
      return { success: false, error: 'Native cut-path optimizer unavailable — optimization requires the Rust engine bridge.' };
    }
  } catch (error) {
    console.error('Cut path optimization failed:', error);
    return { success: false, error: (error as Error).message };
  }
});

// ── Plotter Command Verification ───────────────────────────────────────────

ipcMain.handle('plotter:verifyGcode', async (_e, gcode: string) => {
  try {
    const bridge = getNativeBridge() as { verify_gcode_output?: (gcode: string) => Record<string, unknown> } | null;
    
    if (bridge?.verify_gcode_output) {
      const result = bridge.verify_gcode_output(gcode);
      return { success: true, result };
    } else {
      return { success: false, unavailable: true, error: 'G-code verification not available (native engine bridge stale or missing)' };
    }
  } catch (error) {
    console.error('G-code verification failed:', error);
    return { success: false, error: (error as Error).message };
  }
});

ipcMain.handle('plotter:verifyHpgl2', async (_e, hpgl: string) => {
  try {
    const bridge = getNativeBridge() as { verify_hpgl2_output?: (hpgl: string) => Record<string, unknown> } | null;
    
    if (bridge?.verify_hpgl2_output) {
      const result = bridge.verify_hpgl2_output(hpgl);
      return { success: true, result };
    } else {
      return { success: false, unavailable: true, error: 'HP-GL/2 verification not available (native engine bridge stale or missing)' };
    }
  } catch (error) {
    console.error('HP-GL/2 verification failed:', error);
    return { success: false, error: (error as Error).message };
  }
});

ipcMain.handle('plotter:verifyGpgl', async (_e, pgpl: string) => {
  try {
    const bridge = getNativeBridge() as { verify_gpgl_output?: (pgpl: string) => Record<string, unknown> } | null;
    
    if (bridge?.verify_gpgl_output) {
      const result = bridge.verify_gpgl_output(pgpl);
      return { success: true, result };
    } else {
      return { success: false, unavailable: true, error: 'GPGL verification not available (native engine bridge stale or missing)' };
    }
  } catch (error) {
    console.error('GPGL verification failed:', error);
    return { success: false, error: (error as Error).message };
  }
});

// ── Benchmarking Infrastructure ─────────────────────────────────────────────

ipcMain.handle('benchmark:run', async (_e, operation: string, iterations: number) => {
  try {
    const bridge = getNativeBridge() as { run_benchmark?: (operation: string, iterations: number) => Record<string, unknown> } | null;
    
    if (bridge?.run_benchmark) {
      const result = bridge.run_benchmark(operation, iterations);
      return { success: true, result };
    } else {
      return { success: false, error: 'Benchmark function not available' };
    }
  } catch (error) {
    console.error('Benchmark failed:', error);
    return { success: false, error: (error as Error).message };
  }
});

ipcMain.handle('benchmark:getResults', async () => {
  try {
    const bridge = getNativeBridge() as { get_benchmark_results?: () => Record<string, unknown> } | null;
    
    if (bridge?.get_benchmark_results) {
      const results = bridge.get_benchmark_results();
      return { success: true, results };
    } else {
      return { success: false, error: 'Benchmark results not available' };
    }
  } catch (error) {
    console.error('Failed to get benchmark results:', error);
    return { success: false, error: (error as Error).message };
  }
});

ipcMain.handle('benchmark:clear', async () => {
  try {
    const bridge = getNativeBridge() as { clear_benchmark_results?: () => void } | null;
    
    if (bridge?.clear_benchmark_results) {
      bridge.clear_benchmark_results();
      return { success: true };
    } else {
      return { success: false, error: 'Benchmark clear not available' };
    }
  } catch (error) {
    console.error('Failed to clear benchmark results:', error);
    return { success: false, error: (error as Error).message };
  }
});

ipcMain.handle('benchmark:nesting', async (_e, shapesCount: number, containerWidth: number, containerHeight: number) => {
  try {
    const bridge = getNativeBridge() as { benchmark_nesting?: (shapesCount: number, containerWidth: number, containerHeight: number) => Record<string, unknown> } | null;
    
    if (bridge?.benchmark_nesting) {
      const result = bridge.benchmark_nesting(shapesCount, containerWidth, containerHeight);
      return { success: true, result };
    } else {
      return { success: false, error: 'Nesting benchmark not available' };
    }
  } catch (error) {
    console.error('Nesting benchmark failed:', error);
    return { success: false, error: (error as Error).message };
  }
});

// ── Memory Profiling ──────────────────────────────────────────────────────

ipcMain.handle('memory:getBufferStats', async () => {
  try {
    const bridge = getNativeBridge() as { get_buffer_pool_stats?: () => Record<string, unknown> } | null;
    
    if (bridge?.get_buffer_pool_stats) {
      const stats = bridge.get_buffer_pool_stats();
      return { success: true, stats };
    } else {
      return { success: false, error: 'Buffer stats not available' };
    }
  } catch (error) {
    console.error('Failed to get buffer stats:', error);
    return { success: false, error: (error as Error).message };
  }
});

ipcMain.handle('memory:detectLeaks', async () => {
  try {
    const bridge = getNativeBridge() as { detect_memory_leaks?: () => Record<string, unknown> } | null;
    
    if (bridge?.detect_memory_leaks) {
      const leakInfo = bridge.detect_memory_leaks();
      return { success: true, leakInfo };
    } else {
      return { success: false, error: 'Leak detection not available' };
    }
  } catch (error) {
    console.error('Failed to detect memory leaks:', error);
    return { success: false, error: (error as Error).message };
  }
});

ipcMain.handle('memory:resetStats', async () => {
  try {
    const bridge = getNativeBridge() as { reset_buffer_pool_stats?: () => void } | null;
    
    if (bridge?.reset_buffer_pool_stats) {
      bridge.reset_buffer_pool_stats();
      return { success: true };
    } else {
      return { success: false, error: 'Stats reset not available' };
    }
  } catch (error) {
    console.error('Failed to reset buffer stats:', error);
    return { success: false, error: (error as Error).message };
  }
});

// ── Hardware Driver Integration ─────────────────────────────────────────────

ipcMain.handle('hardware:connect', async (_e, config) => {
  try {
    const driver = getHardwareDriver();
    const result = await driver.connect(config);
    return result;
  } catch (error) {
    console.error('Hardware connection failed:', error);
    return { success: false, error: (error as Error).message };
  }
});

ipcMain.handle('hardware:disconnect', async () => {
  try {
    const driver = getHardwareDriver();
    driver.disconnect();
    return { success: true };
  } catch (error) {
    console.error('Hardware disconnect failed:', error);
    return { success: false, error: (error as Error).message };
  }
});

ipcMain.handle('hardware:getStatus', async () => {
  try {
    const driver = getHardwareDriver();
    const status = driver.getStatus();
    return { success: true, status };
  } catch (error) {
    console.error('Failed to get hardware status:', error);
    return { success: false, error: (error as Error).message };
  }
});

// Enumerate usbprint virtual RAW ports (USB001…) for cutters bound to the
// Windows printer class instead of a CDC COM port. Operator picks the right
// one explicitly — Windows does not record which cutter owns which RAW port.
ipcMain.handle('hardware:listUsbPrintPorts', async () => {
  try {
    const { execFile } = await import('child_process');
    const { promisify } = await import('util');
    const execFileAsync = promisify(execFile);
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command',
        "Get-PnpDevice -PresentOnly | Where-Object { $_.InstanceId -like 'USBPRINT*' } | ForEach-Object { if ($_.InstanceId -match '(USB\\d{3})$') { $Matches[1] } }"],
      { timeout: 10_000, windowsHide: true },
    );
    const ports = [...new Set(stdout.split(/\r?\n/).map((l) => l.trim()).filter(Boolean))];
    return { success: true, ports };
  } catch (error) {
    return { success: false, error: (error as Error).message, ports: [] };
  }
});

ipcMain.handle('hardware:listPorts', async () => {
  try {
    const driver = getHardwareDriver();
    const result = await driver.listSerialPorts();
    try {
      const bridge = getNativeBridge() as {
        discover_usb_serial_ports?: () => Array<{
          port_name: string;
          chip: string;
          vendor_id: number;
          product_id: number;
          manufacturer: string | null;
          product: string | null;
          serial_number: string | null;
        }>;
      } | null;
      if (typeof bridge?.discover_usb_serial_ports === 'function') {
        const usbPorts = bridge.discover_usb_serial_ports() ?? [];
        const known = new Set((result.ports ?? []).map((p) => p.path));
        for (const usb of usbPorts) {
          if (known.has(usb.port_name)) continue;
          (result.ports ??= []).push({
            path: usb.port_name,
            manufacturer: [usb.chip, usb.manufacturer ?? usb.product ?? undefined].filter(Boolean).join(' · ') || undefined,
            serialNumber: usb.serial_number ?? undefined,
          });
        }
      }
    } catch {
      // Native bridge unavailable — plain serial enumeration is still returned.
    }
    return result;
  } catch (error) {
    console.error('Failed to list serial ports:', error);
    return { success: false, error: (error as Error).message };
  }
});

ipcMain.handle('hardware:queueJob', async (_e, job) => {
  try {
    const driver = getHardwareDriver();
    driver.queueJob(job);
    return { success: true };
  } catch (error) {
    console.error('Failed to queue job:', error);
    return { success: false, error: (error as Error).message };
  }
});

ipcMain.handle('hardware:cancelJob', async (_e, jobId) => {
  try {
    const driver = getHardwareDriver();
    const cancelled = driver.cancelJob(jobId);
    return { success: true, cancelled };
  } catch (error) {
    console.error('Failed to cancel job:', error);
    return { success: false, error: (error as Error).message };
  }
});

ipcMain.handle('hardware:getQueueStatus', async () => {
  try {
    const driver = getHardwareDriver();
    const status = driver.getQueueStatus();
    return { success: true, status };
  } catch (error) {
    console.error('Failed to get queue status:', error);
    return { success: false, error: (error as Error).message };
  }
});

ipcMain.handle('hardware:sendData', async (_e, data) => {
  try {
    const driver = getHardwareDriver();
    const result = await driver.sendData(data);
    return result;
  } catch (error) {
    console.error('Failed to send data:', error);
    return { success: false, error: (error as Error).message };
  }
});

ipcMain.handle('hardware:sendHpgl2', async (_e, hpgl) => {
  try {
    const driver = getHardwareDriver();
    const result = await driver.sendHpgl2(hpgl);
    return result;
  } catch (error) {
    console.error('Failed to send HP-GL/2:', error);
    return { success: false, error: (error as Error).message };
  }
});

ipcMain.handle('hardware:sendGcode', async (_e, gcode) => {
  try {
    const driver = getHardwareDriver();
    const result = await driver.sendGcode(gcode);
    return result;
  } catch (error) {
    console.error('Failed to send G-Code:', error);
    return { success: false, error: (error as Error).message };
  }
});

ipcMain.handle('hardware:sendGpgl', async (_e, gpgl) => {
  try {
    const driver = getHardwareDriver();
    const result = await driver.sendGpgl(gpgl);
    return result;
  } catch (error) {
    console.error('Failed to send GPGL:', error);
    return { success: false, error: (error as Error).message };
  }
});
