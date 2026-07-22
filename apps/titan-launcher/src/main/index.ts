// ─────────────────────────────────────────────────────────────────────────────
// Titan Launcher — Electron Main Process
// Handles: window lifecycle, titan:// protocol, keychain, daemon IPC, auto-update.
// ─────────────────────────────────────────────────────────────────────────────
import {
  app, BrowserWindow, ipcMain, shell, protocol, net,
  session, nativeTheme, Notification,
} from 'electron';
import path from 'path';
import { fileURLToPath } from 'url';
import { spawn, type ChildProcess } from 'child_process';
import { createLogger, TITAN_VERSION } from '@titan/common';
import { AuthClient } from '@titan/networking';
import type { AuthConfig } from '@titan/networking';

const log = createLogger('launcher:main');
const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Dev mode: bypass auth only when explicitly enabled via TITAN_DEV_MODE=1
const DEV_MODE = process.env['TITAN_DEV_MODE'] === '1';
const DEV_SERVER = !!process.env['ELECTRON_RENDERER_URL'];
// Suppress unsafe-eval security warning in dev Vite mode
if (DEV_SERVER && !process.env['ELECTRON_DISABLE_SECURITY_WARNINGS']) {
  process.env['ELECTRON_DISABLE_SECURITY_WARNINGS'] = 'true';
}

// ── Child app process tracking ────────────────────────────────────────────────
const APPS_ROOT = path.resolve(__dirname, '..', '..', '..');
const childProcesses = new Map<string, ChildProcess>();

const APP_PATHS: Record<string, string> = {
  'titan-plotsync':           path.join(APPS_ROOT, 'titan-plotsync',           'out', 'main', 'index.js'),
  'titan-printsync':          path.join(APPS_ROOT, 'titan-printsync',          'out', 'main', 'index.js'),
  'titan-fontsync':           path.join(APPS_ROOT, 'titan-fontsync',           'out', 'main', 'index.js'),
  'titan-mobilesync':         path.join(APPS_ROOT, 'titan-mobilesync',         'out', 'main', 'index.js'),
  'titan-production-manager': path.join(APPS_ROOT, 'titan-production-manager', 'out', 'main', 'index.js'),
  'titan-webportal':          path.join(APPS_ROOT, 'titan-webportal',          'out', 'main', 'index.js'),
};

const WINDOW_CONFIG = {
  width:  1100,
  height: 720,
  minWidth:  860,
  minHeight: 560,
} as const;

const AUTH_CONFIG: AuthConfig = {
  authUrl:     process.env['TITAN_AUTH_URL']     ?? 'https://auth.titan-suite.com/authorize',
  tokenUrl:    process.env['TITAN_TOKEN_URL']    ?? 'https://auth.titan-suite.com/oauth/token',
  clientId:    process.env['TITAN_CLIENT_ID']    ?? 'titan-launcher',
  redirectUri: 'titan://auth/callback',
  scopes:      ['openid', 'profile', 'email', 'offline_access', 'titan:read', 'titan:write'],
};

let mainWindow: BrowserWindow | null = null;
const authClient = new AuthClient(AUTH_CONFIG);

// ── App single-instance lock ──────────────────────────────────────────────────
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  log.warn('Another instance is already running — quitting');
  app.quit();
}

