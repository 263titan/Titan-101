// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// Titan MobileSync â€” Electron Main Process
// Mobile device discovery, printer sync, job push to devices, QR code access.
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
import {
  app, BrowserWindow, ipcMain, shell, protocol, net,
  session, nativeTheme,
} from 'electron';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';
import { mkdirSync } from 'fs';
import { createLogger, TITAN_VERSION } from '@titan/common';

const log = createLogger('mobilesync:main');
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const DEV_MODE = process.env['TITAN_DEV_MODE'] === '1';
if (DEV_MODE) {
  const dataDir = path.join(os.tmpdir(), 'TitanMobileSync', 'dev', String(process.pid), 'user-data');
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

// â”€â”€ Types â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

interface MobileDevice {
  deviceId: string;
  name: string;
  type: 'ios' | 'android' | 'tablet';
  osVersion: string;
  appVersion: string;
  lastSeenAt: string;
  isConnected: boolean;
  capabilities: DeviceCapability[];
}

type DeviceCapability = 'print' | 'scan' | 'cut' | 'preview' | 'remote-control';

interface PrinterDevice {
  printerId: string;
  name: string;
  model: string;
  status: 'idle' | 'printing' | 'offline' | 'error';
  connectedVia: 'network' | 'usb' | 'bluetooth';
  queueDepth: number;
  inkLevels: Record<string, number>;
  lastJobAt: string | null;
}

interface SyncJob {
  jobId: string;
  deviceId: string;
  printerId: string;
  jobName: string;
  status: 'queued' | 'transferring' | 'printing' | 'completed' | 'failed';
  progress: number;
  createdAt: string;
  completedAt: string | null;
  error: string | null;
}

interface MobileSyncState {
  devices: MobileDevice[];
  printers: PrinterDevice[];
  jobs: SyncJob[];
  lastDiscoveryAt: string | null;
  autoDiscoveryEnabled: boolean;
}

// â”€â”€ Persistence â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

const STATE_PATH = path.join(app.getPath('userData'), 'mobilesync-state.json');

async function loadState(): Promise<MobileSyncState> {
  try {
    const fs = await import('fs/promises');
    const data = await fs.readFile(STATE_PATH, 'utf-8');
    return JSON.parse(data) as MobileSyncState;
  } catch {
    return {
      devices: [],
      printers: [],
      jobs: [],
      lastDiscoveryAt: null,
      autoDiscoveryEnabled: true,
    };
  }
}

async function saveState(state: MobileSyncState): Promise<void> {
  const fs = await import('fs/promises');
  await fs.writeFile(STATE_PATH, JSON.stringify(state, null, 2));
}

// â”€â”€ Simulated device discovery â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function simulateDiscovery(): MobileDevice[] {
  const now = new Date().toISOString();
  return [
    {
      deviceId: 'dev-001',
      name: 'iPad Pro 12.9"',
      type: 'tablet',
      osVersion: 'iPadOS 17.4',
      appVersion: '0.1.0',
      lastSeenAt: now,
      isConnected: true,
      capabilities: ['print', 'preview', 'remote-control'],
    },
    {
      deviceId: 'dev-002',
      name: 'iPhone 15 Pro',
      type: 'ios',
      osVersion: 'iOS 17.4',
      appVersion: '0.1.0',
      lastSeenAt: now,
      isConnected: true,
      capabilities: ['print', 'scan', 'preview'],
    },
    {
      deviceId: 'dev-003',
      name: 'Samsung Galaxy S24',
      type: 'android',
      osVersion: 'Android 14',
      appVersion: '0.1.0',
      lastSeenAt: now,
      isConnected: false,
      capabilities: ['print', 'cut', 'preview', 'remote-control'],
    },
  ];
}

function simulatePrinters(): PrinterDevice[] {
  return [
    {
      printerId: 'prt-001',
      name: 'HP Latex 700W',
      model: 'HP Latex 700W',
      status: 'idle',
      connectedVia: 'network',
      queueDepth: 0,
      inkLevels: { cyan: 72, magenta: 65, yellow: 80, black: 58, lightCyan: 90, lightMagenta: 85 },
      lastJobAt: null,
    },
    {
      printerId: 'prt-002',
      name: 'Roland TrueVIS VG3',
      model: 'Roland VG3-640',
      status: 'idle',
      connectedVia: 'network',
      queueDepth: 2,
      inkLevels: { cyan: 45, magenta: 52, yellow: 38, black: 71, orange: 60, green: 55 },
      lastJobAt: new Date(Date.now() - 3600000).toISOString(),
    },
    {
      printerId: 'prt-003',
      name: 'Graphtec CE7000',
      model: 'CE7000',
      status: 'idle',
      connectedVia: 'usb',
      queueDepth: 0,
      inkLevels: {},
      lastJobAt: null,
    },
  ];
}

// â”€â”€ Window creation â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

let mainWindow: BrowserWindow | null = null;

async function createWindow(): Promise<BrowserWindow> {
  const win = new BrowserWindow({
    width: 1080,
    height: 720,
    minWidth: 860,
    minHeight: 560,
    title: 'Titan MobileSync',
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
          "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' http://localhost:*",
        ],
      },
    });
  });

  win.once('ready-to-show', () => {
    win.show();
    log.info('MobileSync window shown');
  });

  if (process.env['ELECTRON_RENDERER_URL']) {
    await win.loadURL(process.env['ELECTRON_RENDERER_URL']);
  } else {
    await win.loadFile(path.join(__dirname, '../renderer/index.html'));
  }

  return win;
}

