// Copyright (c) 2025. Cognizyn — Titan Production Suite. MIT License.

import { createLogger } from '@titan/common';
import fs from 'fs';
import path from 'path';
import { templates, recentFiles, customTemplatesPath } from './state';
import type { TitanDocument, CanvasObject, Layer, Template } from './types';

const log = createLogger('plotsync');

// ═══════════════════════════════════════════════════════════════════════════
// Utility Helpers
// ═══════════════════════════════════════════════════════════════════════════

export function findObjectById(doc: TitanDocument, objectId: string): { obj: CanvasObject; layer: Layer } | null {
  for (const layer of doc.layers) {
    const obj = layer.objects.find((o) => o.id === objectId);
    if (obj) return { obj, layer };
  }
  return null;
}

export function getAllObjectsByIds(doc: TitanDocument, ids: string[]): CanvasObject[] {
  const result: CanvasObject[] = [];
  for (const layer of doc.layers) {
    for (const obj of layer.objects) {
      if (ids.includes(obj.id)) {
        result.push(obj);
      }
    }
  }
  return result;
}

export function addRecentFile(filePath: string): void {
  const idx = recentFiles.indexOf(filePath);
  if (idx !== -1) {
    recentFiles.splice(idx, 1);
  }
  recentFiles.unshift(filePath);
  if (recentFiles.length > 20) {
    recentFiles.pop();
  }
}

export function loadCustomTemplates(): void {
  try {
    if (!fs.existsSync(customTemplatesPath)) {
      fs.mkdirSync(customTemplatesPath, { recursive: true });
      return;
    }

    const files = fs.readdirSync(customTemplatesPath).filter((f) => f.endsWith('.json'));
    for (const file of files) {
      try {
        const content = fs.readFileSync(path.join(customTemplatesPath, file), 'utf-8');
        const template = JSON.parse(content) as Template;
        if (template.id && template.name && template.width && template.height) {
          templates.push(template);
        }
      } catch {
        log.warn('Skipping invalid custom template', { file });
      }
    }

    if (files.length > 0) {
      log.info('Custom templates loaded', { count: files.length });
    }
  } catch (error) {
    log.error('Failed to load custom templates', error instanceof Error ? error : undefined);
  }
}

export function saveCustomTemplate(template: Template): void {
  try {
    if (!fs.existsSync(customTemplatesPath)) {
      fs.mkdirSync(customTemplatesPath, { recursive: true });
    }
    const filePath = path.join(customTemplatesPath, `${template.id}.json`);
    fs.writeFileSync(filePath, JSON.stringify(template, null, 2), 'utf-8');
  } catch (error) {
    log.error('Failed to save custom template', error instanceof Error ? error : undefined);
  }
}
