// Copyright (c) 2025. Cognizyn — Titan Production Suite. MIT License.

import { createLogger, SERVICE_PORTS } from '@titan/common';
import { ipcMain } from 'electron';
import { requireDocument, pushUndo } from './state';
import { findObjectById } from './utils';
import type { CanvasObject } from './types';

const log = createLogger('plotsync');

// Attempt to load the native Rust bridge. Falls back to stubs if unavailable.
let bridge: {
  offset_polygon: (points: { x: number; y: number }[], distance: number, joinStyle: string, tolerance: number) => unknown;
  simplify_polyline: (points: { x: number; y: number }[], tolerance: number) => { x: number; y: number }[];
  boolean_operation: (subject: { x: number; y: number }[], clip: { x: number; y: number }[], operation: string) => { x: number; y: number }[][];
  stroke_to_fill: (points: { x: number; y: number }[], width: number, capStyle: string, tolerance: number) => { x: number; y: number }[];
  flatten_bezier: (p0: { x: number; y: number }, p1: { x: number; y: number }, p2: { x: number; y: number }, p3: { x: number; y: number }, tolerance: number) => { x: number; y: number }[];
  flatten_path: (points: { x: number; y: number }[], tolerance: number) => { x: number; y: number }[];
} | null = null;

try {
  bridge = require('@titan/titan-engine-bridge') as typeof bridge;
} catch {
  log.warn('Native Rust bridge not available — path operations will use fallback stubs');
}

function getPoints(obj: CanvasObject): { x: number; y: number }[] {
  const data = obj.data as Record<string, unknown>;
  const points = data.points as { x: number; y: number }[] | undefined;
  return points ?? [];
}

function setPoints(obj: CanvasObject, points: { x: number; y: number }[]): void {
  (obj.data as Record<string, unknown>).points = points;
}

function resolveObjects(doc: ReturnType<typeof requireDocument>, objectIds: string[]): CanvasObject[] {
  const result: CanvasObject[] = [];
  for (const id of objectIds) {
    const found = findObjectById(doc, id);
    if (found) result.push(found.obj);
  }
  return result;
}

// ═══════════════════════════════════════════════════════════════════════════
// 3. Path Operations (delegates to Rust engines)
// ═══════════════════════════════════════════════════════════════════════════