// â”€â”€ IPC handlers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function registerIpcHandlers(): void {
  // â”€â”€ Device discovery â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  ipcMain.handle('device:discover', async () => {
    const state = await loadState();
    state.devices = simulateDiscovery();
    state.lastDiscoveryAt = new Date().toISOString();
    await saveState(state);
    log.info('Device discovery completed', { count: state.devices.length });
    return { devices: state.devices, discoveredAt: state.lastDiscoveryAt };
  });

  ipcMain.handle('device:list', async () => {
    const state = await loadState();
    return { devices: state.devices };
  });

  ipcMain.handle('device:connect', async (_event, deviceId: string) => {
    const state = await loadState();
    const device = state.devices.find((d) => d.deviceId === deviceId);
    if (!device) return { error: 'Device not found' };
    device.isConnected = true;
    device.lastSeenAt = new Date().toISOString();
    await saveState(state);
    return { success: true, device };
  });

  ipcMain.handle('device:disconnect', async (_event, deviceId: string) => {
    const state = await loadState();
    const device = state.devices.find((d) => d.deviceId === deviceId);
    if (!device) return { error: 'Device not found' };
    device.isConnected = false;
    await saveState(state);
    return { success: true };
  });

  ipcMain.handle('device:remove', async (_event, deviceId: string) => {
    const state = await loadState();
    state.devices = state.devices.filter((d) => d.deviceId !== deviceId);
    await saveState(state);
    return { success: true };
  });

  // â”€â”€ Printer sync â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  ipcMain.handle('printer:list', async () => {
    const printers = simulatePrinters();
    return { printers };
  });

  ipcMain.handle('printer:status', async (_event, printerId: string) => {
    const printers = simulatePrinters();
    const printer = printers.find((p) => p.printerId === printerId);
    if (!printer) return { error: 'Printer not found' };
    return { printer };
  });

  ipcMain.handle('printer:send-job', async (_event, { printerId, deviceId, jobName }: { printerId: string; deviceId: string; jobName: string }) => {
    const state = await loadState();
    const job: SyncJob = {
      jobId: `job-${Date.now()}`,
      deviceId,
      printerId,
      jobName,
      status: 'queued',
      progress: 0,
      createdAt: new Date().toISOString(),
      completedAt: null,
      error: null,
    };
    state.jobs.push(job);
    await saveState(state);
    log.info('Job queued', { jobId: job.jobId, printerId, deviceId });
    return { job };
  });

  ipcMain.handle('printer:cancel-job', async (_event, jobId: string) => {
    const state = await loadState();
    const job = state.jobs.find((j) => j.jobId === jobId);
    if (!job) return { error: 'Job not found' };
    job.status = 'failed';
    job.error = 'Cancelled by user';
    job.completedAt = new Date().toISOString();
    await saveState(state);
    return { success: true };
  });

  ipcMain.handle('printer:job-history', async () => {
    const state = await loadState();
    return { jobs: state.jobs };
  });

  ipcMain.handle('printer:clear-history', async () => {
    const state = await loadState();
    state.jobs = [];
    await saveState(state);
    return { success: true };
  });

  // â”€â”€ QR code access â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  ipcMain.handle('qr:generate', async () => {
    const crypto = require('crypto');
    const token = crypto.randomBytes(32).toString('hex');
    const port = mainWindow?.webContents.getURL().includes('localhost')
      ? '5173'
      : '0';
    return {
      qrUrl: `https://api.titan-suite.com/mobile/connect?port=${port}&token=${token}`,
      expiresIn: 300,
    };
  });

  // â”€â”€ Settings â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  ipcMain.handle('settings:get', async () => {
    const state = await loadState();
    return { autoDiscoveryEnabled: state.autoDiscoveryEnabled };
  });

  ipcMain.handle('settings:set', async (_event, settings: { autoDiscoveryEnabled?: boolean }) => {
    const state = await loadState();
    if (settings.autoDiscoveryEnabled !== undefined) state.autoDiscoveryEnabled = settings.autoDiscoveryEnabled;
    await saveState(state);
    return { success: true };
  });

  // â”€â”€ System â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  ipcMain.handle('system:get-info', () => ({
    version: TITAN_VERSION,
    platform: process.platform,
    arch: process.arch,
  }));

  ipcMain.handle('system:open-external', async (_event, url: string) => {
    if (url.startsWith('https://') || url.startsWith('http://localhost')) {
      await shell.openExternal(url);
      return { success: true };
    }
    return { success: false };
  });

  // â”€â”€ Window â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  ipcMain.handle('window:minimize', () => mainWindow?.minimize());
  ipcMain.handle('window:maximize', () => {
    if (mainWindow?.isMaximized()) mainWindow.unmaximize();
    else mainWindow?.maximize();
  });
  ipcMain.handle('window:close', () => mainWindow?.close());
}

// â”€â”€ Protocol â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

if (process.defaultApp && process.argv.length >= 2) {
  app.setAsDefaultProtocolClient('titan', process.execPath, [path.resolve(process.argv[1]!)]);
} else {
  app.setAsDefaultProtocolClient('titan');
}

// â”€â”€ App lifecycle â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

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
  log.error('MobileSync failed to start', e instanceof Error ? e : new Error(String(e)));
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

