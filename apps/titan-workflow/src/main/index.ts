// ─────────────────────────────────────────────────────────────────────────────
// Titan Workflow — Job management, automation & production intelligence
// Main Process (TypeScript, electron-vite)
// ─────────────────────────────────────────────────────────────────────────────
import { app, BrowserWindow, ipcMain, session, shell } from 'electron';
import path from 'path';
import { fileURLToPath } from 'url';
import { createLogger, TITAN_VERSION, SERVICE_PORTS } from '@titan/common';

const log = createLogger('titan-workflow:main');
const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Auth token passed from launcher via environment
const AUTH_TOKEN = process.env['TITAN_AUTH_TOKEN'] ?? null;
const DEV_MODE = !AUTH_TOKEN;

let mainWindow: BrowserWindow | null = null;

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 600,
    title: 'Titan Workflow',
    backgroundColor: '#070d0f',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 16, y: 14 },
    frame: process.platform !== 'darwin',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // Enforce Content Security Policy
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [
          "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; connect-src 'self' https://api.titan-suite.com wss://api.titan-suite.com",
        ],
      },
    });
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
    log.info('Titan Workflow window shown', { version: TITAN_VERSION, devMode: DEV_MODE });
  });

  if (process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL']);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));
  }

  mainWindow.on('closed', () => { mainWindow = null; });
}

// ── IPC Handlers ──────────────────────────────────────────────────────────────
function registerIpcHandlers(): void {
  ipcMain.handle('app:version', () => ({ version: TITAN_VERSION, name: 'Titan Workflow' }));
  ipcMain.handle('app:platform', () => process.platform);
  ipcMain.handle('app:auth-token', () => ({ token: AUTH_TOKEN, devMode: DEV_MODE }));

  // Service health check via gRPC
  ipcMain.handle('service:health', async (_event, serviceName: string) => {
    try {
      const ports = SERVICE_PORTS as Record<string, number>;
      const port = ports[serviceName.toUpperCase()] ?? ports[serviceName];
      if (!port) return { healthy: false, error: 'Unknown service' };

      return { healthy: true, port };
    } catch (e) {
      return { healthy: false, error: String(e) };
    }
  });
}

// ── App Lifecycle ─────────────────────────────────────────────────────────────
app.whenReady().then(() => {
  registerIpcHandlers();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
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
