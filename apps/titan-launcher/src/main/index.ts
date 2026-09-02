// ─────────────────────────────────────────────────────────────────────────────
// Titan Launcher — Electron Main Process
// Handles: window lifecycle, titan:// protocol, keychain, daemon IPC, auto-update.
// ─────────────────────────────────────────────────────────────────────────────
import {
  app, BrowserWindow, dialog, ipcMain, shell, protocol, net,
  session, nativeTheme, Notification,
} from 'electron';
import path from 'path';
import os from 'os';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { spawn, type ChildProcess } from 'child_process';
import { createHmac, randomBytes, createCipheriv } from 'crypto';
import { createLogger, TITAN_VERSION } from '@titan/common';
import { AuthClient } from '@titan/networking';
import type { AuthConfig } from '@titan/networking';
import {
  TITAN_SUMMARIES,
  resolveProfileByName,
  profileByName,
  vsdtLevelIndex,
  type TitanProfileSummary,
} from '../shared/titanResolution.js';

const log = createLogger('launcher:main');
const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Guard against unhandled EPIPE exceptions: when the terminal/pipe that owns
// stdout/stderr is closed (e.g. `pnpm dev`, wrapped process runners), an async
// log write emits EPIPE on the stream which, with no 'error' listener, would
// crash the launcher. Ignoring EPIPE keeps logging working for any still-open
// pipe and prevents the process from terminating mid-session.
for (const stream of [process.stdout, process.stderr]) {
  stream?.on('error', (err) => {
    if ((err as NodeJS.ErrnoException)?.code === 'EPIPE') return;
  });
}

// Last-resort EPIPE guard. Electron's default main-process behaviour opens an
// error dialog ("A JavaScript error occurred in the main process") for any
// uncaught exception. A broken stdout/stderr pipe is triggered every time an
// app is launched in dev, so swallow EPIPE here and NEVER block the native
// dialog for genuine non-EPIPE errors (re-throwing lets Electron show it).
process.on('uncaughtException', (err) => {
  const code = (err as NodeJS.ErrnoException)?.code;
  if (code === 'EPIPE' || code === 'ERR_STREAM_WRITE_AFTER_END') {
    return;
  }
  // Preserve Electron's default behaviour for any genuine error: show the
  // native dialog and terminate. Installing an 'uncaughtException' handler
  // disables Electron's built-in dialog, so we reproduce it here.
  log.error('Uncaught main-process exception', err);
  try {
    dialog.showErrorBox('A JavaScript error occurred in the main process', err.stack || err.message);
  } finally {
    process.exit(1);
  }
});

// Dev mode: bypass auth only when explicitly enabled via TITAN_DEV_MODE=1
const DEV_MODE = process.env['TITAN_DEV_MODE'] === '1';
const DEV_SERVER = !!process.env['ELECTRON_RENDERER_URL'];

// Enhanced security: Validate dev mode environment
function isDevEnvironmentSafe(): boolean {
  // Only allow dev mode in development environments
  if (process.env['NODE_ENV'] === 'production') {
    log.error('DEV_MODE blocked: NODE_ENV=production');
    return false;
  }
  
  // Check if running from known development paths
  const allowedPaths = [
    'TitanMonorepo',
    'titan-dev',
    'development',
    'dev',
  ];
  
  const cwd = process.cwd();
  const isAllowedPath = allowedPaths.some(path => cwd.includes(path));
  
  if (!isAllowedPath) {
    log.warn('DEV_MODE warning: Not running from known development path', { cwd });
  }
  
  return true;
}

// Validate dev mode on startup
if (DEV_MODE && !isDevEnvironmentSafe()) {
  log.error('DEV_MODE disabled due to unsafe environment');
  process.exit(1);
}

