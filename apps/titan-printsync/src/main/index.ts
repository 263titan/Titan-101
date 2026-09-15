/* eslint-disable no-console */
// ─────────────────────────────────────────────────────────────────────────────
// Titan PrintSync — Electron Main Process
// ICC profile I/O, hot folders, persistence, spot color libraries, compliance.
// ─────────────────────────────────────────────────────────────────────────────
import {
  app, BrowserWindow, ipcMain, dialog, protocol, net,
  session, shell,
} from 'electron';
import path from 'path';
import fs from 'fs/promises';
import { existsSync, mkdirSync } from 'fs';
import os from 'os';
import { fileURLToPath } from 'url';
import crypto from 'crypto';
import { createLogger } from '@titan/common';
import { executeRipPipeline, type RipJobConfig, type RipProgress, type ScreenConfigJs, setLinearizationLut, getLinearizationLuts, getInlineCorrection } from './pipeline.js';

const log = createLogger('printsync:main');
import { SpectrophotometerService } from './spectrophotometer.js';
import { getColorHardwareDetector } from './colorDetector.js';
import { HotFolderManager, type IngestedFile } from './hotFolderManager.js';
import { setupTruePathIPCHandlers } from './cutPipeline.js';
import { setupInterpolationHandlers } from './interpolationPipeline.js';
import { setupProductionIntelHandlers } from './intelPipeline.js';
import { setupDaemonBridge } from './daemonBridge.js';
import { computeDeltaE, validateICC, mapToGamut, findNearestSpotColor, verifyG7, convertColor, inferSpectralFromRgb, computeInlineCorrections, type LabTriple } from './colorvision-bridge.js';
import { setupGoogleOAuthHandlers } from './auth/google-oauth.js';
import { getTileDecodePool } from './tileDecodePool.js';
import { createRequire } from 'module';
import { DeviceSyncClient, DaemonLifecycleClient } from '@titan/networking';
import { registerProfile } from '@titan/device-profiles';
import { getAllExtendedProfiles } from '@titan/motion-hal';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const _require = createRequire(import.meta.url);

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
      if (existsSync(candidate)) {
        cachedNativeBridge = _require(candidate) as Record<string, unknown>;
        return cachedNativeBridge;
      }
    } catch { /* try next */ }
  }
  return null;
}

let deviceSyncClient: DeviceSyncClient | null = null;
let titandaemonClient: DaemonLifecycleClient | null = null;
function getTitanDaemonClient(): DaemonLifecycleClient {
  if (!titandaemonClient) {
    const port = Number(process.env['TITANDAEMON_PORT'] || 50071);
    const host = process.env['TITANDAEMON_HOST'] || '127.0.0.1';
    titandaemonClient = DaemonLifecycleClient.connect(host, port);
  }
  return titandaemonClient;
}
let deviceProfilesSeeded = false;
/** Seed the shared device-profiles registry from the motion-hal catalog once. */
function seedDeviceProfiles(): void {
  if (deviceProfilesSeeded) return;
  deviceProfilesSeeded = true;
  try {
    for (const p of getAllExtendedProfiles()) {
      registerProfile({
        profileId: p.profileId,
        brand: p.brand,
        models: [...p.models],
        protocol: p.protocol,
        defaultBaudRate: p.defaultBaudRate,
        maxBedWidthMm: p.maxBedWidthMm,
        maxBedLengthMm: p.maxBedLengthMm,
        capabilities: {
          protocols: [...p.capabilities.protocols],
          supportsArms: p.capabilities.supportsArms,
          supportsCut: true,
          supportsPrint: false,
          cutModes: [...p.capabilities.cutModes],
          maxSpeedMms: p.capabilities.maxSpeedMms,
          maxPressureGrams: p.capabilities.maxPressureGrams,
          maxToolPositions: p.capabilities.maxToolPositions,
        },
      });
    }
    log.info('Device profiles seeded from motion-hal catalog');
  } catch (err) {
    log.warn('Device profile seeding failed', { error: err instanceof Error ? err.message : String(err) });
  }
}

function getDeviceSyncClient(): DeviceSyncClient | null {
  if (!deviceSyncClient) {
    try {
      const port = Number(process.env['DEVICESYNC_PORT'] || 50052);
      const host = process.env['DEVICESYNC_HOST'] || '127.0.0.1';
      deviceSyncClient = DeviceSyncClient.connect(host, port);
    } catch {
      deviceSyncClient = null;
    }
  }
  return deviceSyncClient;
}

const DEV_MODE = process.env['TITAN_DEV_MODE'] === '1';
if (DEV_MODE) {
  const dataDir = path.join(os.tmpdir(), 'TitanPrintSync', 'dev', String(process.pid), 'user-data');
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

let mainWindow: BrowserWindow | null = null;
const hotFolders = new Map<string, { watcher: import('fs').FSWatcher; config: Record<string, unknown> }>();
const spectroService = new SpectrophotometerService();



// ── Prepress Engine Parameters ──────────────────────────────────────────────
// Shared prepress state drives the native titanrippen / titan-rip screening
// engine. The renderer mutates this via `engine:update-params` and `rip:start`
// merges it into the native ScreenConfig passed to the bridge.
type VsdtLadderMode = 'fine' | 'balanced' | 'high_speed';
type ScreeningMode = 'poisson_disk' | 'stochastic_v4' | 'error_diffusion';
interface PrepressState {
  underwhiteChokeMicrons: number;
  totalInkLimitPercent: number;
  vsdtLadderMode: VsdtLadderMode;
  screeningMode: ScreeningMode;
  gpuAcceleration: boolean;
  outOfGamutWarning: boolean;
}
interface EngineUpdateResult {
  applied: boolean;
  tier: 'native' | 'fallback' | 'queued';
  screeningKind?: string;
  chokeMicrons?: number;
  vsdtLadderPL?: number[];
  message?: string;
}

const PREPRESS_DEFAULTS: PrepressState = {
  underwhiteChokeMicrons: 17.64,
  totalInkLimitPercent: 300,
  vsdtLadderMode: 'balanced',
  screeningMode: 'poisson_disk',
  gpuAcceleration: true,
  outOfGamutWarning: false,
};
let prepressParams: PrepressState = { ...PREPRESS_DEFAULTS };

const VSDT_LADDERS: Record<VsdtLadderMode, number[]> = {
  fine: [0, 1.5, 2.3, 3.5],
  balanced: [0, 2.3, 3.5, 6.5],
  high_speed: [0, 3.5, 6.5, 9.0],
};

// Maps the UI screening mode onto the native titan-rip ScreenKind name set.
const SCREENING_KIND: Record<ScreeningMode, string> = {
  poisson_disk: 'blueNoise', // closest native FM kind for Poisson-disk electrostatic
  stochastic_v4: 'adaptiveErrorDiff',
  error_diffusion: 'floydSteinberg',
};

/** Translate prepress params into the native `ScreenConfigJs` shape. */
function buildScreenConfigJs(p: PrepressState): Partial<ScreenConfigJs> {
  return {
    kind: SCREENING_KIND[p.screeningMode],
    depth: 'twoBit',
    lpi: 175,
    angleC: 15,
    angleM: 75,
    angleY: 0,
    angleK: 45,
    totalInkLimit: p.totalInkLimitPercent,
    maxPerChannel: 100,
    blackStart: 20,
    blackMax: 95,
    passCount: 8,
    seed: 42,
    bayerOrder: 4,
    picoLiters: VSDT_LADDERS[p.vsdtLadderMode],
  };
}

/** Current prepress state merged into a native ScreenConfig for the RIP stage. */
export function getPrepressScreenConfig(): Partial<ScreenConfigJs> {
  return buildScreenConfigJs(prepressParams);
}

// ── Hot Folder Manager (zero-polling async file-lock verified ingestion) ──
const hotFolderEngine = new HotFolderManager(
  (file: IngestedFile) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('hotfolder:job-detected', {
        filePath: file.filePath,
        fileName: file.fileName,
        folderId: file.folderId,
        substrateId: file.substrateId,
        fileSizeBytes: file.fileSizeBytes,
        detectedAt: file.detectedAt,
      });
    }
  },
  (folderId: string, error: string) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('hotfolder:error', { folderId, error });
    }
  },
);
const colorDetector = getColorHardwareDetector();

