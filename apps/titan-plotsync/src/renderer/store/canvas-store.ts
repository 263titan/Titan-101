// ─────────────────────────────────────────────────────────────────────────────
// PlotSync Design Studio — Canvas Store
// Zustand store for all canvas state. Uses canvas-operations for real tool logic.
// ─────────────────────────────────────────────────────────────────────────────

import { create } from 'zustand';
import type { CanvasShape, PathSegment, Point2D, SelectionHandle, DragState } from '../engine/canvas-operations.js';
import {
  hitTestAll, hitTestHandle,
  createRectShape, createEllipseShape, createLineShape, createPathShape, createTextShape,
  createPolygonShape, createStarShape,
  moveShapes, resizeShape, rotateShape,
  booleanOp, contourShape, simplifyShape, convexHullShape,
  smoothPath,
  type BooleanOpType,
} from '../engine/canvas-operations.js';
import {
  createPenToolState,
  computeHandleOut,
  computeHandleIn,
  constrainAngle,
  moveAnchor,
  type PenToolState,
} from '../engine/pen-tool.js';
import { getToolEngine } from '../engine/tool-engine.js';

let _shapeCounter = 0;

function nextShapeId(): string {
  return `shape-${Date.now()}-${(++_shapeCounter).toString(36)}`;
}

export type { CanvasShape, PathSegment, Point2D, SelectionHandle };

export interface Layer {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  color: string;
}

export interface UndoEntry {
  shapes: CanvasShape[];
}

interface CanvasState {
  // Layers
  layers: Layer[];
  activeLayerId: string;

  // Shapes
  shapes: CanvasShape[];
  selectedIds: string[];

  // Viewport
  zoom: number;
  panX: number;
  panY: number;
  artboardW: number;
  artboardH: number;

  // Cursor (canvas-space)
  cursorX: number;
  cursorY: number;

  // Interaction state
  dragState: DragState | null;
  previewShape: CanvasShape | null;
  penState: PenToolState;
  marqueeRect: { x: number; y: number; w: number; h: number } | null;

  // Style
  strokeColor: string;
  fillColor: string;
  strokeWidth: number;

  // Active tool (synced with ToolEngine)
  activeToolId: string;
  activeFamilyId: string;

  // Clipboard
  clipboard: CanvasShape[];

  // Grid snap
  snapToGrid: boolean;
  gridSize: number;

  // Undo/Redo
  undoStack: UndoEntry[];
  redoStack: UndoEntry[];

