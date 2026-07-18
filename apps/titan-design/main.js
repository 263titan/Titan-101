// ─────────────────────────────────────────────────────────────────────────────
// Titan Design — Vector & Raster Design Studio
// Main Process
// ─────────────────────────────────────────────────────────────────────────────
const { app, BrowserWindow, ipcMain, nativeTheme } = require('electron');
const path = require('path');
const { buildAppHtml } = require('../shared/app-template.js');

const APP_CONFIG = {
  name: 'Titan Design',
  icon: '🎨',
  tagline: 'Professional vector & raster design studio — CorelDRAW alternative',
  version: 'v0.1.0',
  phase: 'Phase 5',
  accentHex: '#1f8a6d',
  features: [
    'Vector drawing & path editing',
    'Raster image manipulation',
    'Print-ready color management',
    'Layer composition & blending',
    'Typography & text effects',
    'SVG, PDF, EPS export',
    'Template library',
    'GPU-accelerated canvas',
  ],
};

let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    title: APP_CONFIG.name,
    backgroundColor: '#070d0f',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 16, y: 14 },
    frame: process.platform !== 'darwin',
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  const html = buildAppHtml(APP_CONFIG);
  mainWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
