// Copyright (c) 2025. Cognizyn — Titan Production Suite. MIT License.

import { createLogger, now } from '@titan/common';
import { ipcMain, dialog } from 'electron';
import path from 'path';
import fs from 'fs';
import { getCurrentDocument, setCurrentDocument, openDocuments, requireDocument, createDefaultDocument, pushUndo } from './state';
import type { DocumentUnits, ExportFormat, Layer, Guide, TitanDocument } from './types';
import { serializeDocument } from './serialization';
import { addRecentFile } from './utils';
import { serializeDocumentToSVG, serializeDocumentToHPGL } from './serialization-helpers';

const log = createLogger('plotsync');

// ═══════════════════════════════════════════════════════════════════════════
// 1. Document Management
// ═══════════════════════════════════════════════════════════════════════════

export function registerDocumentHandlers(): void {
  ipcMain.handle('doc:create', (_event, params: {
    name?: string;
    width?: number;
    height?: number;
    units?: DocumentUnits;
    dpi?: number;
  }) => {
    try {
      const doc = createDefaultDocument({
        name: params.name ?? 'Untitled',
        width: params.width ?? 210,
        height: params.height ?? 297,
        units: params.units ?? 'mm',
        dpi: params.dpi ?? 300,
      });
      setCurrentDocument(doc);
      openDocuments.set(doc.id, doc);
      log.info('Document created', { id: doc.id, name: doc.name, width: doc.width, height: doc.height });
      return { ok: true, document: serializeDocument(doc) };
    } catch (error) {
      log.error('Failed to create document', error instanceof Error ? error : undefined);
      return { ok: false, error: 'Failed to create document' };
    }
  });

  ipcMain.handle('doc:open', async (_event, params: { filePath?: string }) => {
    try {
      let filePath = params.filePath;

      if (!filePath) {
        const result = await dialog.showOpenDialog({
          title: 'Open Document',
          filters: [
            { name: 'All Supported', extensions: ['pdf', 'ai', 'svg', 'eps', 'dxf', 'titan'] },
            { name: 'Titan Documents', extensions: ['titan'] },
            { name: 'PDF Files', extensions: ['pdf'] },
            { name: 'Adobe Illustrator', extensions: ['ai'] },
            { name: 'SVG Files', extensions: ['svg'] },
            { name: 'EPS Files', extensions: ['eps'] },
            { name: 'DXF Files', extensions: ['dxf'] },
          ],
          properties: ['openFile'],
        });

        if (result.canceled || result.filePaths.length === 0) {
          return { ok: false, error: 'Cancelled by user' };
        }
        filePath = result.filePaths[0]!;
      }

      if (!fs.existsSync(filePath)) {
        return { ok: false, error: `File not found: ${filePath}` };
      }

      const stat = fs.statSync(filePath);
      const ext = path.extname(filePath).toLowerCase();

      if (ext === '.titan') {
        const content = fs.readFileSync(filePath, 'utf-8');
        const doc = JSON.parse(content) as TitanDocument;
        doc.filePath = filePath;
        doc.savedAt = now();
        setCurrentDocument(doc);
        openDocuments.set(doc.id, doc);
        log.info('Titan document loaded', { id: doc.id, filePath });
      } else {
        const doc = createDefaultDocument({
          name: path.basename(filePath, ext),
          filePath,
        });
        doc.layers[0]!.name = `Imported (${ext})`;
        setCurrentDocument(doc);
        openDocuments.set(doc.id, doc);
        log.info('External file opened (placeholder import)', { filePath, size: stat.size });
      }

      addRecentFile(filePath);
      return { ok: true, document: serializeDocument(getCurrentDocument()!) };
    } catch (error) {
      log.error('Failed to open document', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed to open document' };
    }
  });

  ipcMain.handle('doc:save', async () => {
    try {
      const doc = requireDocument();

      if (doc.filePath && doc.filePath.endsWith('.titan')) {
        const content = JSON.stringify(doc, null, 2);
        fs.writeFileSync(doc.filePath, content, 'utf-8');
        doc.savedAt = now();
        doc.modifiedAt = now();
        log.info('Document saved', { filePath: doc.filePath });
        return { ok: true, filePath: doc.filePath, savedAt: doc.savedAt };
      }

      const result = await dialog.showSaveDialog({
        title: 'Save Document',
        defaultPath: doc.name + '.titan',
        filters: [
          { name: 'Titan Documents', extensions: ['titan'] },
        ],
      });

      if (result.canceled || !result.filePath) {
        return { ok: false, error: 'Cancelled by user' };
      }

      const filePath = result.filePath;
      if (!filePath.endsWith('.titan')) {
        doc.filePath = filePath + '.titan';
      } else {
        doc.filePath = filePath;
      }

      const content = JSON.stringify(doc, null, 2);
      fs.writeFileSync(doc.filePath, content, 'utf-8');
      doc.savedAt = now();
      doc.modifiedAt = now();
      doc.name = path.basename(doc.filePath, '.titan');
      addRecentFile(doc.filePath);
      log.info('Document saved as', { filePath: doc.filePath });
      return { ok: true, filePath: doc.filePath, savedAt: doc.savedAt };
    } catch (error) {
      log.error('Failed to save document', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed to save document' };
    }
  });

  ipcMain.handle('doc:save-as', async () => {
    try {
      const doc = requireDocument();
      const result = await dialog.showSaveDialog({
        title: 'Save Document As',
        defaultPath: doc.name + '.titan',
        filters: [
          { name: 'Titan Documents', extensions: ['titan'] },
          { name: 'PDF Files', extensions: ['pdf'] },
          { name: 'SVG Files', extensions: ['svg'] },
        ],
      });

      if (result.canceled || !result.filePath) {
        return { ok: false, error: 'Cancelled by user' };
      }

      doc.filePath = result.filePath;
      doc.name = path.basename(result.filePath, path.extname(result.filePath));
      const content = JSON.stringify(doc, null, 2);
      fs.writeFileSync(doc.filePath, content, 'utf-8');
      doc.savedAt = now();
      doc.modifiedAt = now();
      addRecentFile(doc.filePath);
      log.info('Document saved as', { filePath: doc.filePath });
      return { ok: true, filePath: doc.filePath, savedAt: doc.savedAt };
    } catch (error) {
      log.error('Failed to save document as', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed to save document' };
    }
  });

  ipcMain.handle('doc:export', async (_event, params: { format: ExportFormat; filePath?: string }) => {
    try {
      const doc = requireDocument();
      const extMap: Record<ExportFormat, string> = {
        pdf: 'pdf',
        png: 'png',
        svg: 'svg',
        hpgl: 'plt',
        gpgl: 'plt',
        pdfx4: 'pdf',
      };
      const ext = extMap[params.format] ?? 'bin';
      const filters: Electron.FileFilter[] = [{ name: `${params.format.toUpperCase()} Files`, extensions: [ext] }];

      let exportPath = params.filePath;
      if (!exportPath) {
        const result = await dialog.showSaveDialog({
          title: `Export as ${params.format.toUpperCase()}`,
          defaultPath: `${doc.name}.${ext}`,
          filters,
        });
        if (result.canceled || !result.filePath) {
          return { ok: false, error: 'Cancelled by user' };
        }
        exportPath = result.filePath;
      }

      log.info('Exporting document', { format: params.format, path: exportPath });

      if (params.format === 'svg') {
        const svgContent = serializeDocumentToSVG(doc);
        fs.writeFileSync(exportPath!, svgContent, 'utf-8');
      } else if (params.format === 'pdf' || params.format === 'pdfx4') {
        fs.writeFileSync(exportPath!, JSON.stringify({ exported: true, format: params.format, ...serializeDocument(doc) }), 'utf-8');
        log.warn('PDF export stub — requires native renderer bridge');
      } else if (params.format === 'hpgl' || params.format === 'gpgl') {
        const cutData = serializeDocumentToHPGL(doc, params.format);
        fs.writeFileSync(exportPath!, cutData, 'utf-8');
      } else if (params.format === 'png') {
        log.warn('PNG export stub — requires offscreen rendering');
        fs.writeFileSync(exportPath!, JSON.stringify({ exported: true, format: 'png' }), 'utf-8');
      }

      return { ok: true, filePath: exportPath, format: params.format };
    } catch (error) {
      log.error('Failed to export document', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed to export' };
    }
  });

  ipcMain.handle('doc:get-state', () => {
    try {
      const currentDocument = getCurrentDocument();
      if (!currentDocument) {
        return { ok: true, document: null };
      }
      return { ok: true, document: serializeDocument(currentDocument) };
    } catch (error) {
      log.error('Failed to get document state', error instanceof Error ? error : undefined);
      return { ok: false, error: 'Failed to get document state' };
    }
  });

  ipcMain.handle('doc:set-dimensions', (_event, params: { width: number; height: number; units?: DocumentUnits }) => {
    try {
      const doc = requireDocument();
      pushUndo(doc, 'set-dimensions', `Change canvas to ${params.width}×${params.height}`);
      doc.width = params.width;
      doc.height = params.height;
      if (params.units) doc.units = params.units;
      doc.modifiedAt = now();
      log.info('Document dimensions changed', { width: doc.width, height: doc.height });
      return { ok: true, document: serializeDocument(doc) };
    } catch (error) {
      log.error('Failed to set dimensions', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });

  ipcMain.handle('doc:undo', () => {
    try {
      const doc = requireDocument();
      if (doc.undoStack.length === 0) {
        return { ok: false, error: 'Nothing to undo' };
      }
      const action = doc.undoStack.pop()!;
      const currentSnapshot = JSON.stringify({
        layers: doc.layers,
        guides: doc.guides,
        width: doc.width,
        height: doc.height,
      });
      action.redoData = currentSnapshot;

      const undoState = JSON.parse(action.undoData) as {
        layers: Layer[];
        guides: Guide[];
        width: number;
        height: number;
      };
      doc.layers = undoState.layers;
      doc.guides = undoState.guides;
      doc.width = undoState.width;
      doc.height = undoState.height;
      doc.redoStack.push(action);
      doc.modifiedAt = now();
      log.info('Undo applied', { type: action.type, description: action.description });
      return { ok: true, document: serializeDocument(doc) };
    } catch (error) {
      log.error('Failed to undo', error instanceof Error ? error : undefined);
      return { ok: false, error: 'Failed to undo' };
    }
  });

  ipcMain.handle('doc:redo', () => {
    try {
      const doc = requireDocument();
      if (doc.redoStack.length === 0) {
        return { ok: false, error: 'Nothing to redo' };
      }
      const action = doc.redoStack.pop()!;
      const currentSnapshot = JSON.stringify({
        layers: doc.layers,
        guides: doc.guides,
        width: doc.width,
        height: doc.height,
      });
      action.undoData = currentSnapshot;

      const redoState = JSON.parse(action.redoData) as {
        layers: Layer[];
        guides: Guide[];
        width: number;
        height: number;
      };
      doc.layers = redoState.layers;
      doc.guides = redoState.guides;
      doc.width = redoState.width;
      doc.height = redoState.height;
      doc.undoStack.push(action);
      doc.modifiedAt = now();
      log.info('Redo applied', { type: action.type, description: action.description });
      return { ok: true, document: serializeDocument(doc) };
    } catch (error) {
      log.error('Failed to redo', error instanceof Error ? error : undefined);
      return { ok: false, error: 'Failed to redo' };
    }
  });
}
