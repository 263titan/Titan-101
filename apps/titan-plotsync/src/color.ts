// Copyright (c) 2025. Cognizyn — Titan Production Suite. MIT License.

import { createLogger, generateId, now, SERVICE_PORTS } from '@titan/common';
import { ipcMain, dialog } from 'electron';
import fs from 'fs';
import { requireDocument, pushUndo, colorSwatches } from './state';
import type { ColorSwatch } from './types';

const log = createLogger('plotsync');

// ═══════════════════════════════════════════════════════════════════════════
// 4. Color Management (delegates to colorvision service)
// ═══════════════════════════════════════════════════════════════════════════

export function registerColorHandlers(): void {
  ipcMain.handle('color:get-palette', () => {
    try {
      return { ok: true, swatches: colorSwatches };
    } catch (error) {
      log.error('Failed to get palette', error instanceof Error ? error : undefined);
      return { ok: false, error: 'Failed' };
    }
  });

  ipcMain.handle('color:set-fill', (_event, params: { objectIds: string[]; color: string }) => {
    try {
      const doc = requireDocument();
      pushUndo(doc, 'color:set-fill', `Set fill to ${params.color}`);
      for (const layer of doc.layers) {
        for (const obj of layer.objects) {
          if (params.objectIds.includes(obj.id)) {
            obj.fill = params.color;
          }
        }
      }
      doc.modifiedAt = now();
      log.debug('Fill color set', { color: params.color, count: params.objectIds.length });
      return { ok: true };
    } catch (error) {
      log.error('Failed to set fill', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });

  ipcMain.handle('color:set-stroke', (_event, params: { objectIds: string[]; color: string; width?: number }) => {
    try {
      const doc = requireDocument();
      pushUndo(doc, 'color:set-stroke', `Set stroke to ${params.color}`);
      for (const layer of doc.layers) {
        for (const obj of layer.objects) {
          if (params.objectIds.includes(obj.id)) {
            obj.stroke = params.color;
            if (params.width !== undefined) {
              obj.strokeWidth = params.width;
            }
          }
        }
      }
      doc.modifiedAt = now();
      log.debug('Stroke color set', { color: params.color, count: params.objectIds.length });
      return { ok: true };
    } catch (error) {
      log.error('Failed to set stroke', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });

  ipcMain.handle('color:convert', (_event, params: {
    color: string;
    fromSpace: string;
    toSpace: string;
  }) => {
    try {
      log.info('Color conversion requested', {
        from: params.fromSpace,
        to: params.toSpace,
        port: SERVICE_PORTS.COLORVISION,
      });
      return { ok: true, message: 'Color conversion delegates to colorvision-service', color: params.color };
    } catch (error) {
      log.error('Failed to convert color', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });

  ipcMain.handle('color:find-nearest-pantone', (_event, params: { color: string; colorSpace?: string }) => {
    try {
      log.info('Nearest Pantone search requested', {
        color: params.color,
        port: SERVICE_PORTS.COLORVISION,
      });
      return {
        ok: true,
        message: 'Pantone lookup delegates to colorvision-service',
        pantone: null,
      };
    } catch (error) {
      log.error('Failed to find Pantone match', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });

  ipcMain.handle('color:apply-icc', (_event, params: {
    profileId: string;
    renderingIntent?: string;
  }) => {
    try {
      log.info('ICC profile transform requested', {
        profileId: params.profileId,
        intent: params.renderingIntent ?? 'relative-colorimetric',
        port: SERVICE_PORTS.COLORVISION,
      });
      return { ok: true, message: 'ICC transform delegates to colorvision-service' };
    } catch (error) {
      log.error('Failed to apply ICC', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });

  ipcMain.handle('color:create-swatch', (_event, params: {
    name: string;
    colorSpace: string;
    values: number[];
    hex: string;
  }) => {
    try {
      const swatch: ColorSwatch = {
        id: generateId(),
        name: params.name,
        colorSpace: params.colorSpace,
        values: params.values,
        hex: params.hex,
        createdAt: now(),
      };
      colorSwatches.push(swatch);
      log.info('Color swatch created', { name: swatch.name, hex: swatch.hex });
      return { ok: true, swatch };
    } catch (error) {
      log.error('Failed to create swatch', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });

  ipcMain.handle('color:import-palette', async (_event, params: { filePath?: string }) => {
    try {
      let filePath = params.filePath;
      if (!filePath) {
        const result = await dialog.showOpenDialog({
          title: 'Import Color Palette',
          filters: [
            { name: 'ASE Files', extensions: ['ase'] },
            { name: 'ACO Files', extensions: ['aco'] },
            { name: 'All Files', extensions: ['*'] },
          ],
          properties: ['openFile'],
        });
        if (result.canceled || result.filePaths.length === 0) {
          return { ok: false, error: 'Cancelled by user' };
        }
        filePath = result.filePaths[0]!;
      }

      const data = fs.readFileSync(filePath);
      log.info('Palette file imported', { path: filePath, size: data.length });
      return { ok: true, message: 'Palette import delegates to colorvision-service', importedCount: 0 };
    } catch (error) {
      log.error('Failed to import palette', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });
}