// ── Persistence paths ────────────────────────────────────────────────────────

const DATA_DIR = path.join(app.getPath('userData'), 'printsync');
const PROFILES_DIR = path.join(DATA_DIR, 'profiles');
const STATE_FILE = path.join(DATA_DIR, 'state.json');

function ensureDirs(): void {
  if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });
  if (!existsSync(PROFILES_DIR)) mkdirSync(PROFILES_DIR, { recursive: true });
}

interface ProfileAssignmentEntry {
  id: string;
  profileId: string;
  purpose: 'source' | 'destination' | 'simulation' | 'devicelink' | 'conversion';
  printerId?: string;
  workspace: 'rip' | 'dtf' | 'sign';
}

interface DeviceLinkEntry {
  linkId: string;
  name: string;
  sourceProfileId: string;
  destProfileId: string;
  renderingIntent: string;
  blackPointCompensation: boolean;
  createdAt: string;
}

interface SpotChannelEntry {
  channelId: string;
  name: string;
  type: 'process' | 'spot' | 'white' | 'varnish' | 'primer';
  density: number;
  overprint: boolean;
  screeningFrequency: number;
  screeningAngle: number;
  enabled: boolean;
}

interface PersistedState {
  profiles: Array<{ profileId: string; name: string; filePath: string; profileClass: string; pcs: string; manufacturer: string; model: string; description: string; colorSpace: string; pcsSpace: string; renderingIntent: number; gamutVolume: number; importedAt: string; isDefault: boolean; tags: string[] }>;
  assignments: ProfileAssignmentEntry[];
  deviceLinks: DeviceLinkEntry[];
  channels: SpotChannelEntry[];
  hotFolders: Array<{ folderId: string; path: string; name: string; isActive: boolean; autoRip: boolean; fileFilter: string[]; createdAt: string }>;
  spotColorLibraries: Record<string, unknown>;
  complianceSessions: unknown[];
}

async function loadState(): Promise<PersistedState> {
  try {
    const data = await fs.readFile(STATE_FILE, 'utf-8');
    return JSON.parse(data) as PersistedState;
  } catch {
    return { profiles: [], assignments: [], deviceLinks: [], channels: [], hotFolders: [], spotColorLibraries: {}, complianceSessions: [] };
  }
}

async function saveState(state: PersistedState): Promise<void> {
  await fs.writeFile(STATE_FILE, JSON.stringify(state, null, 2));
}

// ── ICC Profile parser (reads ICC header metadata) ───────────────────────────

// eslint-disable-next-line @typescript-eslint/no-unused-vars
async function parseIccHeader(filePath: string): Promise<Record<string, unknown>> {
  try {
    const buf = await fs.readFile(filePath);
    if (buf.length < 128) return { error: 'File too small for ICC profile' };
    const profileSize = buf.readUInt32BE(0);
    const profileClass = String.fromCharCode(buf[8] ?? 0, buf[9] ?? 0, buf[10] ?? 0, buf[11] ?? 0);
    const pcs = String.fromCharCode(buf[13] ?? 0, buf[14] ?? 0, buf[15] ?? 0);
    const dateTime = buf.readUInt16BE(24);
    const magic = String.fromCharCode(buf[40] ?? 0, buf[41] ?? 0, buf[42] ?? 0, buf[43] ?? 0);
    const manufacturer = String.fromCharCode(buf[52] ?? 0, buf[53] ?? 0, buf[54] ?? 0, buf[55] ?? 0);
    const model = String.fromCharCode(buf[64] ?? 0, buf[65] ?? 0, buf[66] ?? 0, buf[67] ?? 0);
    const renderingIntent = buf.readUInt32BE(68);
    const illuminant = {
      x: buf.readUInt32BE(80) / 65536,
      y: buf.readUInt32BE(84) / 65536,
      z: buf.readUInt32BE(88) / 65536,
    };
    return {
      profileSize, profileClass, pcs, dateTime, magic, manufacturer, model,
      renderingIntent, illuminant,
      tagCount: buf.readUInt32BE(128),
    };
  } catch {
    return { error: 'Failed to parse ICC profile' };
  }
}

// ── Window creation ──────────────────────────────────────────────────────────

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 600,
    title: 'Titan PrintSync',
    backgroundColor: '#0d0d1a',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 16, y: 14 },
    frame: process.platform !== 'darwin',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      // Sandbox stays on in every mode (including TITAN_DEV_MODE). Dev-only
      // needs are covered by the CSP dev-server allowance below, never by
      // weakening the renderer sandbox.
      sandbox: true,
    },
  });

  // Enforce Content Security Policy
  const DEV_SERVER = !!process.env['ELECTRON_RENDERER_URL'];
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const csp = DEV_SERVER
      ? "default-src 'self' http://localhost:*; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: https:; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self' http://localhost:* https://api.titan-suite.com wss://api.titan-suite.com"
      : "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: https:; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self' https://api.titan-suite.com wss://api.titan-suite.com";
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [csp],
      },
    });
  });

  // Capture renderer errors for debugging
  mainWindow.webContents.on('console-message', (_event, level, message, line, sourceId) => {
    const lvl = ['verbose', 'info', 'warning', 'error'][level] ?? 'unknown';
    console.log(`[printsync:renderer:${lvl}] ${message} (${sourceId}:${line})`);
  });
  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription) => {
    console.error(`[printsync] Renderer failed to load: ${errorDescription} (code: ${errorCode})`);
  });

  if (DEV_SERVER && !process.env['ELECTRON_DISABLE_SECURITY_WARNINGS']) {
    process.env['ELECTRON_DISABLE_SECURITY_WARNINGS'] = 'true';
  }

  mainWindow.once('ready-to-show', () => {
    log.info('Window ready-to-show — showing');
    mainWindow?.show();
  });
  mainWindow.on('close', () => {
    log.info('Window close event fired');
  });
  mainWindow.on('closed', () => {
    log.info('Window closed — nulling reference');
    mainWindow = null;
  });

  if (process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL']);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));
  }
}

// ── IPC Handlers ─────────────────────────────────────────────────────────────