app.on('second-instance', (_event, argv) => {
  // Handle titan:// deep links on Windows (passed via argv on second-instance)
  const deepLink = argv.find(arg => arg.startsWith('titan://'));
  if (deepLink) void handleDeepLink(deepLink);

  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

// ── Protocol registration ─────────────────────────────────────────────────────
if (process.defaultApp) {
  if (process.argv.length >= 2) {
    app.setAsDefaultProtocolClient('titan', process.execPath, [path.resolve(process.argv[1]!)]);
  }
} else {
  app.setAsDefaultProtocolClient('titan');
}

// ── Window creation ───────────────────────────────────────────────────────────
async function createWindow(): Promise<BrowserWindow> {
  const win = new BrowserWindow({
    ...WINDOW_CONFIG,
    title:            'Titan Launcher',
    backgroundColor:  nativeTheme.shouldUseDarkColors ? '#0D0D1A' : '#FFFFFF',
    titleBarStyle:    process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 16, y: 14 },
    frame:            process.platform !== 'darwin',
    show:             false,  // Show once ready-to-show fires
    webPreferences: {
      preload:          path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration:  false,
      sandbox:          true,
      webSecurity:      true,
      allowRunningInsecureContent: false,
    },
  });

  // Enforce CSP (relaxed in dev for Vite HMR + inline scripts)
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const csp = (DEV_MODE || DEV_SERVER)
      ? "default-src 'self' http://localhost:*; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https:; connect-src 'self' http://localhost:* https://auth.titan-suite.com https://api.titan-suite.com wss://api.titan-suite.com"
      : "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https:; connect-src 'self' https://auth.titan-suite.com https://api.titan-suite.com wss://api.titan-suite.com";
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [csp],
      },
    });
  });

  win.once('ready-to-show', () => {
    win.show();
    log.info('Launcher window shown', { version: TITAN_VERSION });
  });

  // Capture renderer console errors for debugging
  win.webContents.on('console-message', (event: Electron.Event<Electron.WebContentsConsoleMessageEventParams>) => {
    const lvl = ['verbose', 'info', 'warning', 'error'][event.level] ?? 'unknown';
    log.info(`[renderer:${lvl}] ${event.message} (${event.sourceId}:${event.line})`);
  });
  win.webContents.on('did-fail-load', (_event, errorCode, errorDescription) => {
    log.error(`Renderer failed to load: ${errorDescription} (code: ${errorCode})`);
  });

  // Open external links in system browser
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url);
    return { action: 'deny' };
  });

  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('http://localhost') && !url.startsWith('file://')) {
      event.preventDefault();
      void shell.openExternal(url);
    }
  });

  // Load renderer
  if (process.env['ELECTRON_RENDERER_URL']) {
    await win.loadURL(process.env['ELECTRON_RENDERER_URL']);
  } else {
    await win.loadFile(path.join(__dirname, '../renderer/index.html'));
  }

  return win;
}

