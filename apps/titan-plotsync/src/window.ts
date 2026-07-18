import { createLogger } from '@titan/common';
import { BrowserWindow, app, Menu, nativeTheme, session, shell } from 'electron';
import path from 'path';
import { setMainWindow, openDocuments, getCurrentDocument } from './state';
import { registerDocumentHandlers } from './document';
import { registerObjectHandlers } from './objects';
import { registerPathHandlers } from './paths';
import { registerColorHandlers } from './color';
import { registerPrintCutHandlers } from './print-cut';
import { registerViewHandlers } from './view';
import { registerTemplateHandlers } from './templates';
import { registerCollaborationHandlers } from './collaboration';
import { registerDeviceHandlers } from './devices';
import { registerFileSystemHandlers, registerAppInfoHandlers } from './filesystem';

const log = createLogger('plotsync');

// ── IPC Handler Registration ──────────────────────────────────────────────

function registerIPC(): void {
  registerDocumentHandlers();
  registerObjectHandlers();
  registerPathHandlers();
  registerColorHandlers();
  registerPrintCutHandlers();
  registerViewHandlers();
  registerTemplateHandlers();
  registerCollaborationHandlers();
  registerDeviceHandlers();
  registerFileSystemHandlers();
  registerAppInfoHandlers();

  log.info('All IPC handlers registered');
}

// ═══════════════════════════════════════════════════════════════════════════
// Window Creation & Application Lifecycle
// ═══════════════════════════════════════════════════════════════════════════

function createWindow(): void {
  const mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 600,
    title: 'Titan PlotSync',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1a1a2e' : '#f5f5f5',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  setMainWindow(mainWindow);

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

  // Prevent navigation to external URLs
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('http://localhost') && !url.startsWith('file://')) {
      event.preventDefault();
    }
  });

  mainWindow.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(`<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>Titan PlotSync</title>
<style>
* { margin:0; padding:0; box-sizing:border-box; }
body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #1a1a2e; color: #e0e0e0; height: 100vh; overflow: hidden; }
#root { height: 100vh; }
</style></head><body><div id="root"></div>
<script>const el=document.getElementById('root');el.innerHTML='<div style="display:flex;height:100vh;"><div style="width:220px;background:#16213e;padding:12px;border-right:1px solid #333;"><h2 style="color:#0f3460;margin-bottom:16px;font-size:14px;">PLOTSYNC</h2><div style="margin-bottom:8px;padding:6px 8px;background:#1a1a2e;border-radius:4px;cursor:pointer;font-size:13px;">Select</div><div style="margin-bottom:8px;padding:6px 8px;background:#1a1a2e;border-radius:4px;cursor:pointer;font-size:13px;">Pen Tool</div><div style="margin-bottom:8px;padding:6px 8px;background:#1a1a2e;border-radius:4px;cursor:pointer;font-size:13px;">Rectangle</div><div style="margin-bottom:8px;padding:6px 8px;background:#1a1a2e;border-radius:4px;cursor:pointer;font-size:13px;">Ellipse</div><div style="margin-bottom:8px;padding:6px 8px;background:#1a1a2e;border-radius:4px;cursor:pointer;font-size:13px;">Line</div><hr style="border-color:#333;margin:12px 0;"><h3 style="font-size:12px;color:#888;margin-bottom:8px;">LAYERS</h3><div style="padding:6px 8px;background:#0f3460;border-radius:4px;font-size:12px;">Layer 1</div></div><div style="flex:1;display:flex;flex-direction:column;"><div style="height:36px;background:#16213e;border-bottom:1px solid #333;display:flex;align-items:center;padding:0 12px;font-size:12px;"><span>Canvas</span><span style="margin-left:auto;color:#888;">100% | 0,0</span></div><div style="flex:1;background:#0d0d1a;display:flex;align-items:center;justify-content:center;"><canvas id="canvas" width="800" height="600" style="border:1px solid #333;background:white;"></canvas></div><div style="height:24px;background:#16213e;border-top:1px solid #333;display:flex;align-items:center;padding:0 12px;font-size:11px;color:#888;">PlotSync v0.1.1 | No document loaded</div></div></div>';setTimeout(()=>{const c=document.getElementById('canvas');if(c){const ctx=c.getContext('2d');ctx.fillStyle='#f0f0f0';ctx.fillRect(0,0,800,600);}},100);</script>
</body></html>`));

  mainWindow.on('closed', () => {
    setMainWindow(null);
  });

  buildApplicationMenu(mainWindow);
}

function buildApplicationMenu(mainWindow: BrowserWindow): void {
  const template: Electron.MenuItemConstructorOptions[] = [
    {
      label: 'File',
      submenu: [
        {
          label: 'New Document',
          accelerator: 'CmdOrCtrl+N',
          click: () => mainWindow.webContents.send('menu:new-doc'),
        },
        {
          label: 'Open…',
          accelerator: 'CmdOrCtrl+O',
          click: () => mainWindow.webContents.send('menu:open-doc'),
        },
        {
          label: 'Save',
          accelerator: 'CmdOrCtrl+S',
          click: () => mainWindow.webContents.send('menu:save'),
        },
        {
          label: 'Save As…',
          accelerator: 'CmdOrCtrl+Shift+S',
          click: () => mainWindow.webContents.send('menu:save-as'),
        },
        { type: 'separator' },
        {
          label: 'Export…',
          submenu: [
            { label: 'Export as PDF', click: () => mainWindow.webContents.send('menu:export', 'pdf') },
            { label: 'Export as SVG', click: () => mainWindow.webContents.send('menu:export', 'svg') },
            { label: 'Export as PNG', click: () => mainWindow.webContents.send('menu:export', 'png') },
            { label: 'Export Cut File (HPGL)', click: () => mainWindow.webContents.send('menu:export', 'hpgl') },
          ],
        },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        {
          label: 'Undo',
          accelerator: 'CmdOrCtrl+Z',
          click: () => mainWindow.webContents.send('menu:undo'),
        },
        {
          label: 'Redo',
          accelerator: 'CmdOrCtrl+Shift+Z',
          click: () => mainWindow.webContents.send('menu:redo'),
        },
        { type: 'separator' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'zoomIn', accelerator: 'CmdOrCtrl+=' },
        { role: 'zoomOut', accelerator: 'CmdOrCtrl+-' },
        {
          label: 'Fit to Window',
          accelerator: 'CmdOrCtrl+0',
          click: () => mainWindow.webContents.send('menu:zoom-fit'),
        },
        { type: 'separator' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' },
        { role: 'close' },
      ],
    },
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

// ═══════════════════════════════════════════════════════════════════════════
// Application Bootstrap
// ═══════════════════════════════════════════════════════════════════════════

app.whenReady().then(() => {
  registerIPC();
  createWindow();

  log.info('PlotSync started', {
    platform: process.platform,
    arch: process.arch,
    electronVersion: process.versions.electron,
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  log.info('PlotSync shutting down', {
    openDocuments: openDocuments.size,
    hasUnsaved: getCurrentDocument() ? !getCurrentDocument()!.savedAt : false,
  });
});