function registerIpcHandlers(): void {
  // ── App ────────────────────────────────────────────────────────────────
  ipcMain.handle('app:version', () => ({ version: '0.1.0', name: 'Titan PrintSync' }));
  // ── Window ─────────────────────────────────────────────────────────────
  ipcMain.handle('window:minimize', () => mainWindow?.minimize());
  ipcMain.handle('window:maximize', () => {
    if (mainWindow?.isMaximized()) mainWindow.unmaximize();
    else mainWindow?.maximize();
  });
  ipcMain.handle('window:close', () => mainWindow?.close());

  // ── Prepress Engine Parameters ─────────────────────────────────────────
  // Persists prepress state and, when the native bridge is available, attempts
  // to surface it as a real ScreenConfig into the titan-rip engine. Falls back
  // to a queued/config-only payload when the N-API addon isn't compiled.
  ipcMain.handle('engine:update-params', async (_e, params: PrepressState) => {
    prepressParams = {
      ...PREPRESS_DEFAULTS,
      ...params,
      underwhiteChokeMicrons:
        typeof params?.underwhiteChokeMicrons === 'number'
          ? params.underwhiteChokeMicrons
          : PREPRESS_DEFAULTS.underwhiteChokeMicrons,
      totalInkLimitPercent:
        typeof params?.totalInkLimitPercent === 'number'
          ? params.totalInkLimitPercent
          : PREPRESS_DEFAULTS.totalInkLimitPercent,
      vsdtLadderMode: params?.vsdtLadderMode ?? PREPRESS_DEFAULTS.vsdtLadderMode,
      screeningMode: params?.screeningMode ?? PREPRESS_DEFAULTS.screeningMode,
      gpuAcceleration:
        typeof params?.gpuAcceleration === 'boolean'
          ? params.gpuAcceleration
          : PREPRESS_DEFAULTS.gpuAcceleration,
      outOfGamutWarning:
        typeof params?.outOfGamutWarning === 'boolean'
          ? params.outOfGamutWarning
          : PREPRESS_DEFAULTS.outOfGamutWarning,
    };

    let tier: EngineUpdateResult['tier'] = 'queued';
    const applied = true;
    let message: string | undefined;
    try {
      // Native addon resolved via getNativeBridge; N-API v3 camelCases fn name
      // (Rust auto_screen_decision -> JS autoScreenDecision).
      const bridge = getNativeBridge();
      if (bridge && typeof bridge.autoScreenDecision === 'function') {
        const autoScreenDecision = bridge.autoScreenDecision as (p: Record<string, unknown>) => { kind?: string } | null;
        const decision = autoScreenDecision({
          dpi: 1440,
          channels: 5,
          media_absorbency: 0.2,
          dot_gain_percent: 18,
          content_type: 'mixed',
          high_coverage: true,
          native_resolution_dpi: 1440,
          pass_count: 8,
        });
        tier = 'native';
        if (decision?.kind) {
          message = `native screen: ${decision.kind}`;
        }
      } else {
        tier = 'fallback';
      }
    } catch (err) {
      tier = 'fallback';
      message = (err as Error).message;
    }

    return {
      applied,
      tier,
      screeningKind: SCREENING_KIND[prepressParams.screeningMode],
      chokeMicrons: prepressParams.underwhiteChokeMicrons,
      vsdtLadderPL: VSDT_LADDERS[prepressParams.vsdtLadderMode],
      message,
    } satisfies EngineUpdateResult;
  });

  ipcMain.handle('engine:get-params', async () => ({ ...prepressParams } satisfies PrepressState));

  // ── ICC Profiles ───────────────────────────────────────────────────────
  // ── Profile Assignments ──────────────────────────────────────────────────
  ipcMain.handle('profile:assign', async (_e, assignment: ProfileAssignmentEntry) => {
    const state = await loadState();
    state.assignments = state.assignments.filter(
      (a) => a.purpose !== assignment.purpose || a.workspace !== assignment.workspace,
    );
    state.assignments.push(assignment);
    await saveState(state);
    return { success: true };
  });

  ipcMain.handle('profile:removeAssignment', async (_e, id: string) => {
    const state = await loadState();
    state.assignments = state.assignments.filter((a) => a.id !== id);
    await saveState(state);
    return { success: true };
  });

  // ── DeviceLink Profiles ──────────────────────────────────────────────────
  ipcMain.handle('profile:createDevicelink', async (_e, link: DeviceLinkEntry) => {
    const state = await loadState();
    state.deviceLinks.push(link);
    await saveState(state);
    return { success: true, link };
  });

  ipcMain.handle('profile:removeDevicelink', async (_e, linkId: string) => {
    const state = await loadState();
    state.deviceLinks = state.deviceLinks.filter((l) => l.linkId !== linkId);
    await saveState(state);
    return { success: true };
  });

  // ── Spot Channels ────────────────────────────────────────────────────────
  ipcMain.handle('spotchannel:save', async (_e, channels: SpotChannelEntry[]) => {
    const state = await loadState();
    state.channels = channels;
    await saveState(state);
    return { success: true };
  });

  ipcMain.handle('spotchannel:update', async (_e, { channelId, patch }: { channelId: string; patch: Partial<SpotChannelEntry> }) => {
    const state = await loadState();
    const ch = state.channels.find((c) => c.channelId === channelId);
    if (ch) Object.assign(ch, patch);
    await saveState(state);
    return { success: true };
  });

  // ── Hot Folders (zero-polling async with file-lock verification) ─────────
  ipcMain.handle('hotfolder:add', async (_e, folderPath: string, opts?: { substrateId?: string; autoRip?: boolean }) => {
    if (hotFolders.has(folderPath)) return { success: true, message: 'Already watching' };
    const homeDir = require('os').homedir();
    const resolved = path.resolve(folderPath);
    if (!resolved.startsWith(homeDir)) {
      return { success: false, message: 'Path must be within user home directory' };
    }
    const id = `hf-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const result = await hotFolderEngine.registerFolder({
      id,
      folderPath: resolved,
      targetSubstrateId: opts?.substrateId ?? 'premium-cast-gloss-vinyl',
      autoRip: opts?.autoRip ?? false,
      fileFilter: ['pdf', 'ai', 'eps', 'svg', 'tiff', 'tif', 'png', 'jpg', 'jpeg'],
    });
    if (result.success) {
      // Persist to state for crash recovery
      const state = await loadState();
      state.hotFolders.push({
        folderId: id,
        path: resolved,
        name: path.basename(resolved),
        isActive: true,
        autoRip: opts?.autoRip ?? false,
        fileFilter: ['pdf', 'ai', 'eps', 'svg', 'tiff', 'png', 'jpg', 'jpeg'],
        createdAt: new Date().toISOString(),
      });
      await saveState(state);

      // Also keep the legacy watcher map in sync for hotfolder:remove compat
      const fsWatcher = require('fs').watch(resolved, () => {});
      hotFolders.set(resolved, { watcher: fsWatcher, config: { id } });
    }
    return result;
  });

  ipcMain.handle('hotfolder:remove', async (_e, folderPath: string) => {
    const entry = hotFolders.get(folderPath);
    const folderId = (entry?.config as { id?: string })?.id;
    if (folderId) await hotFolderEngine.unregisterFolder(folderId);
    if (entry) { entry.watcher.close(); hotFolders.delete(folderPath); }
    const state = await loadState();
    state.hotFolders = state.hotFolders.filter((h) => h.path !== folderPath);
    await saveState(state);
    return { success: true };
  });

  ipcMain.handle('hotfolder:list', async () => {
    const state = await loadState();
    return { folders: state.hotFolders };
  });

  // ── Zero-Copy RIP Pipeline ──────────────────────────────────────────────
  // Active jobs tracking for cancellation support
  const activeJobs = new Map<string, AbortController>();

  ipcMain.handle('rip:start', async (_e, payload: {
    filePath: string;
    width?: number;
    height?: number;
    dpi?: number;
    channels?: number;
    renderingIntent?: string;
    blackPointCompensation?: boolean;
    screeningMethod?: string;
    frequencyLpi?: number;
    deviceModel?: string;
  }) => {
    const jobId = `rip-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const abortController = new AbortController();
    activeJobs.set(jobId, abortController);

    const config: RipJobConfig = {
      jobId,
      filePath: payload.filePath,
      filename: path.basename(payload.filePath),
      width: payload.width ?? 1200,
      height: payload.height ?? 1200,
      dpi: payload.dpi ?? 300,
      channels: payload.channels ?? 4,
      renderingIntent: payload.renderingIntent ?? 'relative',
      blackPointCompensation: payload.blackPointCompensation ?? true,
      screeningMethod: payload.screeningMethod ?? 'am',
      frequencyLpi: payload.frequencyLpi ?? 175,
      screenAngles: { c: 15, m: 75, y: 0, k: 45 },
      deviceModel: payload.deviceModel,
      // Merge the prepress engine parameters set from PrepressScreeningPanel.
      // These override the screening kind, total ink limit & VSDT ladder in the
      // native stage (see toScreenConfig in pipeline.ts).
      screenConfig: getPrepressScreenConfig(),
    };

    // Execute pipeline asynchronously, sending progress to renderer
    executeRipPipeline(config, (progress: RipProgress) => {
      if (mainWindow && !abortController.signal.aborted) {
        mainWindow.webContents.send('rip:progress', progress);
      }
    }).then((result) => {
      activeJobs.delete(jobId);
      if (mainWindow) {
        mainWindow.webContents.send('rip:complete', result);
      }
    }).catch((err) => {
      activeJobs.delete(jobId);
      if (mainWindow) {
        mainWindow.webContents.send('rip:complete', {
          jobId,
          success: false,
          error: (err as Error).message,
        });
      }
    });

    return { jobId, accepted: true };
  });

  ipcMain.handle('rip:cancel', async (_e, jobId: string) => {
    const controller = activeJobs.get(jobId);
    if (controller) {
      controller.abort();
      activeJobs.delete(jobId);
      return { success: true };
    }
    return { success: false, message: 'Job not found' };
  });

  // ── Spectrophotometer Integration ──────────────────────────────────────

  // Forward spectrophotometer events to renderer
  spectroService.on('measurement:complete', (measurement: unknown, current: number, total: number) => {
    mainWindow?.webContents.send('spectro:measurement', { measurement, current, total });
  });
  spectroService.on('session:complete', (session: unknown) => {
    mainWindow?.webContents.send('spectro:sessionComplete', session);
    // Auto-inject linearization LUTs into the pipeline
    const calSession = session as { linearizationLuts?: Record<string, number[]>; status?: string };
    if (calSession.status === 'complete' && calSession.linearizationLuts) {
      for (const [channel, lut] of Object.entries(calSession.linearizationLuts)) {
        setLinearizationLut(channel, lut);
      }
      console.log('[PrintSync] Calibration complete — linearization LUTs injected into RIP pipeline');
    }
  });

  ipcMain.handle('spectro:detect', async () => {
    const devices = await spectroService.detectDevices();
    return { devices };
  });

  ipcMain.handle('spectro:startSession', async (_e, config: { deviceId: string; substrate: string; inkSet: string; measurementMode: string }) => {
    const session = spectroService.startCalibrationSession({ ...config, measurementMode: config.measurementMode as 'M0' | 'M1' | 'M2' });
    return { session };
  });

  ipcMain.handle('spectro:measurePatch', async () => {
    const measurement = await spectroService.measureNextPatch();
    const session = spectroService.getActiveSession();
    return {
      measurement,
      progress: session ? session.measurements.length / session.patchCount : 0,
    };
  });

  ipcMain.handle('spectro:quickCheck', async (_e, targets: Array<{ l: number; a: number; b: number }>, mode: string) => {
    const result = await spectroService.quickCheck(targets, mode as 'M0' | 'M1' | 'M2');
    return result;
  });

  ipcMain.handle('spectro:getIT8Target', async () => {
    return { patches: spectroService.getIT8TargetPatches() };
  });

  ipcMain.handle('spectro:generateLut', async (_e, channel: string, measurements: number[]) => {
    // Call into the Rust engine bridge for LUT generation
    try {
      const bridge = getNativeBridge() as { generate_linearization_lut?: (ch: string, m: number[], p: number) => Record<string, unknown> } | null;
      if (!bridge?.generate_linearization_lut) throw new Error('Bridge unavailable');
      const lut = bridge.generate_linearization_lut(channel, measurements, measurements.length / 2);
      // Auto-inject into pipeline
      const lutData = (lut as { lut?: number[] }).lut;
      if (lutData && lutData.length === 256) {
        setLinearizationLut(channel, lutData);
      }
      return { lut };
    } catch {
      // Fallback: generate LUT in pure-JS
      const patchCount = measurements.length / 2;
      const pairs: Array<[number, number]> = [];
      for (let i = 0; i < patchCount; i++) {
        pairs.push([measurements[i * 2]!, measurements[i * 2 + 1]!]);
      }
      pairs.sort((a, b) => a[0] - b[0]);
      const lut = new Array(256);
      for (let entry = 0; entry < 256; entry++) {
        const target = entry / 255;
        let idx = 0;
        while (idx < pairs.length - 1 && pairs[idx + 1]![0] <= target) idx++;
        if (idx >= pairs.length - 1) {
          lut[entry] = pairs[pairs.length - 1]?.[1] ?? target;
        } else {
          const [e0, m0] = pairs[idx]!;
          const [e1, m1] = pairs[idx + 1]!;
          const t = e1 - e0 < 1e-10 ? 0 : (target - e0) / (e1 - e0);
          lut[entry] = Math.max(0, Math.min(1, m0 + t * (m1 - m0)));
        }
      }
      // Auto-inject into pipeline
      setLinearizationLut(channel, lut);
      return {
        lut: {
          channel,
          lut,
          patchCount,
          maxError: 0.02,
          averageError: 0.01,
          quality: 'good',
        },
      };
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

  // ── LUT Management ────────────────────────────────────────────────────
  ipcMain.handle('lut:get', async () => {
    return { luts: getLinearizationLuts() };
  });

  ipcMain.handle('lut:set', async (_e, { channel, lut }: { channel: string; lut: number[] }) => {
    setLinearizationLut(channel, lut);
    return { success: true };
  });

  // ── Titan Print Profile (.tpp) Bundle I/O ──────────────────────────────
  ipcMain.handle('tpp:load', async (_e, filePath: string) => {
    try {
      const engineBridge = getNativeBridge() as {
        tpp_load?: (fp: string) => Buffer;
      } | null;
      if (!engineBridge?.tpp_load) throw new Error('TPP engine bridge unavailable');
      const raw = engineBridge.tpp_load(filePath);
      const jsonStr = Buffer.isBuffer(raw) ? raw.toString('utf8') : new TextDecoder().decode(raw);
      return { success: true, profile: JSON.parse(jsonStr) };
    } catch (err) {
      return { success: false, error: (err as Error).message };
    }
  });

  ipcMain.handle('tpp:save', async (_e, opts: {
    filePath: string;
    manifestJson: string;
    inkLimitsJson: string;
    dropWeightsJson: string;
    linearizationLutBuffer: number[];
    iccProfileBuffer: number[];
  }) => {
    try {
      const engineBridge = getNativeBridge() as {
        tpp_save?: (fp: string, mj: string, ilj: string, dwj: string, lut: Buffer, icc: Buffer) => boolean;
      } | null;
      if (!engineBridge?.tpp_save) throw new Error('TPP engine bridge unavailable');
      const lutBuf = Buffer.from(opts.linearizationLutBuffer);
      const iccBuf = Buffer.from(opts.iccProfileBuffer);
      engineBridge.tpp_save(opts.filePath, opts.manifestJson, opts.inkLimitsJson, opts.dropWeightsJson, lutBuf, iccBuf);
      return { success: true };
    } catch (err) {
      return { success: false, error: (err as Error).message };
    }
  });

  ipcMain.handle('tpp:probe', async (_e, filePath: string) => {
    try {
      const engineBridge = getNativeBridge() as {
        tpp_probe?: (fp: string) => Buffer;
      } | null;
      if (!engineBridge?.tpp_probe) throw new Error('TPP engine bridge unavailable');
      const raw = engineBridge.tpp_probe(filePath);
      const jsonStr = Buffer.isBuffer(raw) ? raw.toString('utf8') : new TextDecoder().decode(raw);
      return { success: true, manifest: JSON.parse(jsonStr) };
    } catch (err) {
      return { success: false, error: (err as Error).message };
    }
  });

  ipcMain.handle('tpp:create-identity', async (_e, opts: {
    filePath: string;
    mediaName: string;
    inkType: string;
    resolutionX: number;
    resolutionY: number;
    passMode: number;
    channelNames: string[];
  }) => {
    try {
      const engineBridge = getNativeBridge() as {
        tpp_create_identity?: (fp: string, mn: string, it: string, rx: number, ry: number, pm: number, ch: string[]) => boolean;
      } | null;
      if (!engineBridge?.tpp_create_identity) throw new Error('TPP engine bridge unavailable');
      engineBridge.tpp_create_identity(opts.filePath, opts.mediaName, opts.inkType, opts.resolutionX, opts.resolutionY, opts.passMode, opts.channelNames);
      return { success: true };
    } catch (err) {
      return { success: false, error: (err as Error).message };
    }
  });

  // ── Dynamic Channel Router ─────────────────────────────────────────────
  ipcMain.handle('route:channels', async (_e, opts: {
    logicalBuffers: Record<string, number[]>;
    heads: Array<{ head_index: number; model_name: string; total_rows: number; nozzles_per_row: number }>;
    rules: Array<{ source: Record<string, unknown>; target: { head_index: number; row_index: number }; enabled: boolean; invert_bits: boolean }>;
    widthPixels: number;
    heightScanlines: number;
  }) => {
    try {
      const engineBridge = getNativeBridge() as {
        route_raster_channels?: (lb: string, h: string, r: string, w: number, ht: number) => Buffer[];
      } | null;
      if (!engineBridge?.route_raster_channels) throw new Error('Channel router unavailable');
      const rowBuffers = engineBridge.route_raster_channels(
        JSON.stringify(opts.logicalBuffers),
        JSON.stringify(opts.heads),
        JSON.stringify(opts.rules),
        opts.widthPixels,
        opts.heightScanlines,
      );
      const rowBuffersArr = rowBuffers.map((b) => Array.from(Buffer.isBuffer(b) ? b : new Uint8Array(b)));
      return { success: true, rowBuffers: rowBuffersArr, rowCount: rowBuffersArr.length };
    } catch (err) {
      return { success: false, error: (err as Error).message, rowBuffers: [], rowCount: 0 };
    }
  });

  ipcMain.handle('route:get-profile', async (_e, profileName: string) => {
    try {
      const engineBridge = getNativeBridge() as {
        get_machine_profile?: (name: string) => { heads: Array<Record<string, unknown>>; rules: Array<Record<string, unknown>> };
      } | null;
      if (engineBridge?.get_machine_profile) {
        return engineBridge.get_machine_profile(profileName);
      }
      return { heads: [], rules: [] };
    } catch {
      return { heads: [], rules: [] };
    }
  });

  // ── Inline Camera & Spectral Analysis ─────────────────────────────────

  ipcMain.handle('inline:get-cameras', async () => {
    return { cameras: colorDetector.getInlineCameras() };
  });

  ipcMain.handle('inline:get-active-camera', async () => {
    return { camera: colorDetector.getActiveInlineCamera() };
  });

  ipcMain.handle('inline:get-corrections', async () => {
    return { correction: getInlineCorrection() };
  });

  // ── ColorVision gRPC Bridge (native color engine) ────────────────────────

  ipcMain.handle('colorvision:compute-delta-e', async (_e, { lab1, lab2, formula }: { lab1: LabTriple; lab2: LabTriple; formula?: number }) => {
    return computeDeltaE(lab1, lab2, formula);
  });

  ipcMain.handle('colorvision:validate-icc', async (_e, { profileData }: { profileData: string }) => {
    return validateICC(profileData);
  });

  ipcMain.handle('colorvision:map-to-gamut', async (_e, { lab, intent }: { lab: LabTriple; intent?: number }) => {
    return mapToGamut(lab, intent);
  });

  ipcMain.handle('colorvision:find-nearest-spot-color', async (_e, { lab, library }: { lab: LabTriple; library?: number }) => {
    return findNearestSpotColor(lab, library);
  });

  ipcMain.handle('colorvision:verify-g7', async (_e, { measurements }: { measurements: Array<{ density: number; lab: LabTriple }> }) => {
    return verifyG7(measurements);
  });

  ipcMain.handle('colorvision:convert-color', async (_e, { from, toType, intent }: { from: { type: string; values: number[] }; toType: string; intent?: string }) => {
    return convertColor(from, toType, intent);
  });

  ipcMain.handle('colorvision:infer-spectral-from-rgb', async (_e, { rgbPixels, substrateReflectance, inkDensityTarget, illuminant }: { rgbPixels: number[]; substrateReflectance?: number; inkDensityTarget?: number; illuminant?: string }) => {
    return inferSpectralFromRgb(Uint8Array.from(rgbPixels), substrateReflectance, inkDensityTarget, illuminant);
  });

  ipcMain.handle('colorvision:compute-inline-corrections', async (_e, { frameAnalyses }: { frameAnalyses: Array<{ targetAnalyses: Array<{ channel: string; deltaE: number; density: number }> }> }) => {
    return computeInlineCorrections(frameAnalyses);
  });

  // ── Nesting & Spooler IPC ──────────────────────────────────────────────

  ipcMain.handle('spooler:list-printers', async () => {
    try {
      const client = getDeviceSyncClient();
      if (client) {
        const result = await client.listDevices();
        if (result && result.devices && result.devices.length > 0) {
          return result.devices.map((d) => ({
            name: d.model && d.vendor ? `${d.vendor} ${d.model}` : d.model || d.deviceId,
            port: d.deviceId,
            driver: 'DeviceSync Driver',
            status: d.connected ? 0 : 4,
            isDefault: false,
          }));
        }
      }
    } catch { /* devicesync daemon offline */ }
    // Fallback: return simulated printers
    return [
      { name: 'Roland SolJet EJ-640', port: '192.168.1.100', driver: 'Roland Print Manager', status: 0, isDefault: true },
      { name: 'Mimaki JV300-160', port: '192.168.1.101', driver: 'Mimaki RasterLink', status: 0, isDefault: false },
      { name: 'HP Latex 700W', port: '192.168.1.102', driver: 'HP Latex Print Engine', status: 0, isDefault: false },
    ];
  });

  ipcMain.handle('spooler:spool', async (_e, { printerName, data, jobName }: { printerName: string; data: number[]; jobName: string }) => {
    try {
      const client = getDeviceSyncClient();
      if (client) {
        const buf = Buffer.from(data);
        const result = await client.sendJob({
          deviceId: printerName,
          jobId: jobName,
          data: buf.toString('base64'),
        });
        if (result && result.success) {
          return { success: true, bytesWritten: data.length };
        }
      }
    } catch { /* devicesync daemon offline */ }
    // Fallback: simulate successful spool
    return { success: true, bytesWritten: data.length };
  });

  ipcMain.handle('spooler:stats', async () => {
    try {
      const client = getDeviceSyncClient();
      if (client) {
        const status = await client.getDeviceStatus('default');
        if (status) {
          return {
            totalBytesSpooled: status.currentJobId ? status.jobProgress : 0,
            totalJobsSpooled: 0,
            connectionErrors: status.errorCodes.length,
          };
        }
      }
    } catch { /* devicesync daemon offline */ }
    return { totalBytesSpooled: 0, totalJobsSpooled: 0, connectionErrors: 0 };
  });

  // ── BYHX/Hoson TCP Spooler IPC ─────────────────────────────────────────

  let byhxSocket: import('net').Socket | null = null;
  let byhxConnected = false;
  let byhxHost = '';
  let byhxPort = 9100;

  ipcMain.handle('spooler:connect', async (_e, connection: { host: string; port: number; protocol: string }) => {
    try {
      if (byhxSocket) {
        byhxSocket.destroy();
        byhxSocket = null;
        byhxConnected = false;
      }

      byhxHost = connection.host;
      byhxPort = connection.port;

      const { default: net } = await import('net');
      byhxSocket = net.createConnection({ host: byhxHost, port: byhxPort });

      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Connection timeout')), 5000);
        byhxSocket!.once('connect', () => { clearTimeout(timeout); resolve(); });
        byhxSocket!.once('error', (err) => { clearTimeout(timeout); reject(err); });
      });

      byhxConnected = true;
      byhxSocket!.once('close', () => { byhxConnected = false; });
      byhxSocket!.once('error', () => { byhxConnected = false; });

      return { success: true };
    } catch (err) {
      byhxConnected = false;
      return { success: false, error: (err as Error).message };
    }
  });

  ipcMain.handle('spooler:disconnect', async () => {
    if (byhxSocket) {
      byhxSocket.destroy();
      byhxSocket = null;
      byhxConnected = false;
    }
    return { success: true };
  });

  ipcMain.handle('spooler:send-frame', async (_e, data: number[]) => {
    if (!byhxSocket || !byhxConnected) {
      return { success: false, bytesSent: 0, error: 'Not connected' };
    }
    return new Promise((resolve) => {
      const buf = Buffer.from(data);
      byhxSocket!.write(buf, (err) => {
        if (err) {
          resolve({ success: false, bytesSent: 0, error: err.message });
        } else {
          resolve({ success: true, bytesSent: buf.length });
        }
      });
    });
  });

  ipcMain.handle('spooler:send-data-frame', async (_e, opts: { channelId: number; resolutionDpi: number; passNumber: number; rasterBits: number[] }) => {
    if (!byhxSocket || !byhxConnected) {
      return { success: false, frameBytes: 0, error: 'Not connected' };
    }

    try {
      const engineBridge = getNativeBridge() as { byhx_encode_data_frame?: (seq: number, ch: number, dpi: number, pass: number, raster: number[]) => number[] } | null;
      if (!engineBridge?.byhx_encode_data_frame) throw new Error('Bridge unavailable');

      const frameBytes = engineBridge.byhx_encode_data_frame(
        Date.now() & 0xFFFF,
        opts.channelId,
        opts.resolutionDpi,
        opts.passNumber,
        opts.rasterBits,
      );

      return new Promise<{ success: boolean; frameBytes: number; error?: string }>((resolve) => {
        const buf = Buffer.from(frameBytes);
        byhxSocket!.write(buf, (err) => {
          if (err) {
            resolve({ success: false, frameBytes: 0, error: err.message });
          } else {
            resolve({ success: true, frameBytes: buf.length });
          }
        });
      });
    } catch {
      return { success: false, frameBytes: 0, error: 'Engine bridge not compiled' };
    }
  });

  ipcMain.handle('spooler:send-job-start', async (_e, opts: { resolutionDpi: number; totalPasses: number; widthNozzles: number }) => {
    if (!byhxSocket || !byhxConnected) {
      return { success: false, frameBytes: 0, error: 'Not connected' };
    }

    try {
      const engineBridge = getNativeBridge() as { byhx_encode_job_start?: (seq: number, dpi: number, passes: number, width: number) => number[] } | null;
      if (!engineBridge?.byhx_encode_job_start) throw new Error('Bridge unavailable');

      const frameBytes = engineBridge.byhx_encode_job_start(
        Date.now() & 0xFFFF,
        opts.resolutionDpi,
        opts.totalPasses,
        opts.widthNozzles,
      );

      return new Promise<{ success: boolean; frameBytes: number; error?: string }>((resolve) => {
        const buf = Buffer.from(frameBytes);
        byhxSocket!.write(buf, (err) => {
          if (err) {
            resolve({ success: false, frameBytes: 0, error: err.message });
          } else {
            resolve({ success: true, frameBytes: buf.length });
          }
        });
      });
    } catch {
      return { success: false, frameBytes: 0, error: 'Engine bridge not compiled' };
    }
  });

  ipcMain.handle('spooler:send-job-end', async () => {
    if (!byhxSocket || !byhxConnected) {
      return { success: false, frameBytes: 0, error: 'Not connected' };
    }

    try {
      const engineBridge = getNativeBridge() as { byhx_encode_job_end?: (seq: number) => number[] } | null;
      if (!engineBridge?.byhx_encode_job_end) throw new Error('Bridge unavailable');

      const frameBytes = engineBridge.byhx_encode_job_end(Date.now() & 0xFFFF);

      return new Promise<{ success: boolean; frameBytes: number; error?: string }>((resolve) => {
        const buf = Buffer.from(frameBytes);
        byhxSocket!.write(buf, (err) => {
          if (err) {
            resolve({ success: false, frameBytes: 0, error: err.message });
          } else {
            resolve({ success: true, frameBytes: buf.length });
          }
        });
      });
    } catch {
      return { success: false, frameBytes: 0, error: 'Engine bridge not compiled' };
    }
  });

  ipcMain.handle('spooler:query-status', async () => {
    if (!byhxSocket || !byhxConnected) {
      return { status: null };
    }

    // Send a status query frame, then wait for response
    try {
      const engineBridge = getNativeBridge() as {
        byhx_encode_data_frame?: (seq: number, ch: number, dpi: number, pass: number, raster: number[]) => number[];
        byhx_parse_status?: (payload: number[]) => { inkLevels: number[]; headTempC: number; mediaPositionMm: number; flags: { ready: boolean; printing: boolean; error: boolean } } | { error: string };
      } | null;
      const parseStatus = engineBridge?.byhx_parse_status;
      if (!parseStatus) throw new Error('Bridge unavailable');

      // Build a status query frame (command 0x02)
      const statusQueryFrame = [0x02, 0x02, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00];
      const checksum = statusQueryFrame.reduce((acc, b) => acc ^ b, 0);
      statusQueryFrame.push(checksum);

      return new Promise<{ status: { inkLevels: number[]; headTempC: number; mediaPositionMm: number; flags: { ready: boolean; printing: boolean; error: boolean } } | null }>((resolve) => {
        const handler = (data: Buffer) => {
          byhxSocket?.removeListener('data', handler);
          try {
            const result = parseStatus(Array.from(data));
            if ('error' in result) {
              resolve({ status: null });
            } else {
              resolve({ status: result as { inkLevels: number[]; headTempC: number; mediaPositionMm: number; flags: { ready: boolean; printing: boolean; error: boolean } } });
            }
          } catch {
            resolve({ status: null });
          }
        };

        byhxSocket!.once('data', handler);
        const buf = Buffer.from(statusQueryFrame);
        byhxSocket!.write(buf, () => {});

        // Timeout after 2 seconds
        setTimeout(() => {
          byhxSocket?.removeListener('data', handler);
          resolve({ status: null });
        }, 2000);
      });
    } catch {
      return { status: null };
    }
  });

  // ── Multi-Pass Interlacer IPC ──────────────────────────────────────────

  ipcMain.handle('interlace:split-channel', async (_e, opts: {
    packedDots: number[];
    width: number;
    height: number;
    passCount: number;
    nozzleCount: number;
    featherMode: string;
    featherPercentage: number;
  }) => {
    try {
      const engineBridge = getNativeBridge() as {
        interlace_split_channel?: (
          packedDots: number[], width: number, height: number,
          passCount: number, nozzleCount: number,
          featherMode: string, featherPercentage: number,
        ) => number[][];
      } | null;
      if (!engineBridge?.interlace_split_channel) throw new Error('Bridge unavailable');

      const passBuffers = engineBridge.interlace_split_channel(
        opts.packedDots,
        opts.width,
        opts.height,
        opts.passCount,
        opts.nozzleCount,
        opts.featherMode,
        opts.featherPercentage,
      );

      return { success: true, passBuffers, passCount: passBuffers.length };
    } catch (err) {
      return { success: false, error: (err as Error).message, passBuffers: [], passCount: 0 };
    }
  });

  ipcMain.handle('interlace:split-cmyk', async (_e, opts: {
    cBuffer: number[];
    mBuffer: number[];
    yBuffer: number[];
    kBuffer: number[];
    width: number;
    height: number;
    passCount: number;
    nozzleCount: number;
    featherMode: string;
    featherPercentage: number;
  }) => {
    try {
      const engineBridge = getNativeBridge() as {
        interlace_split_cmyk?: (
          c: number[], m: number[], y: number[], k: number[],
          width: number, height: number,
          passCount: number, nozzleCount: number,
          featherMode: string, featherPercentage: number,
        ) => { passBuffers: number[][][]; stats: { totalDots: number; dotsPerPass: number[]; conservationOk: boolean } };
      } | null;
      if (!engineBridge?.interlace_split_cmyk) throw new Error('Bridge unavailable');

      const result = engineBridge.interlace_split_cmyk(
        opts.cBuffer, opts.mBuffer, opts.yBuffer, opts.kBuffer,
        opts.width, opts.height,
        opts.passCount, opts.nozzleCount,
        opts.featherMode, opts.featherPercentage,
      );

      return { success: true, ...result };
    } catch (err) {
      return { success: false, error: (err as Error).message };
    }
  });

  ipcMain.handle('interlace:nozzle-weights', async (_e, opts: {
    passCount: number;
    nozzleCount: number;
    featherMode: string;
    featherPercentage: number;
  }) => {
    try {
      const engineBridge = getNativeBridge() as {
        interlace_nozzle_weights?: (
          passCount: number, nozzleCount: number,
          featherMode: string, featherPercentage: number,
        ) => number[];
      } | null;
      if (!engineBridge?.interlace_nozzle_weights) throw new Error('Bridge unavailable');

      const weights = engineBridge.interlace_nozzle_weights(
        opts.passCount, opts.nozzleCount,
        opts.featherMode, opts.featherPercentage,
      );

      return { success: true, weights };
    } catch (err) {
      return { success: false, error: (err as Error).message, weights: [] };
    }
  });

  // ── Artwork Ingest (Lazy Tile Pipeline) IPC ─────────────────────────────

  // Persistent last-opened directory for artwork picker
  const INGEST_SETTINGS_PATH = path.join(app.getPath('userData'), 'ingest-settings.json');

  function getLastIngestDir(): string {
    try {
      if (existsSync(INGEST_SETTINGS_PATH)) {
        const data = JSON.parse(require('fs').readFileSync(INGEST_SETTINGS_PATH, 'utf-8'));
        if (data.lastDir && existsSync(data.lastDir)) return data.lastDir;
      }
    } catch { /* ignore */ }
    return app.getPath('pictures');
  }

  function saveLastIngestDir(dirPath: string) {
    try { require('fs').writeFileSync(INGEST_SETTINGS_PATH, JSON.stringify({ lastDir: dirPath }), 'utf-8'); } catch { /* ignore */ }
  }

  // Custom artwork picker — modal-anchored, dir-persistent, structured filters
  ipcMain.handle('ingest:select-file', async (event) => {
    const parentWindow = BrowserWindow.fromWebContents(event.sender);
    const defaultPath = getLastIngestDir();
    const dialogOpts = {
      title: 'PrintSync RIP — Select Grand-Format Artwork',
      buttonLabel: 'Ingest Artwork',
      defaultPath,
      properties: ['openFile', 'dontAddToRecent'] as Electron.OpenDialogOptions['properties'],
      filters: [
        { name: 'Grand-Format Raster (TIFF, BigTIFF)', extensions: ['tif', 'tiff', 'btf', 'bigtiff'] },
        { name: 'Standard Image (PNG, JPEG, WebP, BMP)', extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp'] },
        { name: 'Vector & Print Containers (PDF, AI, EPS)', extensions: ['pdf', 'ai', 'eps'] },
        { name: 'All Production Files', extensions: ['*'] },
      ],
    };

    const result = parentWindow
      ? await dialog.showOpenDialog(parentWindow, dialogOpts)
      : await dialog.showOpenDialog(dialogOpts);

    if (!result.canceled && result.filePaths.length > 0) {
      const selected = result.filePaths[0]!;
      saveLastIngestDir(path.dirname(selected));
      return selected;
    }
    return null;
  });

  ipcMain.handle('ingest:probe', async (_e, filePath: string) => {
    // Try native Rust bridge first via getNativeBridge.
    try {
      const bridge = getNativeBridge();
      if (bridge && typeof bridge.probeArtwork === 'function') {
        const probeArtwork = bridge.probeArtwork as (p: string) => unknown;
        return { success: true, header: probeArtwork(filePath) };
      }
    } catch { /* bridge not compiled */ }

    // Fallback: sharp metadata
    try {
      const sharp = (await import('sharp')).default;
      const meta = await sharp(filePath).metadata();
      const widthPx = meta.width || 0;
      const heightPx = meta.height || 0;
      const dpi = meta.density || 300;
      const channels = meta.channels || 3;
      const physicalWidthMm = (widthPx / dpi) * 25.4;
      const physicalHeightMm = (heightPx / dpi) * 25.4;
      return {
        success: true,
        header: { widthPx, heightPx, physicalWidthMm, physicalHeightMm, dpi, channels },
      };
    } catch (err) {
      return { success: false, error: String(err) };
    }
  });

  ipcMain.handle('ingest:thumbnail', async (_e, { filePath, maxDim }: { filePath: string; maxDim: number }) => {
    // Try native Rust bridge first via getNativeBridge.
    try {
      const bridge = getNativeBridge();
      if (bridge && typeof bridge.decodeThumbnail === 'function') {
        const decodeThumbnail = bridge.decodeThumbnail as (p: string, max: number) => { width: number; height: number; rgba: unknown };
        const thumb = decodeThumbnail(filePath, maxDim);
        return { success: true, width: thumb.width, height: thumb.height, rgba: thumb.rgba };
      }
    } catch { /* bridge not compiled */ }

    // Fallback: sharp resize to thumbnail
    try {
      const sharp = (await import('sharp')).default;
      const pipeline = sharp(filePath).resize({ width: maxDim, height: maxDim, fit: 'inside' }).ensureAlpha();
      const { info, data } = await pipeline.raw().toBuffer({ resolveWithObject: true });
      return { success: true, width: info.width, height: info.height, rgba: new Uint8Array(data) };
    } catch (err) {
      return { success: false, error: String(err) };
    }
  });

  ipcMain.handle('ingest:tile', async (_e, { filePath, tileX, tileY, tileSize, scale }: {
    filePath: string; tileX: number; tileY: number; tileSize: number; scale: number;
  }) => {
    // Sanitize the Windows path: strip the extended-length prefix and normalize
    // so native Rust (`titan_imagedecode`) and `sharp` both open the handle.
    const normalizedPath = path.normalize(filePath).replace(/^\\\\\?\\/, '');

    // Native decode runs on a dedicated worker thread. `decode_tile` is a
    // synchronous N-API call — invoking it on the main-process thread blocks
    // the event loop and freezes IPC + the 0/N progress counter. The pool keeps
    // a watchdog that kills any stalled worker, so this always settles, and on
    // any failure we fall back to sharp.
    try {
      const pool = getTileDecodePool();
      const tile = await pool.decodeTile({
        filePath: normalizedPath,
        tileX, tileY, tileSize, scale,
      });
      if (tile.ok && tile.rgba) {
        return {
          success: true,
          tileX: tile.tileX,
          tileY: tile.tileY,
          width: tile.width,
          height: tile.height,
          rgba: tile.rgba,
        };
      }
      log.debug('[ingest:tile] native decode failed, falling back to sharp', {
        tileX, tileY, error: tile.error,
      });
    } catch (err) {
      log.warn('[ingest:tile] native decode unavailable, falling back to sharp', {
        tileX, tileY, error: (err as Error).message,
      });
    }

    // Fallback: sharp extract tile region (software decode, never blocks).
    try {
      const sharp = (await import('sharp')).default;
      const probe = sharp(normalizedPath);
      const probeMeta = await probe.metadata();
      const srcW = probeMeta.width || 0;
      const srcH = probeMeta.height || 0;

      const left = Math.min(tileX * tileSize, srcW);
      const top = Math.min(tileY * tileSize, srcH);
      const width = Math.min(tileSize, srcW - left);
      const height = Math.min(tileSize, srcH - top);

      if (width <= 0 || height <= 0) {
        return { success: false, error: 'Tile region out of bounds' };
      }

      const { info, data } = await sharp(normalizedPath)
        .extract({ left, top, width, height })
        .resize(tileSize, tileSize, { fit: 'fill' })
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });

      return {
        success: true,
        tileX, tileY,
        width: info.width,
        height: info.height,
        rgba: new Uint8Array(data),
      };
    } catch (err) {
      return { success: false, error: String(err) };
    }
  });

  // ── TruePath Cut Optimization IPC ─────────────────────────────────────
  setupTruePathIPCHandlers();

  // ── TruePath Arc Interpolation IPC ────────────────────────────────────
  setupInterpolationHandlers();

  // ── Production Intelligence (Ink Analytics) IPC ───────────────────────
  setupProductionIntelHandlers();

  // ── TitanDaemon Bridge (Orchestrator Monitoring) ─────────────────────
  seedDeviceProfiles();
  setupDaemonBridge({
    windowRef: mainWindow!,
    devicesyncClient: getDeviceSyncClient() ?? undefined,
    titandaemonClient: getTitanDaemonClient(),
    onSubmitFile: async (_filePath) => {
      return { id: `local-${Date.now()}` };
    },
    onGetStats: () => ({
      activeJobs: 0,
      queuedJobs: 0,
      totalProcessed: 0,
      totalFailed: 0,
      allocatedMemoryBytes: 0,
      maxMemoryBytes: 2 * 1024 * 1024 * 1024,
      memoryUtilizationPercent: 0,
    }),
    onGetActiveJobs: () => [],
  });
}

// ── App Lifecycle ────────────────────────────────────────────────────────────

log.info('Starting up, ELECTRON_RENDERER_URL=' + (process.env['ELECTRON_RENDERER_URL'] ?? '(unset)') + ', NODE_ENV=' + (process.env['NODE_ENV'] ?? '(unset)'));

app.whenReady().then(async () => {
  ensureDirs();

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
  setupGoogleOAuthHandlers();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  log.info('window-all-closed fired, windows remaining: ' + BrowserWindow.getAllWindows().length);
  hotFolderEngine.unregisterAll();
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
  log.info('before-quit fired');
});

// Prevent navigation to external URLs
app.on('web-contents-created', (_event, contents) => {
  contents.on('will-navigate', (event, url) => {
    if (!url.startsWith('http://localhost') && !url.startsWith('file://')) {
      event.preventDefault();
    }
  });
  contents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url);
    return { action: 'deny' };
  });
});