// Keep the development launcher isolated from any installed Titan Launcher
// instance. Electron's single-instance lock is scoped to the userData path;
// using the production profile here made `pnpm dev` quit before creating a
// window whenever the installed launcher had already been opened. The same
// profile also gets a dedicated cache and GPU-safe switches for machines
// where Chromium's default cache directory is unavailable.
if (DEV_MODE) {
  const dataDir = path.join(os.tmpdir(), 'TitanLauncherDev', 'user-data');
  const cacheDir = path.join(dataDir, 'cache');
  const sessionDir = path.join(dataDir, 'session');
  try {
    fs.mkdirSync(cacheDir, { recursive: true });
    fs.mkdirSync(sessionDir, { recursive: true });
  } catch (error) {
    log.warn('Unable to prepare isolated DEV_MODE profile', { error });
  }
  app.setPath('userData', dataDir);
  app.setPath('sessionData', sessionDir);
  app.setPath('cache', cacheDir);
  app.commandLine.appendSwitch('disable-gpu');
  app.commandLine.appendSwitch('disable-gpu-compositing');
  app.commandLine.appendSwitch('in-process-gpu');
  app.commandLine.appendSwitch('disk-cache-dir', cacheDir);
  // The workstation has no usable Windows credential provider in its
  // isolated dev profile. Chromium otherwise prints an alarming os_crypt
  // failure even though the launcher can start normally.
  app.commandLine.appendSwitch('password-store', 'basic');
  app.disableHardwareAcceleration();
}

// Network restrictions for dev mode: Block external API calls
function isUrlAllowedInDevMode(url: string): boolean {
  if (!DEV_MODE) return true; // No restrictions in production
  
  try {
    const parsed = new URL(url);
    // Allow localhost and local network
    const allowedHosts = [
      'localhost',
      '127.0.0.1',
      '::1',
      '0.0.0.0',
    ];
    
    // Allow local network ranges (10.x.x.x, 192.168.x.x, 172.16-31.x.x)
    const isLocalNetwork = 
      parsed.hostname.startsWith('10.') ||
      parsed.hostname.startsWith('192.168.') ||
      (parsed.hostname.startsWith('172.') && (() => {
        const secondOctet = parseInt(parsed.hostname.split('.')[1] || '0');
        return secondOctet >= 16 && secondOctet <= 31;
      })());
    
    const isAllowed = allowedHosts.includes(parsed.hostname) || isLocalNetwork;
    
    if (!isAllowed) {
      log.warn('DEV_MODE network block: External URL not allowed', { url, hostname: parsed.hostname });
    }
    
    return isAllowed;
  } catch {
    log.warn('DEV_MODE network block: Invalid URL', { url });
    return false;
  }
}

// Enhanced security: Proper token signing and encryption for dev tokens
const DEV_TOKEN_SECRET = process.env['TITAN_DEV_TOKEN_SECRET'] || 'dev-secret-change-in-production';
const DEV_TOKEN_ENCRYPTION_KEY = process.env['TITAN_DEV_ENCRYPTION_KEY'] || 'dev-encryption-key-32-bytes-long';
const DEV_MODE_START_TIME = Date.now();
const DEV_MODE_MAX_DURATION_MS = 8 * 60 * 60 * 1000; // 8 hours

function signDevToken(payload: string): string {
  const hmac = createHmac('sha256', DEV_TOKEN_SECRET);
  hmac.update(payload);
  return hmac.digest('hex');
}

