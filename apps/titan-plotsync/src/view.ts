// Copyright (c) 2025. Cognizyn — Titan Production Suite. MIT License.

import { ipcMain } from 'electron';
import { requireDocument, getMainWindow } from './state';
import { getAllObjectsByIds } from './utils';

// ═══════════════════════════════════════════════════════════════════════════
// 6. View Controls
// ═══════════════════════════════════════════════════════════════════════════

export function registerViewHandlers(): void {
  const ZOOM_STEP = 1.25;
  const ZOOM_MIN = 0.05;
  const ZOOM_MAX = 64;

  ipcMain.handle('view:zoom-in', () => {
    try {
      const doc = requireDocument();
      doc.zoom = Math.min(ZOOM_MAX, doc.zoom * ZOOM_STEP);
      return { ok: true, zoom: doc.zoom };
    } catch (error) {
      return { ok: false, error: 'No document' };
    }
  });

  ipcMain.handle('view:zoom-out', () => {
    try {
      const doc = requireDocument();
      doc.zoom = Math.max(ZOOM_MIN, doc.zoom / ZOOM_STEP);
      return { ok: true, zoom: doc.zoom };
    } catch (error) {
      return { ok: false, error: 'No document' };
    }
  });

  ipcMain.handle('view:zoom-fit', () => {
    try {
      const doc = requireDocument();
      const mainWindow = getMainWindow();
      if (!mainWindow) return { ok: false, error: 'No window' };
      const { width: winW, height: winH } = mainWindow.getContentBounds();
      const padding = 80;
      const scaleX = (winW - padding) / doc.width;
      const scaleY = (winH - padding) / doc.height;
      doc.zoom = Math.min(scaleX, scaleY, ZOOM_MAX);
      doc.panX = 0;
      doc.panY = 0;
      return { ok: true, zoom: doc.zoom, panX: doc.panX, panY: doc.panY };
    } catch (error) {
      return { ok: false, error: 'No document' };
    }
  });

  ipcMain.handle('view:zoom-to-selection', (_event, params: { objectIds: string[] }) => {
    try {
      const doc = requireDocument();
      const objects = getAllObjectsByIds(doc, params.objectIds);
      if (objects.length === 0) return { ok: false, error: 'No objects selected' };

      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const obj of objects) {
        minX = Math.min(minX, obj.x);
        minY = Math.min(minY, obj.y);
        maxX = Math.max(maxX, obj.x + obj.width);
        maxY = Math.max(maxY, obj.y + obj.height);
      }

      const mainWindow = getMainWindow();
      if (!mainWindow) return { ok: false, error: 'No window' };
      const { width: winW, height: winH } = mainWindow.getContentBounds();
      const selW = maxX - minX;
      const selH = maxY - minY;
      const padding = 100;
      const scaleX = (winW - padding) / Math.max(selW, 1);
      const scaleY = (winH - padding) / Math.max(selH, 1);
      doc.zoom = Math.min(scaleX, scaleY, ZOOM_MAX);
      doc.panX = -(minX + selW / 2) * doc.zoom + winW / 2;
      doc.panY = -(minY + selH / 2) * doc.zoom + winH / 2;
      return { ok: true, zoom: doc.zoom, panX: doc.panX, panY: doc.panY };
    } catch (error) {
      return { ok: false, error: 'No document' };
    }
  });

  ipcMain.handle('view:pan', (_event, params: { deltaX: number; deltaY: number }) => {
    try {
      const doc = requireDocument();
      doc.panX += params.deltaX;
      doc.panY += params.deltaY;
      return { ok: true, panX: doc.panX, panY: doc.panY };
    } catch (error) {
      return { ok: false, error: 'No document' };
    }
  });

  ipcMain.handle('view:toggle-grid', () => {
    try {
      const doc = requireDocument();
      const visible = !doc.guides.some((g) => g.id.startsWith('grid-'));
      if (!visible) {
        doc.guides = doc.guides.filter((g) => !g.id.startsWith('grid-'));
      }
      return { ok: true, gridVisible: visible };
    } catch (error) {
      return { ok: false, error: 'No document' };
    }
  });

  ipcMain.handle('view:toggle-guides', () => {
    try {
      const doc = requireDocument();
      const guidesVisible = !doc.guides.every((g) => !g.id.startsWith('grid-'));
      return { ok: true, guidesVisible };
    } catch (error) {
      return { ok: false, error: 'No document' };
    }
  });

  ipcMain.handle('view:toggle-rulers', () => {
    try {
      const doc = requireDocument();
      doc.rulers.horizontal = !doc.rulers.horizontal;
      doc.rulers.vertical = !doc.rulers.vertical;
      return { ok: true, rulers: doc.rulers };
    } catch (error) {
      return { ok: false, error: 'No document' };
    }
  });

  ipcMain.handle('view:set-grid-size', (_event, params: { sizeMm: number }) => {
    try {
      const doc = requireDocument();
      doc.guides = doc.guides.filter((g) => !g.id.startsWith('grid-'));

      const size = Math.max(0.5, params.sizeMm);
      const gridColor = 'rgba(100,100,255,0.15)';

      for (let x = 0; x <= doc.width; x += size) {
        doc.guides.push({
          id: `grid-v-${x.toFixed(2)}`,
          orientation: 'vertical',
          position: x,
          color: gridColor,
        });
      }
      for (let y = 0; y <= doc.height; y += size) {
        doc.guides.push({
          id: `grid-h-${y.toFixed(2)}`,
          orientation: 'horizontal',
          position: y,
          color: gridColor,
        });
      }

      return { ok: true, gridSizeMm: size, guideCount: doc.guides.filter((g) => g.id.startsWith('grid-')).length };
    } catch (error) {
      return { ok: false, error: 'No document' };
    }
  });

  ipcMain.handle('view:toggle-snap', (_event, params: { snapTo: 'grid' | 'objects' | 'guides' }) => {
    try {
      return { ok: true, snapTo: params.snapTo, enabled: true };
    } catch (error) {
      return { ok: false, error: 'No document' };
    }
  });

  ipcMain.handle('view:toggle-overprint-preview', () => {
    try {
      return { ok: true, overprintPreview: true };
    } catch (error) {
      return { ok: false, error: 'Failed' };
    }
  });

  ipcMain.handle('view:toggle-wireframe', () => {
    try {
      return { ok: true, wireframe: true };
    } catch (error) {
      return { ok: false, error: 'Failed' };
    }
  });
}
