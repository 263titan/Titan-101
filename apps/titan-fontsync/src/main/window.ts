// ─────────────────────────────────────────────────────────────────────────────
// Titan FontSync — Main Window (IPC bridge)
// ─────────────────────────────────────────────────────────────────────────────
import { BrowserWindow } from 'electron';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let fontSyncWindow: BrowserWindow | null = null;

export function createFontSyncWindow(): BrowserWindow {
  if (fontSyncWindow && !fontSyncWindow.isDestroyed()) {
    fontSyncWindow.focus();
    return fontSyncWindow;
  }

  fontSyncWindow = new BrowserWindow({
    width: 1000,
    height: 700,
    minWidth: 800,
    minHeight: 560,
    title: 'Titan FontSync',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  fontSyncWindow.once('ready-to-show', () => fontSyncWindow?.show());
  fontSyncWindow.on('closed', () => { fontSyncWindow = null; });

  return fontSyncWindow;
}
