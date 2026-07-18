// Copyright (c) 2025. Cognizyn — Titan Production Suite. MIT License.

import { createLogger, generateId, now } from '@titan/common';
import { ipcMain } from 'electron';
import { createDefaultLayer, requireDocument, pushUndo, templates } from './state';
import type { Template, Layer } from './types';
import { serializeDocument } from './serialization';
import { loadCustomTemplates, saveCustomTemplate } from './utils';

const log = createLogger('plotsync');

// ── Built-in Templates ────────────────────────────────────────────────────

export const BUILT_IN_TEMPLATES: Template[] = [
  {
    id: 'tpl-business-card',
    name: 'Business Card',
    description: 'Standard business card — 90 × 55 mm',
    category: 'Print',
    width: 90,
    height: 55,
    units: 'mm',
    dpi: 300,
    layers: [
      createDefaultLayer('Background', true, false),
      createDefaultLayer('Content', true, false),
      createDefaultLayer('Cut Contour', false, true),
    ],
    previewColor: '#3b82f6',
  },
  {
    id: 'tpl-a4-letterhead',
    name: 'A4 Letterhead',
    description: 'A4 document — 210 × 297 mm',
    category: 'Print',
    width: 210,
    height: 297,
    units: 'mm',
    dpi: 300,
    layers: [
      createDefaultLayer('Background', true, false),
      createDefaultLayer('Header', true, false),
      createDefaultLayer('Body', true, false),
      createDefaultLayer('Footer', true, false),
    ],
    previewColor: '#10b981',
  },
  {
    id: 'tpl-vinyl-banner',
    name: 'Vinyl Banner',
    description: 'Large vinyl banner — 1000 × 2000 mm',
    category: 'Large Format',
    width: 1000,
    height: 2000,
    units: 'mm',
    dpi: 150,
    layers: [
      createDefaultLayer('Background', true, false),
      createDefaultLayer('Graphics', true, false),
      createDefaultLayer('Text', true, false),
      createDefaultLayer('Hem / Grommets', false, true),
    ],
    previewColor: '#f59e0b',
  },
  {
    id: 'tpl-vehicle-wrap',
    name: 'Vehicle Wrap Panel',
    description: 'Vehicle wrap — 1500 × 500 mm',
    category: 'Large Format',
    width: 1500,
    height: 500,
    units: 'mm',
    dpi: 150,
    layers: [
      createDefaultLayer('Vehicle Template', true, false),
      createDefaultLayer('Design', true, false),
      createDefaultLayer('Cut Lines', false, true),
    ],
    previewColor: '#ef4444',
  },
  {
    id: 'tpl-window-decal',
    name: 'Window Decal',
    description: 'A3 window decal — 297 × 420 mm',
    category: 'Print & Cut',
    width: 297,
    height: 420,
    units: 'mm',
    dpi: 300,
    layers: [
      createDefaultLayer('Print Design', true, false),
      createDefaultLayer('Die Cut', false, true),
    ],
    previewColor: '#8b5cf6',
  },
  {
    id: 'tpl-sticker-sheet',
    name: 'Sticker Sheet',
    description: 'A4 sticker sheet with die-cut circles',
    category: 'Print & Cut',
    width: 210,
    height: 297,
    units: 'mm',
    dpi: 300,
    layers: [
      createDefaultLayer('Background', true, false),
      createDefaultLayer('Sticker Designs', true, false),
      createDefaultLayer('Die-Cut Circles', false, true),
    ],
    previewColor: '#ec4899',
  },
  {
    id: 'tpl-poster',
    name: 'Poster',
    description: 'Large poster — 600 × 900 mm',
    category: 'Large Format',
    width: 600,
    height: 900,
    units: 'mm',
    dpi: 150,
    layers: [
      createDefaultLayer('Background', true, false),
      createDefaultLayer('Graphics', true, false),
      createDefaultLayer('Text', true, false),
    ],
    previewColor: '#06b6d4',
  },
  {
    id: 'tpl-roll-label',
    name: 'Roll Label',
    description: 'Roll label — 100 mm × continuous length',
    category: 'Labels',
    width: 100,
    height: 300,
    units: 'mm',
    dpi: 300,
    layers: [
      createDefaultLayer('Label Design', true, false),
      createDefaultLayer('Die-Cut', false, true),
    ],
    previewColor: '#84cc16',
  },
];

// ═══════════════════════════════════════════════════════════════════════════
// 7. Template System
// ═══════════════════════════════════════════════════════════════════════════

export function registerTemplateHandlers(): void {
  loadCustomTemplates();

  ipcMain.handle('template:list', () => {
    try {
      const all = templates.map((t) => ({
        id: t.id,
        name: t.name,
        description: t.description,
        category: t.category,
        width: t.width,
        height: t.height,
        units: t.units,
        previewColor: t.previewColor,
        isCustom: !t.id.startsWith('tpl-'),
      }));
      return { ok: true, templates: all };
    } catch (error) {
      log.error('Failed to list templates', error instanceof Error ? error : undefined);
      return { ok: false, error: 'Failed' };
    }
  });

  ipcMain.handle('template:get', (_event, params: { templateId: string }) => {
    try {
      const template = templates.find((t) => t.id === params.templateId);
      if (!template) {
        return { ok: false, error: `Template not found: ${params.templateId}` };
      }
      return { ok: true, template };
    } catch (error) {
      log.error('Failed to get template', error instanceof Error ? error : undefined);
      return { ok: false, error: 'Failed' };
    }
  });

  ipcMain.handle('template:create', (_event, params: { name: string; description?: string; category?: string }) => {
    try {
      const doc = requireDocument();
      const template: Template = {
        id: `tpl-custom-${generateId()}`,
        name: params.name,
        description: params.description ?? '',
        category: params.category ?? 'Custom',
        width: doc.width,
        height: doc.height,
        units: doc.units,
        dpi: doc.dpi,
        layers: JSON.parse(JSON.stringify(doc.layers)),
        previewColor: '#6366f1',
      };

      templates.push(template);
      saveCustomTemplate(template);
      log.info('Custom template created', { id: template.id, name: template.name });
      return { ok: true, template };
    } catch (error) {
      log.error('Failed to create template', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });

  ipcMain.handle('template:apply', (_event, params: { templateId: string }) => {
    try {
      const doc = requireDocument();
      const template = templates.find((t) => t.id === params.templateId);
      if (!template) {
        return { ok: false, error: `Template not found: ${params.templateId}` };
      }

      pushUndo(doc, 'template:apply', `Apply template "${template.name}"`);
      doc.width = template.width;
      doc.height = template.height;
      doc.units = template.units;
      doc.dpi = template.dpi;
      doc.layers = JSON.parse(JSON.stringify(template.layers)) as Layer[];
      doc.modifiedAt = now();

      log.info('Template applied', { templateId: template.id, name: template.name });
      return { ok: true, document: serializeDocument(doc) };
    } catch (error) {
      log.error('Failed to apply template', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });
}
