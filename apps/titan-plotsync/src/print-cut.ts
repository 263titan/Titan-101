// Copyright (c) 2025. Cognizyn — Titan Production Suite. MIT License.

import { createLogger, generateId, now, SERVICE_PORTS } from '@titan/common';
import { ipcMain, dialog } from 'electron';
import fs from 'fs';
import { requireDocument, pushUndo, printSettingsStore } from './state';
import type { CutExportSettings, PrintSettings, PreflightIssue, GuideOrientation } from './types';
import { serializeDocumentToHPGL } from './serialization-helpers';

const log = createLogger('plotsync');

// ═══════════════════════════════════════════════════════════════════════════
// 5. Print / Cut Preparation
// ═══════════════════════════════════════════════════════════════════════════

export function registerPrintCutHandlers(): void {
  ipcMain.handle('preflight:run', () => {
    try {
      const doc = requireDocument();
      const issues: PreflightIssue[] = [];

      for (const layer of doc.layers) {
        for (const obj of layer.objects) {
          if (obj.type === 'image' && obj.data['colorSpace'] === 'rgb' && doc.layers.indexOf(layer) >= 0) {
            issues.push({
              id: generateId(),
              severity: 'warning',
              category: 'Color Space',
              message: `Object "${obj.id}" is RGB in a potentially CMYK workflow`,
              objectId: obj.id,
              layerId: layer.id,
              suggestion: 'Convert to CMYK for accurate print output',
            });
          }

          if (obj.type === 'image' && typeof obj.data['dpi'] === 'number' && obj.data['dpi'] < 150) {
            issues.push({
              id: generateId(),
              severity: 'warning',
              category: 'Resolution',
              message: `Image "${obj.id}" has low resolution (${obj.data['dpi']} DPI)`,
              objectId: obj.id,
              layerId: layer.id,
              suggestion: 'Use images at 300 DPI for print quality',
            });
          }

          if (obj.x < 0 || obj.y < 0 || obj.x + obj.width > doc.width || obj.y + obj.height > doc.height) {
            issues.push({
              id: generateId(),
              severity: 'info',
              category: 'Bleed',
              message: `Object "${obj.id}" extends outside the canvas area`,
              objectId: obj.id,
              layerId: layer.id,
              suggestion: 'Ensure objects are within print area or extend to bleed',
            });
          }

          if (obj.strokeWidth < 0.25 && obj.stroke && obj.stroke !== 'none') {
            issues.push({
              id: generateId(),
              severity: 'warning',
              category: 'Stroke Width',
              message: `Object "${obj.id}" has a very thin stroke (${obj.strokeWidth}mm)`,
              objectId: obj.id,
              layerId: layer.id,
              suggestion: 'Stroke widths below 0.25mm may not print or cut reliably',
            });
          }

          if (obj.type === 'text' && obj.data['fontFamily']) {
            const fontFamily = obj.data['fontFamily'] as string;
            if (!obj.data['fontEmbedded']) {
              issues.push({
                id: generateId(),
                severity: 'warning',
                category: 'Fonts',
                message: `Text object "${obj.id}" uses "${fontFamily}" which may not be embedded`,
                objectId: obj.id,
                layerId: layer.id,
                suggestion: 'Embed fonts or convert to outlines before output',
              });
            }
          }
        }
      }

      log.info('Preflight check completed', {
        totalIssues: issues.length,
        errors: issues.filter((i) => i.severity === 'error').length,
        warnings: issues.filter((i) => i.severity === 'warning').length,
      });

      return { ok: true, issues };
    } catch (error) {
      log.error('Preflight check failed', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Preflight failed' };
    }
  });

  ipcMain.handle('cut:generate-marks', (_event, params: { markSize?: number; markOffset?: number }) => {
    try {
      const doc = requireDocument();
      pushUndo(doc, 'cut:generate-marks', 'Generate registration marks');
      const markSize = params.markSize ?? 3;
      const markOffset = params.markOffset ?? 5;

      const markGuidePositions = [
        { orientation: 'vertical' as GuideOrientation, position: markOffset, color: '#ff0000' },
        { orientation: 'vertical' as GuideOrientation, position: doc.width - markOffset, color: '#ff0000' },
        { orientation: 'horizontal' as GuideOrientation, position: markOffset, color: '#ff0000' },
        { orientation: 'horizontal' as GuideOrientation, position: doc.height - markOffset, color: '#ff0000' },
      ];

      for (const pos of markGuidePositions) {
        doc.guides.push({
          id: generateId(),
          orientation: pos.orientation,
          position: pos.position,
          color: pos.color,
        });
      }

      doc.modifiedAt = now();
      log.info('Registration marks generated', { markSize, markOffset });
      return { ok: true, markCount: 4 };
    } catch (error) {
      log.error('Failed to generate marks', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });

  ipcMain.handle('cut:preview', (_event, params: { optimizationLevel?: number }) => {
    try {
      const doc = requireDocument();
      const cutLayers = doc.layers.filter((l) => l.cutLayer);
      const cutObjectCount = cutLayers.reduce((sum, l) => sum + l.objects.length, 0);

      log.info('Cut path preview', {
        cutLayers: cutLayers.length,
        objects: cutObjectCount,
        optimization: params.optimizationLevel ?? 1,
        port: SERVICE_PORTS.TRUEPATH,
      });

      return {
        ok: true,
        preview: {
          pathCount: cutObjectCount,
          estimatedLengthMm: 0,
          optimizedPathCount: cutObjectCount,
        },
      };
    } catch (error) {
      log.error('Failed to preview cut paths', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });

  ipcMain.handle('cut:export', async (_event, params: CutExportSettings) => {
    try {
      const doc = requireDocument();
      const result = await dialog.showSaveDialog({
        title: 'Export Cut File',
        defaultPath: `${doc.name}-cut.${params.format === 'hpgl2' ? 'plt' : 'plt'}`,
        filters: [
          { name: 'HPGL/2 Files', extensions: ['plt'] },
          { name: 'GPGL Files', extensions: ['plt'] },
        ],
      });

      if (result.canceled || !result.filePath) {
        return { ok: false, error: 'Cancelled by user' };
      }

      const cutData = serializeDocumentToHPGL(doc, params.format === 'hpgl2' ? 'hpgl' : 'gpgl');
      fs.writeFileSync(result.filePath, cutData, 'utf-8');

      log.info('Cut file exported', {
        format: params.format,
        path: result.filePath,
        bladeOffset: params.bladeOffsetMm,
      });

      return { ok: true, filePath: result.filePath };
    } catch (error) {
      log.error('Failed to export cut file', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });

  ipcMain.handle('print:setup', (_event, params: PrintSettings) => {
    try {
      const doc = requireDocument();
      const settings: PrintSettings = {
        pageSize: params.pageSize ?? 'A4',
        margins: params.margins ?? { top: 5, right: 5, bottom: 5, left: 5 },
        copies: params.copies ?? 1,
        colorProfileId: params.colorProfileId,
        renderingIntent: params.renderingIntent ?? 'relative-colorimetric',
        scaling: params.scaling ?? 'fit',
        tilePrinting: params.tilePrinting ?? false,
        bleedMm: params.bleedMm ?? 3,
        cropMarks: params.cropMarks ?? false,
        registrationMarks: params.registrationMarks ?? false,
      };

      printSettingsStore.set(doc.id, settings);
      log.info('Print settings configured', { pageSize: settings.pageSize, copies: settings.copies });
      return { ok: true, settings };
    } catch (error) {
      log.error('Failed to setup print', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });

  ipcMain.handle('print:rip-preview', () => {
    try {
      const doc = requireDocument();
      log.info('RIP preview requested', { port: SERVICE_PORTS.PLOTVISION });
      return {
        ok: true,
        preview: {
          estimatedInkMl: 0,
          estimatedTimeSec: 0,
          colorBreakdown: {} as Record<string, number>,
        },
      };
    } catch (error) {
      log.error('Failed to generate RIP preview', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });

  ipcMain.handle('print:send', (_event, params: { deviceId?: string; settings?: PrintSettings }) => {
    try {
      const doc = requireDocument();
      const printConfig = params.settings ?? printSettingsStore.get(doc.id);

      log.info('Print job sent', {
        documentId: doc.id,
        deviceId: params.deviceId ?? 'default',
        pageSize: printConfig?.pageSize,
        port: SERVICE_PORTS.DEVICESYNC,
      });

      return { ok: true, jobId: generateId() };
    } catch (error) {
      log.error('Failed to send print job', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });
}
