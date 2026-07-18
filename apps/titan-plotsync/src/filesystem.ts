import { ipcMain, dialog, shell, app } from 'electron';
import fs from 'fs';
import path from 'path';
import { recentFiles } from './state';

// ═══════════════════════════════════════════════════════════════════════════
// File System & App Info IPC
// ═══════════════════════════════════════════════════════════════════════════

function isPathAllowed(filePath: string): boolean {
  const resolved = path.resolve(filePath);
  const userData = app.getPath('userData');
  const tempDir = app.getPath('temp');
  const homeDir = app.getPath('home');
  const allowedPrefixes = [userData, tempDir, path.join(homeDir, 'Documents'), path.join(homeDir, 'Desktop')];
  return allowedPrefixes.some(prefix => resolved.startsWith(prefix));
}

export function registerFileSystemHandlers(): void {
  ipcMain.handle('fs:readFile', async (_event, filePath: string) => {
    try {
      if (!isPathAllowed(filePath)) {
        return { ok: false, error: 'Access denied: path not in allowed directories' };
      }
      const content = fs.readFileSync(filePath, 'utf-8');
      return { ok: true, content };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Read failed' };
    }
  });

  ipcMain.handle('fs:writeFile', async (_event, filePath: string, data: string) => {
    try {
      if (!isPathAllowed(filePath)) {
        return { ok: false, error: 'Access denied: path not in allowed directories' };
      }
      const dir = path.dirname(filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(filePath, data, 'utf-8');
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Write failed' };
    }
  });

  ipcMain.handle('dialog:open', async (_event, options: Electron.OpenDialogOptions) => {
    try {
      const result = await dialog.showOpenDialog(options);
      return result;
    } catch {
      return { canceled: true, filePaths: [] };
    }
  });

  ipcMain.handle('dialog:save', async (_event, options: Electron.SaveDialogOptions) => {
    try {
      const result = await dialog.showSaveDialog(options);
      return result;
    } catch {
      return { canceled: true, filePath: undefined };
    }
  });
}

export function registerAppInfoHandlers(): void {
  ipcMain.handle('app:version', () => ({
    version: '0.1.1',
    name: 'Titan PlotSync',
  }));

  ipcMain.handle('app:platform', () => process.platform);

  ipcMain.handle('app:recent-files', () => {
    return { ok: true, files: recentFiles };
  });

  ipcMain.handle('app:open-external', async (_event, url: string) => {
    try {
      const parsedUrl = new URL(url);
      if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
        return { ok: false, error: 'Only https and http URLs allowed' };
      }
      await shell.openExternal(url);
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });
}
