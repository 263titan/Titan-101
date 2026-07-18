// Copyright (c) 2025. Cognizyn — Titan Production Suite. MIT License.

import { createLogger, generateId, now } from '@titan/common';
import { ipcMain } from 'electron';
import { requireDocument, createCanvasObject, getActiveLayer, pushUndo } from './state';
import type { ObjectType, CanvasObject, AlignPosition } from './types';
import { findObjectById, getAllObjectsByIds } from './utils';

const log = createLogger('plotsync');

// ═══════════════════════════════════════════════════════════════════════════
// 2. Object Manipulation
// ═══════════════════════════════════════════════════════════════════════════

export function registerObjectHandlers(): void {
  ipcMain.handle('obj:add', (_event, params: {
    type: ObjectType;
    x: number;
    y: number;
    width: number;
    height: number;
    properties?: Partial<CanvasObject>;
    layerId?: string;
  }) => {
    try {
      const doc = requireDocument();
      const targetLayer = params.layerId
        ? doc.layers.find((l) => l.id === params.layerId)
        : getActiveLayer(doc);

      if (!targetLayer) {
        return { ok: false, error: 'No active or target layer found' };
      }
      if (targetLayer.locked) {
        return { ok: false, error: `Layer "${targetLayer.name}" is locked` };
      }

      pushUndo(doc, 'obj:add', `Add ${params.type}`);
      const obj = createCanvasObject(params.type, params.x, params.y, params.width, params.height, params.properties);
      targetLayer.objects.push(obj);
      doc.modifiedAt = now();
      log.info('Object added', { type: params.type, layerId: targetLayer.id, objectId: obj.id });
      return { ok: true, object: obj, layerId: targetLayer.id };
    } catch (error) {
      log.error('Failed to add object', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });

  ipcMain.handle('obj:update', (_event, params: { objectId: string; properties: Partial<CanvasObject> }) => {
    try {
      const doc = requireDocument();
      const target = findObjectById(doc, params.objectId);
      if (!target) return { ok: false, error: `Object not found: ${params.objectId}` };

      pushUndo(doc, 'obj:update', `Update object`);
      Object.assign(target.obj, params.properties);
      target.obj.id = params.objectId;
      doc.modifiedAt = now();
      return { ok: true, object: target.obj };
    } catch (error) {
      log.error('Failed to update object', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });

  ipcMain.handle('obj:delete', (_event, params: { objectIds: string[] }) => {
    try {
      const doc = requireDocument();
      pushUndo(doc, 'obj:delete', `Delete ${params.objectIds.length} object(s)`);
      let deleted = 0;
      for (const layer of doc.layers) {
        const before = layer.objects.length;
        layer.objects = layer.objects.filter((o) => !params.objectIds.includes(o.id));
        deleted += before - layer.objects.length;
      }
      doc.modifiedAt = now();
      log.info('Objects deleted', { count: deleted });
      return { ok: true, deleted };
    } catch (error) {
      log.error('Failed to delete objects', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });

  ipcMain.handle('obj:move', (_event, params: { objectIds: string[]; deltaX: number; deltaY: number }) => {
    try {
      const doc = requireDocument();
      pushUndo(doc, 'obj:move', `Move ${params.objectIds.length} object(s)`);
      for (const layer of doc.layers) {
        for (const obj of layer.objects) {
          if (params.objectIds.includes(obj.id)) {
            obj.x += params.deltaX;
            obj.y += params.deltaY;
          }
        }
      }
      doc.modifiedAt = now();
      return { ok: true };
    } catch (error) {
      log.error('Failed to move objects', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });

  ipcMain.handle('obj:scale', (_event, params: {
    objectIds: string[];
    scaleX: number;
    scaleY: number;
    originX?: number;
    originY?: number;
  }) => {
    try {
      const doc = requireDocument();
      pushUndo(doc, 'obj:scale', `Scale ${params.objectIds.length} object(s)`);
      const ox = params.originX ?? 0;
      const oy = params.originY ?? 0;
      for (const layer of doc.layers) {
        for (const obj of layer.objects) {
          if (params.objectIds.includes(obj.id)) {
            obj.x = ox + (obj.x - ox) * params.scaleX;
            obj.y = oy + (obj.y - oy) * params.scaleY;
            obj.width *= params.scaleX;
            obj.height *= params.scaleY;
            if (params.scaleX !== params.scaleY) {
              obj.strokeWidth *= Math.max(params.scaleX, params.scaleY);
            }
          }
        }
      }
      doc.modifiedAt = now();
      return { ok: true };
    } catch (error) {
      log.error('Failed to scale objects', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });

  ipcMain.handle('obj:rotate', (_event, params: {
    objectIds: string[];
    angleDegrees: number;
    originX?: number;
    originY?: number;
  }) => {
    try {
      const doc = requireDocument();
      pushUndo(doc, 'obj:rotate', `Rotate ${params.objectIds.length} object(s) by ${params.angleDegrees}°`);
      const ox = params.originX ?? 0;
      const oy = params.originY ?? 0;
      const rad = (params.angleDegrees * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);

      for (const layer of doc.layers) {
        for (const obj of layer.objects) {
          if (params.objectIds.includes(obj.id)) {
            const relX = obj.x - ox;
            const relY = obj.y - oy;
            obj.x = ox + relX * cos - relY * sin;
            obj.y = oy + relX * sin + relY * cos;
            obj.rotation = (obj.rotation + params.angleDegrees) % 360;
          }
        }
      }
      doc.modifiedAt = now();
      return { ok: true };
    } catch (error) {
      log.error('Failed to rotate objects', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });

  ipcMain.handle('obj:duplicate', (_event, params: { objectIds: string[]; offsetX?: number; offsetY?: number }) => {
    try {
      const doc = requireDocument();
      pushUndo(doc, 'obj:duplicate', `Duplicate ${params.objectIds.length} object(s)`);
      const dx = params.offsetX ?? 10;
      const dy = params.offsetY ?? 10;
      const newIds: string[] = [];

      for (const layer of doc.layers) {
        const toDuplicate = layer.objects.filter((o) => params.objectIds.includes(o.id));
        for (const obj of toDuplicate) {
          const clone: CanvasObject = {
            ...JSON.parse(JSON.stringify(obj)),
            id: generateId(),
            x: obj.x + dx,
            y: obj.y + dy,
            selected: false,
          };
          layer.objects.push(clone);
          newIds.push(clone.id);
        }
      }
      doc.modifiedAt = now();
      log.info('Objects duplicated', { count: newIds.length });
      return { ok: true, newIds };
    } catch (error) {
      log.error('Failed to duplicate objects', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });

  ipcMain.handle('obj:group', (_event, params: { objectIds: string[] }) => {
    try {
      const doc = requireDocument();
      if (params.objectIds.length < 2) {
        return { ok: false, error: 'Need at least 2 objects to group' };
      }

      pushUndo(doc, 'obj:group', `Group ${params.objectIds.length} objects`);

      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      const collectedObjects: CanvasObject[] = [];

      for (const layer of doc.layers) {
        for (const obj of layer.objects) {
          if (params.objectIds.includes(obj.id)) {
            collectedObjects.push(obj);
            minX = Math.min(minX, obj.x);
            minY = Math.min(minY, obj.y);
            maxX = Math.max(maxX, obj.x + obj.width);
            maxY = Math.max(maxY, obj.y + obj.height);
          }
        }
      }

      const groupObject = createCanvasObject('group', minX, minY, maxX - minX, maxY - minY, {
        data: { children: collectedObjects.map((o) => o.id) },
      });

      for (const layer of doc.layers) {
        layer.objects = layer.objects.filter((o) => !params.objectIds.includes(o.id));
      }

      const targetLayer = getActiveLayer(doc) ?? doc.layers[0]!;
      targetLayer.objects.push(groupObject);
      doc.modifiedAt = now();
      return { ok: true, groupId: groupObject.id };
    } catch (error) {
      log.error('Failed to group objects', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });

  ipcMain.handle('obj:ungroup', (_event, params: { objectId: string }) => {
    try {
      const doc = requireDocument();
      pushUndo(doc, 'obj:ungroup', 'Ungroup objects');

      for (const layer of doc.layers) {
        const idx = layer.objects.findIndex((o) => o.id === params.objectId);
        if (idx !== -1) {
          const group = layer.objects[idx]!;
          if (group.type !== 'group') {
            return { ok: false, error: 'Object is not a group' };
          }
          const childIds = (group.data['children'] as string[]) ?? [];
          layer.objects.splice(idx, 1);
          for (const childId of childIds) {
            const child = findObjectById(doc, childId);
            if (child) {
              layer.objects.push(child.obj);
            }
          }
          doc.modifiedAt = now();
          return { ok: true, ungroupedCount: childIds.length };
        }
      }
      return { ok: false, error: 'Group not found' };
    } catch (error) {
      log.error('Failed to ungroup', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });

  ipcMain.handle('obj:bring-to-front', (_event, params: { objectIds: string[] }) => {
    try {
      const doc = requireDocument();
      pushUndo(doc, 'obj:reorder', 'Bring to front');
      for (const layer of doc.layers) {
        const toMove = layer.objects.filter((o) => params.objectIds.includes(o.id));
        layer.objects = layer.objects.filter((o) => !params.objectIds.includes(o.id));
        layer.objects.push(...toMove);
      }
      doc.modifiedAt = now();
      return { ok: true };
    } catch (error) {
      log.error('Failed to bring to front', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });

  ipcMain.handle('obj:send-to-back', (_event, params: { objectIds: string[] }) => {
    try {
      const doc = requireDocument();
      pushUndo(doc, 'obj:reorder', 'Send to back');
      for (const layer of doc.layers) {
        const toMove = layer.objects.filter((o) => params.objectIds.includes(o.id));
        layer.objects = layer.objects.filter((o) => !params.objectIds.includes(o.id));
        layer.objects.unshift(...toMove);
      }
      doc.modifiedAt = now();
      return { ok: true };
    } catch (error) {
      log.error('Failed to send to back', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });

  ipcMain.handle('obj:align', (_event, params: { objectIds: string[]; position: AlignPosition }) => {
    try {
      const doc = requireDocument();
      if (params.objectIds.length < 2) {
        return { ok: false, error: 'Need at least 2 objects to align' };
      }

      pushUndo(doc, 'obj:align', `Align ${params.position}`);
      const objects = getAllObjectsByIds(doc, params.objectIds);
      if (objects.length < 2) return { ok: false, error: 'Objects not found' };

      const bounds = objects.map((o) => ({
        obj: o,
        left: o.x,
        right: o.x + o.width,
        top: o.y,
        bottom: o.y + o.height,
        centerX: o.x + o.width / 2,
        centerY: o.y + o.height / 2,
      }));

      const allLeft = Math.min(...bounds.map((b) => b.left));
      const allRight = Math.max(...bounds.map((b) => b.right));
      const allTop = Math.min(...bounds.map((b) => b.top));
      const allBottom = Math.max(...bounds.map((b) => b.bottom));
      const allCenterX = (allLeft + allRight) / 2;
      const allCenterY = (allTop + allBottom) / 2;

      for (const b of bounds) {
        switch (params.position) {
          case 'left':
            b.obj.x = allLeft;
            break;
          case 'center':
            b.obj.x = allCenterX - b.obj.width / 2;
            break;
          case 'right':
            b.obj.x = allRight - b.obj.width;
            break;
          case 'top':
            b.obj.y = allTop;
            break;
          case 'middle':
            b.obj.y = allCenterY - b.obj.height / 2;
            break;
          case 'bottom':
            b.obj.y = allBottom - b.obj.height;
            break;
        }
      }

      doc.modifiedAt = now();
      return { ok: true };
    } catch (error) {
      log.error('Failed to align objects', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });

  ipcMain.handle('obj:distribute', (_event, params: { objectIds: string[]; axis: 'horizontal' | 'vertical' }) => {
    try {
      const doc = requireDocument();
      if (params.objectIds.length < 3) {
        return { ok: false, error: 'Need at least 3 objects to distribute' };
      }

      pushUndo(doc, 'obj:distribute', `Distribute ${params.axis}`);
      const objects = getAllObjectsByIds(doc, params.objectIds);
      if (objects.length < 3) return { ok: false, error: 'Objects not found' };

      if (params.axis === 'horizontal') {
        objects.sort((a, b) => a.x - b.x);
        const first = objects[0]!;
        const last = objects[objects.length - 1]!;
        const totalSpan = (last.x + last.width) - first.x;
        const totalObjWidth = objects.reduce((sum, o) => sum + o.width, 0);
        const gap = (totalSpan - totalObjWidth) / (objects.length - 1);
        let currentX = first.x;
        for (let i = 0; i < objects.length; i++) {
          objects[i]!.x = currentX;
          currentX += objects[i]!.width + gap;
        }
      } else {
        objects.sort((a, b) => a.y - b.y);
        const first = objects[0]!;
        const last = objects[objects.length - 1]!;
        const totalSpan = (last.y + last.height) - first.y;
        const totalObjHeight = objects.reduce((sum, o) => sum + o.height, 0);
        const gap = (totalSpan - totalObjHeight) / (objects.length - 1);
        let currentY = first.y;
        for (let i = 0; i < objects.length; i++) {
          objects[i]!.y = currentY;
          currentY += objects[i]!.height + gap;
        }
      }

      doc.modifiedAt = now();
      return { ok: true };
    } catch (error) {
      log.error('Failed to distribute objects', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });

  ipcMain.handle('obj:transform', (_event, params: {
    objectIds: string[];
    matrix: [number, number, number, number, number, number];
  }) => {
    try {
      const doc = requireDocument();
      pushUndo(doc, 'obj:transform', 'Apply transformation matrix');
      const [a, b, c, d, e, f] = params.matrix;

      for (const layer of doc.layers) {
        for (const obj of layer.objects) {
          if (params.objectIds.includes(obj.id)) {
            const newX = a * obj.x + c * obj.y + e;
            const newY = b * obj.x + d * obj.y + f;
            const newW = obj.width * Math.abs(a) + obj.height * Math.abs(c);
            const newH = obj.width * Math.abs(b) + obj.height * Math.abs(d);
            obj.x = newX;
            obj.y = newY;
            obj.width = newW;
            obj.height = newH;
            const angle = Math.atan2(b, a) * (180 / Math.PI);
            obj.rotation = (obj.rotation + angle) % 360;
          }
        }
      }
      doc.modifiedAt = now();
      return { ok: true };
    } catch (error) {
      log.error('Failed to apply transform', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });
}