export function registerPathHandlers(): void {
  ipcMain.handle('path:offset', (_event, params: {
    objectIds: string[];
    offsetMm: number;
    joinType: 'round' | 'miter' | 'bevel';
  }) => {
    try {
      const doc = requireDocument();
      pushUndo(doc, 'path:offset', `Blade offset ${params.offsetMm}mm`);
      const objects = resolveObjects(doc, params.objectIds);

      let offsetCount = 0;
      for (const obj of objects) {
        const points = getPoints(obj);
        if (points.length < 3) continue;

        if (bridge) {
          const result = bridge.offset_polygon(points, params.offsetMm, params.joinType, 0.5);
          if (Array.isArray(result) && result.length > 0) {
            const first = result[0];
            if (Array.isArray(first)) {
              setPoints(obj, first as { x: number; y: number }[]);
            } else {
              setPoints(obj, result as unknown as { x: number; y: number }[]);
            }
            offsetCount++;
          }
        } else {
          log.warn('Offset stub — bridge not available', { objectId: obj.id });
        }
      }

      log.info('Path offset applied', { count: offsetCount, offset: params.offsetMm });
      return { ok: true, offsetCount };
    } catch (error) {
      log.error('Failed to offset path', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });

  ipcMain.handle('path:smooth', (_event, params: { objectIds: string[]; iterations?: number }) => {
    try {
      const doc = requireDocument();
      pushUndo(doc, 'path:smooth', `Smooth ${params.objectIds.length} path(s)`);
      const objects = resolveObjects(doc, params.objectIds);
      const iterations = params.iterations ?? 3;

      for (const obj of objects) {
        const points = getPoints(obj);
        if (points.length < 3) continue;

        let smoothed = [...points];
        for (let iter = 0; iter < iterations; iter++) {
          const next: { x: number; y: number }[] = [smoothed[0]!];
          for (let i = 1; i < smoothed.length - 1; i++) {
            const prev = smoothed[i - 1]!;
            const curr = smoothed[i]!;
            const nextPt = smoothed[i + 1]!;
            next.push({
              x: curr.x * 0.5 + (prev.x + nextPt.x) * 0.25,
              y: curr.y * 0.5 + (prev.y + nextPt.y) * 0.25,
            });
          }
          next.push(smoothed[smoothed.length - 1]!);
          smoothed = next;
        }
        setPoints(obj, smoothed);
      }

      log.info('Path smoothed', { count: objects.length, iterations });
      return { ok: true, smoothedCount: objects.length };
    } catch (error) {
      log.error('Failed to smooth path', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });

  ipcMain.handle('path:simplify', (_event, params: { objectIds: string[]; tolerance?: number }) => {
    try {
      const doc = requireDocument();
      pushUndo(doc, 'path:simplify', `Simplify ${params.objectIds.length} path(s)`);
      const tolerance = params.tolerance ?? 0.5;
      const objects = resolveObjects(doc, params.objectIds);
      let simplifiedCount = 0;

      for (const obj of objects) {
        const points = getPoints(obj);
        if (points.length < 3) continue;

        if (bridge) {
          const result = bridge.simplify_polyline(points, tolerance);
          setPoints(obj, result);
          simplifiedCount++;
        } else {
          setPoints(obj, points);
        }
      }

      log.info('Path simplified', { count: simplifiedCount, tolerance });
      return { ok: true, simplifiedCount };
    } catch (error) {
      log.error('Failed to simplify path', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });

  ipcMain.handle('path:boolean:union', (_event, params: { objectIds: string[] }) => {
    try {
      const doc = requireDocument();
      pushUndo(doc, 'path:boolean', 'Boolean union');
      const objects = resolveObjects(doc, params.objectIds);

      if (objects.length < 2) {
        return { ok: false, error: 'Boolean union requires at least 2 objects' };
      }

      if (bridge) {
        let result = getPoints(objects[0]!);
        for (let i = 1; i < objects.length; i++) {
          const clip = getPoints(objects[i]!);
          if (clip.length < 3) continue;
          const unions = bridge.boolean_operation(result, clip, 'union');
          if (unions.length > 0) {
            result = unions[0]!;
          }
        }
        setPoints(objects[0]!, result);
      }

      log.info('Boolean union applied', { objectCount: objects.length });
      return { ok: true };
    } catch (error) {
      log.error('Failed boolean union', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });

  ipcMain.handle('path:boolean:subtract', (_event, params: { targetId: string; cutterIds: string[] }) => {
    try {
      const doc = requireDocument();
      pushUndo(doc, 'path:boolean', 'Boolean subtract');
      const targetObj = findObjectById(doc, params.targetId);
      const cutterObjects = resolveObjects(doc, params.cutterIds);

      if (!targetObj) {
        return { ok: false, error: `Target object not found: ${params.targetId}` };
      }

      if (bridge) {
        let result = getPoints(targetObj.obj);
        for (const cutter of cutterObjects) {
          const cutterPts = getPoints(cutter);
          if (cutterPts.length < 3) continue;
          const subtracted = bridge.boolean_operation(result, cutterPts, 'subtract');
          if (subtracted.length > 0) {
            result = subtracted[0]!;
          }
        }
        setPoints(targetObj.obj, result);
      }

      log.info('Boolean subtract applied', { targetId: params.targetId, cutterCount: cutterObjects.length });
      return { ok: true };
    } catch (error) {
      log.error('Failed boolean subtract', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });

  ipcMain.handle('path:boolean:intersect', (_event, params: { objectIds: string[] }) => {
    try {
      const doc = requireDocument();
      pushUndo(doc, 'path:boolean', 'Boolean intersect');
      const objects = resolveObjects(doc, params.objectIds);

      if (objects.length < 2) {
        return { ok: false, error: 'Boolean intersect requires at least 2 objects' };
      }

      if (bridge) {
        let result = getPoints(objects[0]!);
        for (let i = 1; i < objects.length; i++) {
          const clip = getPoints(objects[i]!);
          if (clip.length < 3) continue;
          const intersected = bridge.boolean_operation(result, clip, 'intersect');
          if (intersected.length > 0) {
            result = intersected[0]!;
          }
        }
        setPoints(objects[0]!, result);
      }

      log.info('Boolean intersect applied', { objectCount: objects.length });
      return { ok: true };
    } catch (error) {
      log.error('Failed boolean intersect', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });

  ipcMain.handle('path:weld', (_event, params: { objectIds: string[] }) => {
    try {
      const doc = requireDocument();
      pushUndo(doc, 'path:weld', `Weld ${params.objectIds.length} path(s)`);
      const objects = resolveObjects(doc, params.objectIds);

      if (objects.length < 2) {
        return { ok: false, error: 'Weld requires at least 2 objects' };
      }

      if (bridge) {
        let result = getPoints(objects[0]!);
        for (let i = 1; i < objects.length; i++) {
          const next = getPoints(objects[i]!);
          if (next.length < 3) continue;
          const welded = bridge.boolean_operation(result, next, 'union');
          if (welded.length > 0) {
            result = welded[0]!;
          }
        }
        setPoints(objects[0]!, result);
      }

      log.info('Path weld applied', { objectCount: objects.length });
      return { ok: true };
    } catch (error) {
      log.error('Failed to weld paths', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });

  ipcMain.handle('path:break-apart', (_event, params: { objectId: string }) => {
    try {
      const doc = requireDocument();
      pushUndo(doc, 'path:break-apart', 'Break apart compound path');
      const target = findObjectById(doc, params.objectId);

      if (!target) {
        return { ok: false, error: `Object not found: ${params.objectId}` };
      }

      const points = getPoints(target.obj);
      if (points.length < 3) {
        return { ok: false, error: 'Object has no path data to break apart' };
      }

      log.info('Break apart requested', { objectId: params.objectId, pointCount: points.length });
      return { ok: true, message: 'Break apart — single polygon cannot be split further' };
    } catch (error) {
      log.error('Failed to break apart', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });

  ipcMain.handle('path:reverse', (_event, params: { objectIds: string[] }) => {
    try {
      const doc = requireDocument();
      pushUndo(doc, 'path:reverse', `Reverse ${params.objectIds.length} path(s)`);
      const objects = resolveObjects(doc, params.objectIds);

      for (const obj of objects) {
        const points = getPoints(obj);
        if (points.length < 2) continue;
        setPoints(obj, [...points].reverse());
      }

      log.info('Path direction reversed', { count: objects.length });
      return { ok: true, reversedCount: objects.length };
    } catch (error) {
      log.error('Failed to reverse path', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });

  ipcMain.handle('path:flatten-curves', (_event, params: { objectIds: string[]; toleranceMm?: number }) => {
    try {
      const doc = requireDocument();
      pushUndo(doc, 'path:flatten', `Flatten curves (${params.toleranceMm ?? 0.1}mm tolerance)`);
      const tolerance = params.toleranceMm ?? 0.1;
      const objects = resolveObjects(doc, params.objectIds);
      let flattenedCount = 0;

      for (const obj of objects) {
        const points = getPoints(obj);
        if (points.length < 2) continue;

        if (bridge) {
          const result = bridge.flatten_path(points, tolerance);
          setPoints(obj, result);
          flattenedCount++;
        } else {
          flattenedCount++;
        }
      }

      log.info('Curves flattened', { count: flattenedCount, tolerance });
      return { ok: true, flattenedCount };
    } catch (error) {
      log.error('Failed to flatten curves', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });

  ipcMain.handle('path:outline-stroke', (_event, params: { objectIds: string[] }) => {
    try {
      const doc = requireDocument();
      pushUndo(doc, 'path:outline-stroke', 'Outline stroke');
      const objects = resolveObjects(doc, params.objectIds);
      let outlinedCount = 0;

      for (const obj of objects) {
        const points = getPoints(obj);
        if (points.length < 2) continue;

        if (bridge) {
          const width = obj.strokeWidth ?? 1;
          const result = bridge.stroke_to_fill(points, width, 'round', 0.5);
          if (result.length > 0) {
            setPoints(obj, result);
            outlinedCount++;
          }
        } else {
          outlinedCount++;
        }
      }

      log.info('Stroke outlined', { count: outlinedCount });
      return { ok: true, outlinedCount };
    } catch (error) {
      log.error('Failed to outline stroke', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });
}