function encryptDevToken(payload: string): string {
  const iv = randomBytes(16);
  const cipher = createCipheriv('aes-256-cbc', Buffer.from(DEV_TOKEN_ENCRYPTION_KEY.slice(0, 32)), iv);
  let encrypted = cipher.update(payload, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  return iv.toString('hex') + ':' + encrypted;
}

function isDevModeExpired(): boolean {
  const elapsed = Date.now() - DEV_MODE_START_TIME;
  if (elapsed > DEV_MODE_MAX_DURATION_MS) {
    log.error('DEV_MODE expired after maximum duration');
    return true;
  }
  return false;
}

function generateDevToken(): string {
  if (isDevModeExpired()) {
    throw new Error('DEV_MODE session expired - restart to continue');
  }
  
  const payload = JSON.stringify({
    sub: 'dev-user-001',
    email: 'dev@titan.local',
    name: 'Developer',
    exp: Math.floor(Date.now() / 1000) + 86400, // 24 hours
    iat: Math.floor(Date.now() / 1000),
    dev: true,
    sessionStart: DEV_MODE_START_TIME,
  });
  
  const encrypted = encryptDevToken(payload);
  const signature = signDevToken(encrypted);
  
  log.info('DEV_MODE: Generated secure dev token', { 
    tokenLength: encrypted.length,
    sessionElapsed: Math.floor((Date.now() - DEV_MODE_START_TIME) / 1000 / 60) + 'min'
  });
  
  return `dev.${encrypted}.${signature}`;
}

// Audit logging for dev mode operations
function auditDevModeOperation(operation: string, details?: Record<string, unknown>): void {
  if (!DEV_MODE) return;
  
  log.info('DEV_MODE audit', { 
    operation,
    timestamp: new Date().toISOString(),
    sessionElapsed: Math.floor((Date.now() - DEV_MODE_START_TIME) / 1000 / 60) + 'min',
    ...details
  });
}

// Rate limiting for dev mode operations
const rateLimitStore = new Map<string, { count: number; resetTime: number }>();
const DEV_MODE_RATE_LIMIT = {
  maxRequests: 100,
  windowMs: 60 * 1000, // 1 minute
};

function checkRateLimit(operation: string): boolean {
  if (!DEV_MODE) return true;
  
  const now = Date.now();
  const key = operation;
  const record = rateLimitStore.get(key);
  
  if (!record || now > record.resetTime) {
    rateLimitStore.set(key, { count: 1, resetTime: now + DEV_MODE_RATE_LIMIT.windowMs });
    return true;
  }
  
  if (record.count >= DEV_MODE_RATE_LIMIT.maxRequests) {
    log.warn('DEV_MODE rate limit exceeded', { operation, count: record.count });
    return false;
  }
  
  record.count++;
  return true;
}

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
  'titan-web':                path.join(APPS_ROOT, 'titan-web',                'out', 'main', 'index.js'),
  'titan-workflow':           path.join(APPS_ROOT, 'titan-workflow',           'out', 'main', 'index.js'),
  'titan-admin':              path.join(APPS_ROOT, 'titan-admin',              'out', 'main', 'index.js'),
  'titan-production-manager': path.join(APPS_ROOT, 'titan-production-manager', 'out', 'main', 'index.js'),
  'titan-webportal':          path.join(APPS_ROOT, 'titan-webportal',          'out', 'main', 'index.js'),
  'titan-cloudsync':          path.join(APPS_ROOT, 'titan-cloudsync',          'out', 'main', 'index.js'),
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
    // Keep the desktop shell visible while the renderer finishes loading.
    // In development, waiting exclusively for ready-to-show can leave the
    // Electron process alive with no visible window when Chromium is warming
    // up or the Vite renderer is reconnecting.
    show:             true,
    webPreferences: {
      preload:          path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration:  false,
      // Chromium's Windows sandbox cannot start in this development
      // environment (it fails the renderer navigation with ERR_FAILED).
      // DEV_MODE is explicitly opt-in and uses the electron-vite --no-sandbox
      // flag from scripts/launcher-dev.mjs; packaged/production builds remain
      // sandboxed.
      sandbox:          !DEV_MODE,
      webSecurity:      true,
      allowRunningInsecureContent: false,
    },
  });

  // Enforce CSP (relaxed in dev for Vite HMR + inline scripts, but more restrictive than before)
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    let csp: string;
    
    if (DEV_MODE || DEV_SERVER) {
      // Harden dev mode CSP - only allow necessary Vite HMR features
      csp = "default-src 'self' http://localhost:*; " +
            "script-src 'self' 'unsafe-inline' 'unsafe-eval' http://localhost:*; " +
            "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com http://localhost:*; " +
            "font-src 'self' https://fonts.gstatic.com http://localhost:*; " +
            "img-src 'self' data: https: http://localhost:*; " +
            "connect-src 'self' http://localhost:* ws://localhost:* wss://localhost:*; " +
            "object-src 'none'; " +
            "base-uri 'self'; " +
            "form-action 'self';";
    } else {
      // Production CSP - strict
      csp = "default-src 'self'; " +
            "script-src 'self'; " +
            "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
            "font-src 'self' https://fonts.gstatic.com; " +
            "img-src 'self' data: https:; " +
            "connect-src 'self' https://auth.titan-suite.com https://api.titan-suite.com wss://api.titan-suite.com; " +
            "object-src 'none'; " +
            "base-uri 'self'; " +
            "form-action 'self';";
    }
    
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [csp],
      },
    });
  });

  win.once('ready-to-show', () => {
    win.show();
    win.focus();
    win.moveTop();
    // A dev launch from a terminal can otherwise leave the window behind the
    // terminal or the in-app browser. This only raises the window at startup;
    // it does not keep Titan permanently on top.
    if (DEV_MODE) app.focus({ steal: true });
    log.info('Launcher window shown', {
      version: TITAN_VERSION,
      visible: win.isVisible(),
      bounds: win.getBounds(),
      windowCount: BrowserWindow.getAllWindows().length,
    });
  });

  // A renderer can report ready before the Windows compositor has attached
  // the native HWND. Re-assert visibility once after startup so a detached
  // dev launch cannot leave Electron running without a desktop window.
  setTimeout(() => {
    if (win.isDestroyed()) return;
    if (!win.isVisible()) win.show();
    win.focus();
    if (DEV_MODE) app.focus({ steal: true });
    log.info('Launcher visibility check', {
      visible: win.isVisible(),
      bounds: win.getBounds(),
      windowCount: BrowserWindow.getAllWindows().length,
    });
  }, 1200);

  // Capture renderer console errors for debugging
  win.webContents.on('console-message', (_event, level, message, line, sourceId) => {
    const lvl = ['verbose', 'info', 'warning', 'error'][level] ?? 'unknown';
    log.info(`[renderer:${lvl}] ${message} (${sourceId}:${line})`);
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
    if (DEV_MODE) {
      if (!checkRateLimit('auth:get-login-url')) {
        return { error: 'Rate limit exceeded' };
      }
      auditDevModeOperation('auth:get-login-url');
      return 'dev://localhost/dev-login';
    }
    return authClient.buildAuthUrl();
  });

  ipcMain.handle('auth:open-login', async () => {
    if (DEV_MODE) {
      if (!checkRateLimit('auth:open-login')) {
        return { opened: false, error: 'Rate limit exceeded' };
      }
      auditDevModeOperation('auth:open-login');
      return { opened: true };
    }
    const url = authClient.buildAuthUrl();
    await shell.openExternal(url);
    return { opened: true };
  });

  ipcMain.handle('auth:get-token', async () => {
    if (DEV_MODE) {
      if (!checkRateLimit('auth:get-token')) {
        auditDevModeOperation('auth:get-token', { success: false, error: 'Rate limit exceeded' });
        return { token: null, error: 'Rate limit exceeded' };
      }
      try {
        const token = generateDevToken();
        auditDevModeOperation('auth:get-token', { success: true });
        return { token };
      } catch (error) {
        auditDevModeOperation('auth:get-token', { success: false, error: String(error) });
        return { token: null, error: String(error) };
      }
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
    auditDevModeOperation('auth:logout');
    return { success: true };
  });

  ipcMain.handle('auth:is-authenticated', () => {
    if (DEV_MODE) {
      auditDevModeOperation('auth:is-authenticated');
    }
    return { isAuthenticated: DEV_MODE ? true : authClient.isAuthenticated };
  });

  // ── System ────────────────────────────────────────────────────────────────
  ipcMain.handle('system:get-info', () => ({
    version:  TITAN_VERSION,
    platform: process.platform,
    arch:     process.arch,
    nodeVersion: process.versions.node,
    electronVersion: process.versions.electron,
    devMode: DEV_MODE,
  }));

  ipcMain.handle('system:open-external', async (_event, url: string) => {
    if (url.startsWith('https://') || url.startsWith('http://localhost')) {
      // Apply network restrictions in dev mode
      if (!isUrlAllowedInDevMode(url)) {
        return { success: false, error: 'External URLs not allowed in dev mode' };
      }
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

    if (!fs.existsSync(appPath)) {
      log.warn('App binary/entry not found', { appId, appPath });
      return {
        success: false,
        error: `App '${appId}' is not built yet. Run build first.`,
      };
    }

    // If already running, focus it
    const existing = childProcesses.get(appId);
    if (existing && !existing.killed) {
      log.info('App already running, focusing', { appId });
      return { success: true, alreadyRunning: true };
    }

    // Get auth token to pass to child app
    let authToken: string | null = null;
    if (DEV_MODE) {
      authToken = generateDevToken();
    } else if (authClient.isAuthenticated) {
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
        NODE_ENV: DEV_MODE ? 'development' : 'production',
        TITAN_DEV_MODE: DEV_MODE ? '1' : '0',
        // PlotSync opts into its isolated cache/GPU profile in dev mode so it
        // can be launched from this launcher without inheriting a broken
        // installed-app profile.
        ...(appId === 'titan-plotsync' && DEV_MODE ? { TITAN_PLOTSYNC_SAFE_MODE: '1', NO_SANDBOX: '1' } : {}),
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
      // A previous instance can finish after a replacement has launched.
      // Never let that stale event remove the replacement from the status map.
      if (childProcesses.get(appId) === child) {
        childProcesses.delete(appId);
        mainWindow?.webContents.send('app:launch-error', { appId, error: err.message });
      }
    });

    child.on('exit', (code) => {
      log.info('App exited', { appId, code });
      if (childProcesses.get(appId) === child) {
        childProcesses.delete(appId);
        mainWindow?.webContents.send('app:exited', { appId, code });
      }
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

  // ── Engine: Titan Resolution Matrix + RenderPlan metadata ─────────────────
  // Surfaces the plotvision-engine resolution matrix / RenderPlan to the
  // renderer (Screening panel). The JSON shape matches the native N-API bridge
  // bindings (get_titan_profiles / resolve_titan_profile), so the UI renders
  // identically whether it consumes the packaged snapshot or the bridge.
  const toEngineProfile = (s: TitanProfileSummary) => ({
    name: s.profile.name,
    dpi: [s.profile.dpiX, s.profile.dpiY],
    gridStepUm: [Number(s.config.carriageGridStepUm.toFixed(2)), Number(s.config.mediaGridStepUm.toFixed(2))],
    dropVolumePL: [s.profile.minDropPL, s.profile.maxDropPL],
    vsdtLevels: s.profile.vsdtLevels,
    passCount: s.profile.defaultPassCount,
    poissonScreening: s.profile.poissonScreening,
    chokePx: s.profile.defaultChokePx,
    chokeUm: Number(s.config.chokeUm.toFixed(2)),
    vsdtLadderPL: s.config.vsdtPL,
    dominatesUltraHd: s.config.dominatesUltraHd,
  });

  ipcMain.handle('engine:get-profiles', () => ({
    profiles: TITAN_SUMMARIES.map(toEngineProfile),
  }));

  ipcMain.handle('engine:resolve-profile', (_event, name: string) => {
    const s = resolveProfileByName(name);
    if (!s) return { error: `unknown profile '${name}'` };
    return {
      profile: toEngineProfile(s),
      config: {
        mediaGridStepUm: Number(s.config.mediaGridStepUm.toFixed(2)),
        carriageGridStepUm: Number(s.config.carriageGridStepUm.toFixed(2)),
        chokeUm: Number(s.config.chokeUm.toFixed(2)),
        registrationToleranceMm: s.config.registrationToleranceMm,
        mediaAdvanceStepUm: Number(s.config.mediaAdvanceStepUm.toFixed(2)),
        vsdtPL: s.config.vsdtPL,
        dominatesUltraHd: s.config.dominatesUltraHd,
      },
      renderPlan: {
        screenKind: s.renderPlan.screenKind,
        passCount: s.renderPlan.passCount,
        uvCureDelayMs: s.renderPlan.uvCureDelayMs,
        clipMode: s.renderPlan.clipMode,
        spotWhite: s.renderPlan.synthesizeSpotWhite,
        varnish: s.renderPlan.synthesizeVarnish,
        edgeChokePx: s.renderPlan.inkEdgeChokePx,
      },
      metadataJson: s.metadataJson,
      rationale: s.renderPlan.rationale,
    };
  });

  ipcMain.handle('engine:vsdt-ladder', (_event, payload: { name: string; rho: number }) => {
    const p = profileByName(payload.name);
    if (!p) return { error: `unknown profile '${payload.name}'` };
    const ladder = Array.from(
      { length: Math.max(1, p.vsdtLevels) },
      (_, i) => { const n = Math.max(1, p.vsdtLevels); if (n === 1) return 0.5 * (p.minDropPL + p.maxDropPL); const t = Math.log(p.maxDropPL / p.minDropPL) / (n - 1); return Math.round(p.minDropPL * Math.exp(t * i) * 1000) / 1000; },
    );
    const idx = vsdtLevelIndex(p, payload.rho);
    return { profile: p.name, ladderPL: ladder, density: payload.rho, levelIndex: idx, dropPL: ladder[idx] ?? 0 };
  });
}

// ── App lifecycle ─────────────────────────────────────────────────────────────
if (gotLock) {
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
}


// Prevent navigation to external URLs entirely
app.on('web-contents-created', (_event, contents) => {
  contents.on('will-navigate', (navigationEvent, url) => {
    const parsedUrl = new URL(url);
    if (parsedUrl.protocol !== 'file:' && !url.startsWith('http://localhost')) {
      navigationEvent.preventDefault();
    }
  });
});