  // Actions
  setCursor: (x: number, y: number) => void;
  setTool: (tool: string) => void;
  addLayer: (name: string) => void;
  removeLayer: (id: string) => void;
  toggleLayerVisibility: (id: string) => void;
  setActiveLayer: (id: string) => void;
  addShape: (shape: CanvasShape) => void;
  addShapes: (shapes: CanvasShape[]) => void;
  updateShape: (id: string, patch: Partial<CanvasShape>) => void;
  removeShape: (id: string) => void;
  removeShapes: (ids: string[]) => void;
  selectShape: (id: string, additive?: boolean) => void;
  selectShapes: (ids: string[], additive?: boolean) => void;
  clearSelection: () => void;
  setZoom: (z: number) => void;
  zoomAtPoint: (delta: number, cx: number, cy: number) => void;
  setPan: (x: number, y: number) => void;
  setStrokeColor: (c: string) => void;
  setFillColor: (c: string) => void;
  setStrokeWidth: (w: number) => void;
  /** Apply fill/stroke/strokeWidth to all selected shapes */
  applyStyleToSelected: () => void;
  /** Duplicate selected shapes with offset */
  duplicateSelected: () => void;
  /** Nudge selected shapes by dx, dy */
  nudgeSelected: (dx: number, dy: number) => void;
  /** Rotate selected shapes by angleRad around their center */
  rotateSelected: (angleRad: number) => void;
  /** Align selected shapes */
  alignSelected: (axis: 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom') => void;
  /** Distribute selected shapes evenly */
  distributeSelected: (axis: 'horizontal' | 'vertical') => void;
  /** Reverse path direction */
  reversePath: (id: string) => void;
  /** Bring to front / send to back */
  bringToFront: (id: string) => void;
  sendToBack: (id: string) => void;
  bringForward: (id: string) => void;
  sendBackward: (id: string) => void;
  /** Group / ungroup */
  groupSelected: () => void;
  ungroupSelected: () => void;

  // Drag operations
  startDrag: (state: DragState) => void;
  updateDrag: (mouseX: number, mouseY: number) => CanvasShape[];
  endDrag: () => CanvasShape[];

  // Pen tool
  penStart: (pt: Point2D) => void;
  penAddPoint: (pt: Point2D) => void;
  penDragHandle: (mousePos: Point2D, shift: boolean, alt: boolean) => void;
  penFinishDrag: (shift: boolean, alt: boolean) => void;
  penMoveAnchor: (pt: Point2D) => void;
  penUpdateMouse: (pt: Point2D) => void;
  penSetHoveringFirst: (hovering: boolean) => void;
  penRemoveLastPoint: () => void;
  finishPen: (closed: boolean) => CanvasShape | null;

  // Boolean operations
  booleanOperation: (op: BooleanOpType) => CanvasShape | null;

  // Clipboard
  copySelected: () => void;
  cutSelected: () => void;
  paste: () => void;

  // Grid
  toggleSnapToGrid: () => void;
  setGridSize: (size: number) => void;

  // Contour / Offset
  applyContour: (distance: number) => CanvasShape[];

  // Simplify
  simplifySelected: (tolerance: number) => void;

  // Smooth
  smoothSelected: () => void;

  // Combine selected shapes into a single path
  combineSelected: () => void;

  // Break apart a compound path into individual shapes
  breakApartSelected: () => void;

  // Convex hull of selected shapes
  convexHullSelected: () => CanvasShape | null;

  // Undo / Redo
  pushUndo: () => void;
  undo: () => void;
  redo: () => void;

  // Preview
  setPreviewShape: (shape: CanvasShape | null) => void;

  /** Screen → canvas coords */
  screenToCanvas: (sx: number, sy: number, viewportRect: DOMRect) => Point2D;
}

export const useCanvasStore = create<CanvasState>((set, get) => ({
  layers: [{ id: 'layer-1', name: 'Layer 1', visible: true, locked: false, color: '#1f8a6d' }],
  activeLayerId: 'layer-1',
  shapes: [],
  selectedIds: [],
  zoom: 1,
  panX: 0,
  panY: 0,
  artboardW: 800,
  artboardH: 560,
  cursorX: 0,
  cursorY: 0,
  dragState: null,
  previewShape: null,
  penState: createPenToolState(),
  marqueeRect: null,
  strokeColor: '#1a1a2e',
  fillColor: 'transparent',
  strokeWidth: 1,
  activeToolId: 'select',
  activeFamilyId: 'selection',
  clipboard: [],
  snapToGrid: false,
  gridSize: 10,
  undoStack: [],
  redoStack: [],

  setCursor: (x, y) => set({ cursorX: x, cursorY: y }),
  setTool: (toolId) => {
    const engine = getToolEngine();
    engine.selectTool(toolId);
    const st = engine.getState();
    set({ activeToolId: st.activeToolId, activeFamilyId: st.activeFamilyId });
  },

  addLayer: (name) =>
    set((s) => ({
      layers: [...s.layers, {
        id: `layer-${Date.now()}`,
        name, visible: true, locked: false,
        color: `hsl(${Math.random() * 360}, 55%, 55%)`,
      }],
    })),

  removeLayer: (id) =>
    set((s) => ({
      layers: s.layers.filter((l) => l.id !== id),
      shapes: s.shapes.filter((sh) => sh.layerId !== id),
    })),

  toggleLayerVisibility: (id) =>
    set((s) => ({
      layers: s.layers.map((l) => (l.id === id ? { ...l, visible: !l.visible } : l)),
    })),

  setActiveLayer: (id) => set({ activeLayerId: id }),

  addShape: (shape) => set((s) => ({ shapes: [...s.shapes, shape] })),

  addShapes: (newShapes) => set((s) => ({ shapes: [...s.shapes, ...newShapes] })),

  updateShape: (id, patch) =>
    set((s) => ({
      shapes: s.shapes.map((sh) => (sh.id === id ? { ...sh, ...patch } : sh)),
    })),

  removeShape: (id) =>
    set((s) => ({
      shapes: s.shapes.filter((sh) => sh.id !== id),
      selectedIds: s.selectedIds.filter((i) => i !== id),
    })),

  removeShapes: (ids) => {
    const idSet = new Set(ids);
    set((s) => ({
      shapes: s.shapes.filter((sh) => !idSet.has(sh.id)),
      selectedIds: s.selectedIds.filter((i) => !idSet.has(i)),
    }));
  },

  selectShape: (id, additive) =>
    set((s) => ({
      selectedIds: additive
        ? s.selectedIds.includes(id) ? s.selectedIds.filter((i) => i !== id) : [...s.selectedIds, id]
        : [id],
    })),

  selectShapes: (ids, additive) =>
    set((s) => ({
      selectedIds: additive
        ? [...new Set([...s.selectedIds, ...ids])]
        : ids,
    })),

  clearSelection: () => set({ selectedIds: [] }),

  setZoom: (z) => set({ zoom: Math.max(0.05, Math.min(20, z)) }),

  zoomAtPoint: (delta, cx, cy) => {
    const s = get();
    const oldZoom = s.zoom;
    const factor = delta > 0 ? 0.92 : 1.08;
    const newZoom = Math.max(0.05, Math.min(20, oldZoom * factor));
    const ratio = newZoom / oldZoom;
    set({
      zoom: newZoom,
      panX: cx - (cx - s.panX) * ratio,
      panY: cy - (cy - s.panY) * ratio,
    });
  },

  setPan: (x, y) => set({ panX: x, panY: y }),
  setStrokeColor: (c) => set({ strokeColor: c }),
  setFillColor: (c) => set({ fillColor: c }),
  setStrokeWidth: (w) => set({ strokeWidth: w }),

  // ── Apply style to selected ─────────────────────────────────────────────

  applyStyleToSelected: () => {
    const s = get();
    if (s.selectedIds.length === 0) return;
    get().pushUndo();
    const idSet = new Set(s.selectedIds);
    set((prev) => ({
      shapes: prev.shapes.map((sh) =>
        idSet.has(sh.id)
          ? { ...sh, fill: s.fillColor, stroke: s.strokeColor, strokeWidth: s.strokeWidth }
          : sh
      ),
    }));
  },

  // ── Duplicate ────────────────────────────────────────────────────────────

  duplicateSelected: () => {
    const s = get();
    if (s.selectedIds.length === 0) return;
    get().pushUndo();
    const offset = 20;
    const newIds: string[] = [];
    const newShapes: CanvasShape[] = [];
    for (const id of s.selectedIds) {
      const orig = s.shapes.find((sh) => sh.id === id);
      if (!orig) continue;
      const clone: CanvasShape = {
        ...orig,
        id: `shape-${Date.now()}-${(++_shapeCounter).toString(36)}`,
        x: orig.x + offset,
        y: orig.y + offset,
        points: orig.points.map((p) => ({ x: p.x + offset, y: p.y + offset })),
        pathSegments: orig.pathSegments.map((seg) => ({
          ...seg,
          anchor: { x: seg.anchor.x + offset, y: seg.anchor.y + offset },
          handleIn: seg.handleIn ? { x: seg.handleIn.x + offset, y: seg.handleIn.y + offset } : null,
          handleOut: seg.handleOut ? { x: seg.handleOut.x + offset, y: seg.handleOut.y + offset } : null,
        })),
      };
      newShapes.push(clone);
      newIds.push(clone.id);
    }
    set((prev) => ({
      shapes: [...prev.shapes, ...newShapes],
      selectedIds: newIds,
    }));
  },

  // ── Nudge ────────────────────────────────────────────────────────────────

  nudgeSelected: (dx, dy) => {
    const s = get();
    if (s.selectedIds.length === 0) return;
    get().pushUndo();
    const idSet = new Set(s.selectedIds);
    set((prev) => ({
      shapes: prev.shapes.map((sh) => {
        if (!idSet.has(sh.id)) return sh;
        const newPts = sh.points.map((p) => ({ x: p.x + dx, y: p.y + dy }));
        const newSegs = sh.pathSegments.map((seg) => ({
          ...seg,
          anchor: { x: seg.anchor.x + dx, y: seg.anchor.y + dy },
          handleIn: seg.handleIn ? { x: seg.handleIn.x + dx, y: seg.handleIn.y + dy } : null,
          handleOut: seg.handleOut ? { x: seg.handleOut.x + dx, y: seg.handleOut.y + dy } : null,
        }));
        return { ...sh, x: sh.x + dx, y: sh.y + dy, points: newPts, pathSegments: newSegs };
      }),
    }));
  },

  // ── Rotate ────────────────────────────────────────────────────────────────

  rotateSelected: (angleRad) => {
    const s = get();
    if (s.selectedIds.length === 0) return;
    get().pushUndo();
    const idSet = new Set(s.selectedIds);
    set((prev) => ({
      shapes: prev.shapes.map((sh) =>
        idSet.has(sh.id) ? rotateShape(sh, angleRad) : sh
      ),
    }));
  },

  // ── Drag Operations ──────────────────────────────────────────────────────

  startDrag: (state) => set({ dragState: state }),

  updateDrag: (mouseX, mouseY) => {
    const s = get();
    if (!s.dragState) return [];
    const ds = s.dragState;
    const dx = mouseX - ds.startMouse.x;
    const dy = mouseY - ds.startMouse.y;

    if (ds.type === 'move') {
      // Direct Selection: node-level drag when handleId is 'node-N'
      const nodeDragMatch = ds.handleId?.match(/^node-(\d+)$/);
      if (nodeDragMatch) {
        const nodeIdx = parseInt(nodeDragMatch[1]!, 10);
        const idSet = new Set(s.selectedIds);
        const newShapes = s.shapes.map((sh) => {
          if (!idSet.has(sh.id)) return sh;
          const orig = ds.startShapes.get(sh.id);
          if (!orig || sh.type !== 'path') return sh;
          const newSegs = orig.pathSegments.map((seg, i) => {
            if (i !== nodeIdx) return { ...seg, anchor: { ...seg.anchor }, handleIn: seg.handleIn ? { ...seg.handleIn } : null, handleOut: seg.handleOut ? { ...seg.handleOut } : null };
            // Move only this anchor and its handles
            return {
              anchor: { x: seg.anchor.x + dx, y: seg.anchor.y + dy },
              handleIn: seg.handleIn ? { x: seg.handleIn.x + dx, y: seg.handleIn.y + dy } : null,
              handleOut: seg.handleOut ? { x: seg.handleOut.x + dx, y: seg.handleOut.y + dy } : null,
            };
          });
          // Recompute bounding box from anchors
          let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
          for (const seg of newSegs) {
            minX = Math.min(minX, seg.anchor.x); minY = Math.min(minY, seg.anchor.y);
            maxX = Math.max(maxX, seg.anchor.x); maxY = Math.max(maxY, seg.anchor.y);
          }
          return { ...sh, x: minX, y: minY, width: maxX - minX || 1, height: maxY - minY || 1, pathSegments: newSegs };
        });
        set({ shapes: newShapes });
        return newShapes;
      }

      // Restore originals first, then apply delta — prevents compounding
      let snapDx = dx;
      let snapDy = dy;
      // Grid snapping: snap the first selected shape's position
      if (s.snapToGrid && s.selectedIds.length > 0) {
        const firstOrig = ds.startShapes.get(s.selectedIds[0]!);
        if (firstOrig) {
          const rawX = firstOrig.x + dx;
          const rawY = firstOrig.y + dy;
          const snappedX = Math.round(rawX / s.gridSize) * s.gridSize;
          const snappedY = Math.round(rawY / s.gridSize) * s.gridSize;
          snapDx = snappedX - firstOrig.x;
          snapDy = snappedY - firstOrig.y;
        }
      }
      const idSet = new Set(s.selectedIds);
      const newShapes = s.shapes.map((sh) => {
        if (!idSet.has(sh.id)) return sh;
        const orig = ds.startShapes.get(sh.id);
        if (!orig) return sh;
        const newPts = orig.points.map((p) => ({ x: p.x + snapDx, y: p.y + snapDy }));
        const newSegs = orig.pathSegments.map((seg) => ({
          ...seg,
          anchor: { x: seg.anchor.x + snapDx, y: seg.anchor.y + snapDy },
          handleIn: seg.handleIn ? { x: seg.handleIn.x + snapDx, y: seg.handleIn.y + snapDy } : null,
          handleOut: seg.handleOut ? { x: seg.handleOut.x + snapDx, y: seg.handleOut.y + snapDy } : null,
        }));
        return { ...sh, x: orig.x + snapDx, y: orig.y + snapDy, width: orig.width, height: orig.height, points: newPts, pathSegments: newSegs };
      });
      set({ shapes: newShapes });
      return newShapes;
    }

    if (ds.type === 'resize' && ds.handleId && s.selectedIds.length === 1) {
      const id = s.selectedIds[0]!;
      const orig = ds.startShapes.get(id);
      if (orig) {
        const base = s.shapes.find((sh) => sh.id === id);
        if (base) {
          const restored = { ...base, x: orig.x, y: orig.y, width: orig.width, height: orig.height, points: [...orig.points] };
          const resized = resizeShape(restored, ds.handleId, dx, dy, ds.shiftKey, ds.altKey);
          const newShapes = s.shapes.map((sh) => (sh.id === id ? resized : sh));
          set({ shapes: newShapes });
          return newShapes;
        }
      }
    }

    // Rotation drag
    if (ds.type === 'rotate' && s.selectedIds.length === 1) {
      const id = s.selectedIds[0]!;
      const orig = ds.startShapes.get(id);
      if (orig) {
        const base = s.shapes.find((sh) => sh.id === id);
        if (base) {
          // Restore to original position, then rotate by the angle delta
          const restored = { ...base, x: orig.x, y: orig.y, width: orig.width, height: orig.height, rotation: 0, points: [...orig.points], pathSegments: orig.pathSegments.map((s) => ({ ...s, anchor: { ...s.anchor }, handleIn: s.handleIn ? { ...s.handleIn } : null, handleOut: s.handleOut ? { ...s.handleOut } : null })) };
          // Compute rotation from start mouse to current mouse around shape center
          const cx = orig.x + orig.width / 2;
          const cy = orig.y + orig.height / 2;
          const startAngle = Math.atan2(ds.startMouse.y - cy, ds.startMouse.x - cx);
          let currentAngle = Math.atan2(mouseY - cy, mouseX - cx);
          let deltaAngle = currentAngle - startAngle;
          // Shift = snap to 15 degrees
          if (ds.shiftKey) {
            const deg = (deltaAngle * 180) / Math.PI;
            const snapped = Math.round(deg / 15) * 15;
            deltaAngle = (snapped * Math.PI) / 180;
          }
          const rotated = rotateShape(restored, deltaAngle);
          const newShapes = s.shapes.map((sh) => (sh.id === id ? rotated : sh));
          set({ shapes: newShapes });
          return newShapes;
        }
      }
    }

    return [];
  },

  endDrag: () => {
    const shapes = get().shapes;
    set({ dragState: null });
    return shapes;
  },

  // ── Pen Tool ─────────────────────────────────────────────────────────────

  penStart: (pt) => {
    const s = get();
    const newSeg: PathSegment = {
      anchor: { ...pt },
      handleIn: null,
      handleOut: null,
    };
    set({
      penState: {
        ...createPenToolState(),
        active: true,
        points: [newSeg],
        draggingIndex: 0,
        isDragging: true,
        mousePos: { ...pt },
        isHoveringFirst: false,
      },
    });
  },

  penAddPoint: (pt) => {
    const s = get();
    if (!s.penState.active) return;
    const newSeg: PathSegment = {
      anchor: { ...pt },
      handleIn: null,
      handleOut: null,
    };
    set({
      penState: {
        ...s.penState,
        points: [...s.penState.points, newSeg],
        draggingIndex: s.penState.points.length,
        isDragging: true,
        isHoveringFirst: false,
      },
    });
  },

  penDragHandle: (mousePos, shift, alt) => {
    const s = get();
    if (!s.penState.active || s.penState.draggingIndex < 0) return;
    const idx = s.penState.draggingIndex;
    const segs = [...s.penState.points];
    const seg = { ...segs[idx]! };

    // Compute handleOut from anchor toward mouse
    let handleOut = computeHandleOut(seg.anchor, mousePos, { shift, alt, space: false });

    // Apply shift constraint
    if (shift) {
      handleOut = constrainAngle(seg.anchor, mousePos, true);
    }

    // Compute handleIn as mirror (or broken with Alt)
    const handleIn = computeHandleIn(seg.anchor, handleOut, alt);

    seg.handleOut = { ...handleOut };
    seg.handleIn = { ...handleIn };
    segs[idx] = seg;
    set({
      penState: {
        ...s.penState,
        points: segs,
        isDragging: true,
        mousePos: { ...mousePos },
      },
    });
  },

  penFinishDrag: (shift, alt) => {
    const s = get();
    if (!s.penState.active) return;
    // Finalize the handle — recompute with final modifier state
    const idx = s.penState.draggingIndex;
    if (idx >= 0 && idx < s.penState.points.length) {
      const segs = [...s.penState.points];
      const seg = { ...segs[idx]! };
      if (seg.handleOut) {
        const handleIn = computeHandleIn(seg.anchor, seg.handleOut, alt);
        seg.handleIn = { ...handleIn };
        segs[idx] = seg;
      }
      set({
        penState: {
          ...s.penState,
          points: segs,
          isDragging: false,
        },
      });
    } else {
      set({
        penState: {
          ...s.penState,
          isDragging: false,
        },
      });
    }
  },

  penMoveAnchor: (pt) => {
    const s = get();
    if (!s.penState.active || s.penState.points.length === 0) return;
    const segs = [...s.penState.points];
    const lastIdx = segs.length - 1;
    segs[lastIdx] = moveAnchor(segs[lastIdx]!, { ...pt });
    set({
      penState: {
        ...s.penState,
        points: segs,
        mousePos: { ...pt },
      },
    });
  },

  penUpdateMouse: (pt) => {
    const s = get();
    if (!s.penState.active) return;
    set({
      penState: {
        ...s.penState,
        mousePos: { ...pt },
      },
    });
  },

  penSetHoveringFirst: (hovering) => {
    const s = get();
    if (!s.penState.active) return;
    if (s.penState.isHoveringFirst !== hovering) {
      set({
        penState: { ...s.penState, isHoveringFirst: hovering },
      });
    }
  },

  penRemoveLastPoint: () => {
    const s = get();
    if (!s.penState.active || s.penState.points.length <= 1) {
      // Cancel the pen tool
      set({ penState: createPenToolState() });
      return;
    }
    const segs = s.penState.points.slice(0, -1);
    set({
      penState: {
        ...s.penState,
        points: segs,
        draggingIndex: segs.length - 1,
        isDragging: false,
      },
    });
  },

  finishPen: (closed) => {
    const s = get();
    const pts = s.penState.points;
    if (pts.length < 2) {
      set({ penState: createPenToolState() });
      return null;
    }
    const shape = createPathShape(
      pts, closed, s.activeLayerId,
      s.strokeColor, closed ? s.fillColor : 'transparent', s.strokeWidth
    );
    set((prev) => ({
      shapes: [...prev.shapes, shape],
      penState: createPenToolState(),
      marqueeRect: null,
    }));
    return shape;
  },

  // ── Boolean Operations ──────────────────────────────────────────────────

  booleanOperation: (op) => {
    const s = get();
    if (s.selectedIds.length < 2) return null;
    const shapeA = s.shapes.find((sh) => sh.id === s.selectedIds[0]);
    const shapeB = s.shapes.find((sh) => sh.id === s.selectedIds[1]);
    if (!shapeA || !shapeB) return null;
    const result = booleanOp(shapeA, shapeB, op);
    if (!result) return null;
    get().pushUndo();
    const newShapes = s.shapes.filter((sh) => sh.id !== shapeA.id && sh.id !== shapeB.id);
    set({
      shapes: [...newShapes, result],
      selectedIds: [result.id],
    });
    return result;
  },

  // ── Contour / Offset ────────────────────────────────────────────────────

  applyContour: (distance) => {
    const s = get();
    if (s.selectedIds.length !== 1) return [];
    const shape = s.shapes.find((sh) => sh.id === s.selectedIds[0]);
    if (!shape) return [];
    const contours = contourShape(shape, distance);
    get().pushUndo();
    set((prev) => ({ shapes: [...prev.shapes, ...contours] }));
    return contours;
  },

  // ── Simplify ─────────────────────────────────────────────────────────────

  simplifySelected: (tolerance) => {
    const s = get();
    if (s.selectedIds.length !== 1) return;
    const shape = s.shapes.find((sh) => sh.id === s.selectedIds[0]);
    if (!shape) return;
    get().pushUndo();
    const simplified = simplifyShape(shape, tolerance);
    set((prev) => ({
      shapes: prev.shapes.map((sh) => (sh.id === shape.id ? simplified : sh)),
    }));
  },

  // ── Smooth ───────────────────────────────────────────────────────────────

  smoothSelected: () => {
    const s = get();
    if (s.selectedIds.length !== 1) return;
    const shape = s.shapes.find((sh) => sh.id === s.selectedIds[0]);
    if (!shape || shape.type !== 'path') return;
    get().pushUndo();
    const smoothed = smoothPath(shape.pathSegments);
    set((prev) => ({
      shapes: prev.shapes.map((sh) =>
        sh.id === shape.id ? { ...sh, pathSegments: smoothed } : sh
      ),
    }));
  },

  // ── Combine ─────────────────────────────────────────────────────────────

  combineSelected: () => {
    const s = get();
    if (s.selectedIds.length < 2) return;
    get().pushUndo();
    const selected = s.shapes.filter((sh) => s.selectedIds.includes(sh.id));
    // Merge all path segments into a single compound path
    const allSegments: import('../engine/canvas-operations.js').PathSegment[] = [];
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const shape of selected) {
      if (shape.type === 'path' && shape.pathSegments.length > 0) {
        allSegments.push(...shape.pathSegments);
      } else {
        // Convert non-path shapes to simple polygon segments
        const pts: import('../engine/canvas-operations.js').Point2D[] = shape.type === 'rect'
          ? [
              { x: shape.x, y: shape.y },
              { x: shape.x + shape.width, y: shape.y },
              { x: shape.x + shape.width, y: shape.y + shape.height },
              { x: shape.x, y: shape.y + shape.height },
            ]
          : shape.type === 'ellipse'
            ? (() => {
                const cx = shape.x + shape.width / 2;
                const cy = shape.y + shape.height / 2;
                const rx = shape.width / 2;
                const ry = shape.height / 2;
                return Array.from({ length: 32 }, (_, i) => {
                  const a = (Math.PI * 2 * i) / 32;
                  return { x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) };
                });
              })()
            : shape.points.length > 0
              ? shape.points
              : [{ x: shape.x, y: shape.y }];
        for (const p of pts) {
          if (p.x < minX) minX = p.x;
          if (p.y < minY) minY = p.y;
          if (p.x > maxX) maxX = p.x;
          if (p.y > maxY) maxY = p.y;
        }
        allSegments.push(...pts.map((p) => ({ anchor: p, handleIn: null, handleOut: null })));
      }
    }
    // Compute bbox from all segments
    for (const seg of allSegments) {
      if (seg.anchor.x < minX) minX = seg.anchor.x;
      if (seg.anchor.y < minY) minY = seg.anchor.y;
      if (seg.anchor.x > maxX) maxX = seg.anchor.x;
      if (seg.anchor.y > maxY) maxY = seg.anchor.y;
    }
    const combined: CanvasShape = {
      id: nextShapeId(),
      type: 'path',
      layerId: s.activeLayerId,
      x: minX, y: minY,
      width: maxX - minX || 1,
      height: maxY - minY || 1,
      rotation: 0,
      points: allSegments.map((seg) => seg.anchor),
      pathSegments: allSegments,
      closed: true,
      text: `Combined (${selected.length})`,
      fontSize: 14,
      fontFamily: 'Inter, sans-serif',
      stroke: selected[0]?.stroke ?? '#1a1a2e',
      fill: selected[0]?.fill ?? 'transparent',
      strokeWidth: selected[0]?.strokeWidth ?? 1,
      opacity: 1,
    };
    const idSet = new Set(s.selectedIds);
    set((prev) => ({
      shapes: [...prev.shapes.filter((sh) => !idSet.has(sh.id)), combined],
      selectedIds: [combined.id],
    }));
  },

  // ── Break Apart ─────────────────────────────────────────────────────────

  breakApartSelected: () => {
    const s = get();
    if (s.selectedIds.length !== 1) return;
    const shape = s.shapes.find((sh) => sh.id === s.selectedIds[0]);
    if (!shape) return;
    get().pushUndo();
    // Split path segments into individual sub-paths at large gaps
    if (shape.type === 'path' && shape.pathSegments.length > 0) {
      const subPaths: CanvasShape[] = [];
      let currentSegs: import('../engine/canvas-operations.js').PathSegment[] = [];
      for (let i = 0; i < shape.pathSegments.length; i++) {
        const seg = shape.pathSegments[i]!;
        currentSegs.push(seg);
        // Check if next segment has a large gap (> 50px) — split here
        const next = shape.pathSegments[(i + 1) % shape.pathSegments.length];
        if (next && i < shape.pathSegments.length - 1) {
          const dx = next.anchor.x - seg.anchor.x;
          const dy = next.anchor.y - seg.anchor.y;
          if (Math.sqrt(dx * dx + dy * dy) > 50) {
            if (currentSegs.length >= 2) {
              subPaths.push(createPathShape(currentSegs, false, shape.layerId, shape.stroke, shape.fill, shape.strokeWidth));
            }
            currentSegs = [];
          }
        }
      }
      if (currentSegs.length >= 2) {
        subPaths.push(createPathShape(currentSegs, false, shape.layerId, shape.stroke, shape.fill, shape.strokeWidth));
      }
      if (subPaths.length > 0) {
        const newIds = subPaths.map((sp) => sp.id);
        set((prev) => ({
          shapes: [...prev.shapes.filter((sh) => sh.id !== shape.id), ...subPaths],
          selectedIds: newIds,
        }));
      }
    } else {
      // For non-path shapes, just remove the group wrapper
      set((prev) => ({
        shapes: prev.shapes.filter((sh) => sh.id !== shape.id),
        selectedIds: [],
      }));
    }
  },

  // ── Convex Hull ──────────────────────────────────────────────────────────

  convexHullSelected: () => {
    const s = get();
    if (s.selectedIds.length < 2) return null;
    const selected = s.shapes.filter((sh) => s.selectedIds.includes(sh.id));
    const result = convexHullShape(selected, s.activeLayerId, s.strokeColor, s.fillColor, s.strokeWidth);
    if (!result) return null;
    get().pushUndo();
    const idSet = new Set(s.selectedIds);
    set((prev) => ({
      shapes: [...prev.shapes.filter((sh) => !idSet.has(sh.id)), result],
      selectedIds: [result.id],
    }));
    return result;
  },

  // ── Undo / Redo ──────────────────────────────────────────────────────────

  pushUndo: () => {
    const s = get();
    const snapshot: UndoEntry = { shapes: JSON.parse(JSON.stringify(s.shapes)) };
    set((prev) => ({
      undoStack: [...prev.undoStack.slice(-49), snapshot],
      redoStack: [],
    }));
  },

  undo: () => {
    const s = get();
    if (s.undoStack.length === 0) return;
    const entry = s.undoStack[s.undoStack.length - 1]!;
    const currentSnapshot: UndoEntry = { shapes: JSON.parse(JSON.stringify(s.shapes)) };
    set({
      shapes: entry.shapes,
      undoStack: s.undoStack.slice(0, -1),
      redoStack: [...s.redoStack, currentSnapshot],
      selectedIds: [],
    });
  },

  redo: () => {
    const s = get();
    if (s.redoStack.length === 0) return;
    const entry = s.redoStack[s.redoStack.length - 1]!;
    const currentSnapshot: UndoEntry = { shapes: JSON.parse(JSON.stringify(s.shapes)) };
    set({
      shapes: entry.shapes,
      redoStack: s.redoStack.slice(0, -1),
      undoStack: [...s.undoStack, currentSnapshot],
      selectedIds: [],
    });
  },

  // ── Clipboard ─────────────────────────────────────────────────────────────

  copySelected: () => {
    const s = get();
    if (s.selectedIds.length === 0) return;
    const selected = s.shapes.filter((sh) => s.selectedIds.includes(sh.id));
    const copies = selected.map((sh) => JSON.parse(JSON.stringify(sh)) as CanvasShape);
    set({ clipboard: copies });
  },

  cutSelected: () => {
    const s = get();
    if (s.selectedIds.length === 0) return;
    get().copySelected();
    get().pushUndo();
    const idSet = new Set(s.selectedIds);
    set((prev) => ({
      shapes: prev.shapes.filter((sh) => !idSet.has(sh.id)),
      selectedIds: [],
    }));
  },

  paste: () => {
    const s = get();
    if (s.clipboard.length === 0) return;
    get().pushUndo();
    const offset = 20;
    const newIds: string[] = [];
    const newShapes: CanvasShape[] = [];
    for (const clip of s.clipboard) {
      const clone: CanvasShape = {
        ...JSON.parse(JSON.stringify(clip)),
        id: `shape-${Date.now()}-${(++_shapeCounter).toString(36)}`,
        x: clip.x + offset,
        y: clip.y + offset,
        points: clip.points.map((p) => ({ x: p.x + offset, y: p.y + offset })),
        pathSegments: clip.pathSegments.map((seg) => ({
          ...seg,
          anchor: { x: seg.anchor.x + offset, y: seg.anchor.y + offset },
          handleIn: seg.handleIn ? { x: seg.handleIn.x + offset, y: seg.handleIn.y + offset } : null,
          handleOut: seg.handleOut ? { x: seg.handleOut.x + offset, y: seg.handleOut.y + offset } : null,
        })),
      };
      newShapes.push(clone);
      newIds.push(clone.id);
    }
    set((prev) => ({
      shapes: [...prev.shapes, ...newShapes],
      selectedIds: newIds,
    }));
  },

  // ── Grid ──────────────────────────────────────────────────────────────────

  toggleSnapToGrid: () => set((s) => ({ snapToGrid: !s.snapToGrid })),
  setGridSize: (size) => set({ gridSize: Math.max(1, size) }),

  // ── Preview ──────────────────────────────────────────────────────────────

  setPreviewShape: (shape) => set({ previewShape: shape }),

  // ── Align ────────────────────────────────────────────────────────────────

  alignSelected: (axis) => {
    const s = get();
    if (s.selectedIds.length < 2) return;
    get().pushUndo();
    const selected = s.shapes.filter((sh) => s.selectedIds.includes(sh.id));
    if (selected.length === 0) return;
    const minX = Math.min(...selected.map((s) => s.x));
    const maxX = Math.max(...selected.map((s) => s.x + s.width));
    const minY = Math.min(...selected.map((s) => s.y));
    const maxY = Math.max(...selected.map((s) => s.y + s.height));
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    const idSet = new Set(s.selectedIds);
    set((prev) => ({
      shapes: prev.shapes.map((sh) => {
        if (!idSet.has(sh.id)) return sh;
        let nx = sh.x, ny = sh.y;
        switch (axis) {
          case 'left':   nx = minX; break;
          case 'center': nx = centerX - sh.width / 2; break;
          case 'right':  nx = maxX - sh.width; break;
          case 'top':    ny = minY; break;
          case 'middle': ny = centerY - sh.height / 2; break;
          case 'bottom': ny = maxY - sh.height; break;
        }
        const dx = nx - sh.x;
        const dy = ny - sh.y;
        return {
          ...sh, x: nx, y: ny,
          points: sh.points.map((p) => ({ x: p.x + dx, y: p.y + dy })),
          pathSegments: sh.pathSegments.map((seg) => ({
            ...seg,
            anchor: { x: seg.anchor.x + dx, y: seg.anchor.y + dy },
            handleIn: seg.handleIn ? { x: seg.handleIn.x + dx, y: seg.handleIn.y + dy } : null,
            handleOut: seg.handleOut ? { x: seg.handleOut.x + dx, y: seg.handleOut.y + dy } : null,
          })),
        };
      }),
    }));
  },

  // ── Distribute ───────────────────────────────────────────────────────────

  distributeSelected: (axis) => {
    const s = get();
    if (s.selectedIds.length < 3) return;
    get().pushUndo();
    const selected = s.shapes
      .filter((sh) => s.selectedIds.includes(sh.id))
      .sort((a, b) => axis === 'horizontal' ? a.x - b.x : a.y - b.y);
    if (selected.length < 3) return;
    const first = selected[0]!;
    const last = selected[selected.length - 1]!;
    const totalSpace = axis === 'horizontal'
      ? (last.x + last.width) - first.x
      : (last.y + last.height) - first.y;
    const totalObjSize = selected.reduce((sum, sh) => sum + (axis === 'horizontal' ? sh.width : sh.height), 0);
    const gap = (totalSpace - totalObjSize) / (selected.length - 1);
    const idSet = new Set(s.selectedIds);
    let offset = axis === 'horizontal' ? first.x : first.y;
    set((prev) => ({
      shapes: prev.shapes.map((sh) => {
        if (!idSet.has(sh.id)) return sh;
        const idx = selected.indexOf(sh);
        if (idx <= 0) return sh;
        let nx = sh.x, ny = sh.y;
        if (axis === 'horizontal') {
          offset += selected[idx - 1]!.width + gap;
          nx = offset;
        } else {
          offset += selected[idx - 1]!.height + gap;
          ny = offset;
        }
        const dx = nx - sh.x;
        const dy = ny - sh.y;
        return {
          ...sh, x: nx, y: ny,
          points: sh.points.map((p) => ({ x: p.x + dx, y: p.y + dy })),
          pathSegments: sh.pathSegments.map((seg) => ({
            ...seg,
            anchor: { x: seg.anchor.x + dx, y: seg.anchor.y + dy },
            handleIn: seg.handleIn ? { x: seg.handleIn.x + dx, y: seg.handleIn.y + dy } : null,
            handleOut: seg.handleOut ? { x: seg.handleOut.x + dx, y: seg.handleOut.y + dy } : null,
          })),
        };
      }),
    }));
  },

  // ── Reverse path ─────────────────────────────────────────────────────────

  reversePath: (id) => {
    get().pushUndo();
    set((prev) => ({
      shapes: prev.shapes.map((sh) => {
        if (sh.id !== id) return sh;
        if (sh.type !== 'path') return sh;
        return {
          ...sh,
          pathSegments: [...sh.pathSegments].reverse().map((seg) => ({
            ...seg,
            handleIn: seg.handleOut,
            handleOut: seg.handleIn,
          })),
          points: [...sh.points].reverse(),
        };
      }),
    }));
  },

  // ── Z-order ──────────────────────────────────────────────────────────────

  bringToFront: (id) => {
    get().pushUndo();
    set((prev) => {
      const shape = prev.shapes.find((sh) => sh.id === id);
      if (!shape) return prev;
      return { shapes: [...prev.shapes.filter((sh) => sh.id !== id), shape] };
    });
  },

  sendToBack: (id) => {
    get().pushUndo();
    set((prev) => {
      const shape = prev.shapes.find((sh) => sh.id === id);
      if (!shape) return prev;
      return { shapes: [shape, ...prev.shapes.filter((sh) => sh.id !== id)] };
    });
  },

  bringForward: (id) => {
    get().pushUndo();
    set((prev) => {
      const idx = prev.shapes.findIndex((sh) => sh.id === id);
      if (idx < 0 || idx >= prev.shapes.length - 1) return prev;
      const arr = [...prev.shapes];
      [arr[idx], arr[idx + 1]] = [arr[idx + 1]!, arr[idx]!];
      return { shapes: arr };
    });
  },

  sendBackward: (id) => {
    get().pushUndo();
    set((prev) => {
      const idx = prev.shapes.findIndex((sh) => sh.id === id);
      if (idx <= 0) return prev;
      const arr = [...prev.shapes];
      [arr[idx], arr[idx - 1]] = [arr[idx - 1]!, arr[idx]!];
      return { shapes: arr };
    });
  },

  // ── Group / Ungroup ──────────────────────────────────────────────────────

  groupSelected: () => {
    const s = get();
    if (s.selectedIds.length < 2) return;
    get().pushUndo();
    const selected = s.shapes.filter((sh) => s.selectedIds.includes(sh.id));
    const minX = Math.min(...selected.map((sh) => sh.x));
    const minY = Math.min(...selected.map((sh) => sh.y));
    const maxX = Math.max(...selected.map((sh) => sh.x + sh.width));
    const maxY = Math.max(...selected.map((sh) => sh.y + sh.height));
    const childIds = selected.map((sh) => sh.id);
    const groupShape: CanvasShape = {
      id: nextShapeId(), type: 'group', layerId: s.activeLayerId,
      x: minX, y: minY, width: maxX - minX, height: maxY - minY,
      rotation: 0, points: [], pathSegments: [], closed: false,
      text: `Group (${selected.length})`, fontSize: 12, fontFamily: 'Inter, sans-serif',
      stroke: 'transparent', fill: 'transparent', strokeWidth: 0, opacity: 1,
      children: childIds,
    };
    const idSet = new Set(s.selectedIds);
    set((prev) => ({
      shapes: [...prev.shapes.filter((sh) => !idSet.has(sh.id)), groupShape],
      selectedIds: [groupShape.id],
    }));
  },

  ungroupSelected: () => {
    const s = get();
    if (s.selectedIds.length !== 1) return;
    const shape = s.shapes.find((sh) => sh.id === s.selectedIds[0]);
    if (!shape || shape.type !== 'group') return;
    get().pushUndo();
    // Restore children — they were removed when grouped; recreate from group bounds
    const childIds = shape.children ?? [];
    if (childIds.length > 0) {
      // Children were stored as references but removed from shapes array.
      // We need to recreate them from the group's data. Since we don't store
      // full child data in the group, we look for any shapes that match
      // the child IDs in the full shapes list (they may have been kept).
      const existingChildren = s.shapes.filter((sh) => childIds.includes(sh.id));
      if (existingChildren.length > 0) {
        set((prev) => ({
          shapes: prev.shapes.filter((sh) => sh.id !== shape.id),
          selectedIds: existingChildren.map((sh) => sh.id),
        }));
      } else {
        // Children lost — create placeholder rects from group bounds
        const placeholders: CanvasShape[] = childIds.map((cid, i) => ({
          id: cid,
          type: 'rect' as const,
          layerId: shape.layerId,
          x: shape.x + (i * shape.width) / childIds.length,
          y: shape.y,
          width: shape.width / childIds.length,
          height: shape.height,
          rotation: 0,
          points: [],
          pathSegments: [],
          closed: false,
          text: '',
          fontSize: 14,
          fontFamily: 'Inter, sans-serif',
          stroke: shape.stroke,
          fill: shape.fill,
          strokeWidth: shape.strokeWidth,
          opacity: 1,
        }));
        set((prev) => ({
          shapes: [...prev.shapes.filter((sh) => sh.id !== shape.id), ...placeholders],
          selectedIds: placeholders.map((p) => p.id),
        }));
      }
    } else {
      // No children tracked — just remove the group
      set((prev) => ({
        shapes: prev.shapes.filter((sh) => sh.id !== shape.id),
        selectedIds: [],
      }));
    }
  },

  // ── AI Layout ─────────────────────────────────────────────────────────────

  analyzeLayout: () => {
    const s = get();
    const { analyzeLayout } = require('../engine/ai-layout-engine.js');
    return analyzeLayout(s.shapes) as import('../engine/ai-layout-engine.js').LayoutHint[];
  },

  applyLayoutHint: (hint: import('../engine/ai-layout-engine.js').LayoutHint) => {
    if (!hint.previewPositions || hint.previewPositions.length === 0) return;
    get().pushUndo();
    set((prev) => ({
      shapes: prev.shapes.map((sh) => {
        const pos = hint.previewPositions!.find((p) => p.id === sh.id);
        if (pos) return { ...sh, x: pos.x, y: pos.y };
        return sh;
      }),
    }));
  },

  autoAlignSelected: () => {
    const s = get();
    if (s.selectedIds.length < 2) return;
    const selected = s.shapes.filter((sh) => s.selectedIds.includes(sh.id));
    const avgY = selected.reduce((sum, sh) => sum + sh.y, 0) / selected.length;
    get().pushUndo();
    set((prev) => ({
      shapes: prev.shapes.map((sh) => {
        if (s.selectedIds.includes(sh.id)) return { ...sh, y: avgY };
        return sh;
      }),
    }));
  },

  autoDistributeSelected: () => {
    const s = get();
    if (s.selectedIds.length < 3) return;
    const selected = s.shapes.filter((sh) => s.selectedIds.includes(sh.id)).sort((a, b) => a.x - b.x);
    const minX = selected[0]!.x;
    const totalWidth = selected.reduce((sum, sh) => sum + sh.width, 0);
    const totalSpace = selected[selected.length - 1]!.x + selected[selected.length - 1]!.width - minX;
    const gap = (totalSpace - totalWidth) / (selected.length - 1);
    get().pushUndo();
    let currentX = minX;
    const positions = new Map<string, number>();
    for (const sh of selected) {
      positions.set(sh.id, currentX);
      currentX += sh.width + gap;
    }
    set((prev) => ({
      shapes: prev.shapes.map((sh) => {
        const newX = positions.get(sh.id);
        if (newX !== undefined) return { ...sh, x: newX };
        return sh;
      }),
    }));
  },

  // ── Coords ───────────────────────────────────────────────────────────────

  screenToCanvas: (sx, sy, viewportRect) => {
    const s = get();
    const vx = sx - viewportRect.left;
    const vy = sy - viewportRect.top;
    const viewW = viewportRect.width;
    const viewH = viewportRect.height;
    const cx = viewW / 2 + s.panX;
    const cy = viewH / 2 + s.panY;
    return {
      x: (vx - cx) / s.zoom + s.artboardW / 2,
      y: (vy - cy) / s.zoom + s.artboardH / 2,
    };
  },
}));

// ── Export helpers ────────────────────────────────────────────────────────────

export { hitTestAll, hitTestHandle };