// ── Deep link handler ─────────────────────────────────────────────────────────
async function handleDeepLink(url: string): Promise<void> {
  log.info('Deep link received', { url: url.replace(/code=[^&]+/, 'code=REDACTED') });

  if (url.startsWith('titan://auth/callback')) {
    try {
      const tokens = await authClient.handleCallback(url);
      mainWindow?.webContents.send('auth:callback-success', {
        expiresAt: tokens.expiresAt,
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      log.error('Auth callback failed', e instanceof Error ? e : new Error(msg));
      mainWindow?.webContents.send('auth:callback-error', { error: msg });
    }
  }
}

// ── macOS deep links ──────────────────────────────────────────────────────────
app.on('open-url', (event, url) => {
  event.preventDefault();
  void handleDeepLink(url);
});

// ── IPC handlers ──────────────────────────────────────────────────────────────
function registerIpcHandlers(): void {
  // ── Auth ──────────────────────────────────────────────────────────────────
  ipcMain.handle('auth:get-login-url', () => {
    if (DEV_MODE) return 'dev://localhost/dev-login';
    return authClient.buildAuthUrl();
  });

  ipcMain.handle('auth:open-login', async () => {
    if (DEV_MODE) return { opened: true };
    const url = authClient.buildAuthUrl();
    await shell.openExternal(url);
    return { opened: true };
  });

  ipcMain.handle('auth:get-token', async () => {
    if (DEV_MODE) {
      return {
        token: 'dev.' + Buffer.from(JSON.stringify({
          sub: 'dev-user-001',
          email: 'dev@titan.local',
          name: 'Developer',
          exp: Math.floor(Date.now() / 1000) + 86400,
        })).toString('base64') + '.dev-signature',
      };
    }
    try {
      if (!authClient.isAuthenticated) return { token: null };
      const token = await authClient.getAccessToken();
      return { token };
    } catch {
      return { token: null };
    }
  });

  ipcMain.handle('auth:logout', () => {
    if (!DEV_MODE) authClient.logout();
    return { success: true };
  });

  ipcMain.handle('auth:is-authenticated', () => ({
    isAuthenticated: DEV_MODE ? true : authClient.isAuthenticated,
  }));

  // ── System ────────────────────────────────────────────────────────────────
  ipcMain.handle('system:get-info', () => ({
    version:  TITAN_VERSION,
    platform: process.platform,
    arch:     process.arch,
    nodeVersion: process.versions.node,
    electronVersion: process.versions.electron,
  }));

  ipcMain.handle('system:open-external', async (_event, url: string) => {
    if (url.startsWith('https://') || url.startsWith('http://localhost')) {
      await shell.openExternal(url);
      return { success: true };
    }
    return { success: false, error: 'Only https:// and localhost URLs allowed' };
  });

  ipcMain.handle('system:notify', (_event, { title, body }: { title: string; body: string }) => {
    if (Notification.isSupported()) {
      new Notification({ title, body }).show();
    }
    return { sent: Notification.isSupported() };
  });

  // ── Theme ─────────────────────────────────────────────────────────────────
  ipcMain.handle('theme:get', () => ({
    shouldUseDark: nativeTheme.shouldUseDarkColors,
    themeSource: nativeTheme.themeSource,
  }));

  ipcMain.handle('theme:set', (_event, source: 'system' | 'light' | 'dark') => {
    nativeTheme.themeSource = source;
    return { themeSource: nativeTheme.themeSource };
  });

  // ── Window ────────────────────────────────────────────────────────────────
  ipcMain.handle('window:minimize',    () => mainWindow?.minimize());
  ipcMain.handle('window:maximize',    () => {
    if (mainWindow?.isMaximized()) mainWindow.unmaximize();
    else mainWindow?.maximize();
  });
  ipcMain.handle('window:close',       () => mainWindow?.close());
  ipcMain.handle('window:is-maximized',() => ({ isMaximized: mainWindow?.isMaximized() ?? false }));

  // ── App Launch ────────────────────────────────────────────────────────────
  ipcMain.handle('app:launch', (_event, appId: string) => {
    const appPath = APP_PATHS[appId];
    if (!appPath) {
      log.warn('Unknown app ID', { appId });
      return { success: false, error: `Unknown app: ${appId}` };
    }

    // If already running, focus it
    const existing = childProcesses.get(appId);
    if (existing && !existing.killed) {
      log.info('App already running, focusing', { appId });
      return { success: true, alreadyRunning: true };
    }

    // Get auth token to pass to child app
    let authToken: string | null = null;
    if (!DEV_MODE && authClient.isAuthenticated) {
      try { authToken = authClient.getAccessToken() as unknown as string; } catch { /* ignore */ }
    }

    // Spawn as detached child process — uses the same Electron binary
    const childEnv = { ...process.env };
    // Clear dev server URLs so child apps load their own built files
    delete childEnv['ELECTRON_RENDERER_URL'];

    const child = spawn(process.execPath, [appPath], {
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...childEnv,
        NODE_ENV: 'production',
        ...(authToken ? { TITAN_AUTH_TOKEN: authToken } : {}),
      },
    });

    // Log child process errors to help debug crashes
    child.stderr?.on('data', (data: Buffer) => {
      const msg = data.toString().trim();
      if (msg) log.error(`[${appId}] stderr: ${msg}`);
    });
    child.stdout?.on('data', (data: Buffer) => {
      const msg = data.toString().trim();
      if (msg) log.info(`[${appId}] stdout: ${msg}`);
    });

    child.unref();

    child.on('error', (err) => {
      log.error('Failed to launch app', err, { appId });
      childProcesses.delete(appId);
      mainWindow?.webContents.send('app:launch-error', { appId, error: err.message });
    });

    child.on('exit', (code) => {
      log.info('App exited', { appId, code });
      childProcesses.delete(appId);
      mainWindow?.webContents.send('app:exited', { appId, code });
    });

    childProcesses.set(appId, child);
    log.info('App launched', { appId, pid: child.pid });
    return { success: true, pid: child.pid };
  });

  ipcMain.handle('app:close', (_event, appId: string) => {
    const child = childProcesses.get(appId);
    if (child && !child.killed) {
      child.kill();
      childProcesses.delete(appId);
      log.info('App closed', { appId });
      return { success: true };
    }
    return { success: false, error: 'App not running' };
  });

  ipcMain.handle('app:status', (_event, appId: string) => {
    const child = childProcesses.get(appId);
    return { running: !!child && !child.killed, pid: child?.pid };
  });
}

// ── App lifecycle ─────────────────────────────────────────────────────────────
app.whenReady().then(async () => {
  // Register titan:// protocol to serve local files (not http)
  // Electron 43+: protocol.handle replaces deprecated registerFileProtocol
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

  if (DEV_MODE) log.info('Running in DEV MODE — auth bypassed');
  else log.info('Running in PRODUCTION MODE — auth required');

  app.on('activate', async () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = await createWindow();
    }
  });
}).catch((e: unknown) => {
  log.error('App failed to start', e instanceof Error ? e : new Error(String(e)));
  app.quit();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// Prevent navigation to external URLs entirely
app.on('web-contents-created', (_event, contents) => {
  contents.on('will-navigate', (navigationEvent, url) => {
    const parsedUrl = new URL(url);
    if (parsedUrl.protocol !== 'file:' && !url.startsWith('http://localhost')) {
      navigationEvent.preventDefault();
    }
  });
});
