// Copyright (c) 2025. Cognizyn — Titan Production Suite. MIT License.

import { ipcMain, dialog, shell } from 'electron';
import fs from 'fs';
import path from 'path';
import { recentFiles } from './state';

// ═══════════════════════════════════════════════════════════════════════════
// File System & App Info IPC
// ═══════════════════════════════════════════════════════════════════════════

export function registerFileSystemHandlers(): void {
  ipcMain.handle('fs:readFile', async (_event, filePath: string) => {
    try {
      const content = fs.readFileSync(filePath, 'utf-8');
      return { ok: true, content };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Read failed' };
    }
  });

  ipcMain.handle('fs:writeFile', async (_event, filePath: string, data: string) => {
    try {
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
    } catch (error) {
      return { canceled: true, filePaths: [] };
    }
  });

  ipcMain.handle('dialog:save', async (_event, options: Electron.SaveDialogOptions) => {
    try {
      const result = await dialog.showSaveDialog(options);
      return result;
    } catch (error) {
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
      await shell.openExternal(url);
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });
}
