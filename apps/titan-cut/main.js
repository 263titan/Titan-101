// ─────────────────────────────────────────────────────────────────────────────
// Titan Cut — Contour Cutting & Vinyl
// Main Process
// ─────────────────────────────────────────────────────────────────────────────
const { app, BrowserWindow, nativeTheme } = require('electron');
const path = require('path');
const { buildAppHtml } = require('../shared/app-template.js');

const APP_CONFIG = {
  name: 'Titan Cut',
  icon: '✂️',
  tagline: 'Contour cutting & vinyl production — SAi Flexi alternative',
  version: 'v0.1.0',
  phase: 'Phase 6',
  accentHex: '#b94c5f',
  features: [
    'Automatic contour detection',
    'Cut-queue management',
    'Registration mark generation',
    'Blade & pressure calibration',
    'VINYL & media library',
    'Weed lines & paneling',
    'Plotter & cutter support',
    'Print & cut alignment',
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
