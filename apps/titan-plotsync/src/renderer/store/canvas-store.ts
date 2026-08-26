// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// PlotSync Design Studio â€” Canvas Store
// Zustand store for all canvas state. Uses canvas-operations for real tool logic.
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

import { create } from 'zustand';
import type { CanvasShape, PathSegment, Point2D, DragState, Subpath, BooleanOpType, TextTypography } from '../engine/canvas-operations.js';
import {
  hitTestAll, hitTestHandle,
  createPathShape, createGroupShape, createTextShape, applyTextTypography,
  moveShapes, resizeShape, rotateShape, updateShapeGeometry, bakeGroupTransform,
  booleanOpExact, contourShapeExact, simplifyShape, convexHullShape, smoothPath,
  nextShapeId,
} from '../engine/canvas-operations.js';
import { getToolEngine } from '../engine/tool-engine.js';
import type { PenToolState } from '../engine/pen-tool.js';
import { createPenToolState, computeHandleIn, computeHandleOut, constrainAngle, moveAnchor } from '../engine/pen-tool.js';
import type { BooleanOp } from '../engine/path-ops-engine.js';
import { executePathOperationOnShapes } from '../engine/path-ops-engine.js';

/** A named layer in the document. */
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

export type DocumentUnit = 'millimeters' | 'inches';

/** Persisted workspace data for one open PlotSync document tab. */
export interface DocumentSession {
  id: string;
  name: string;
  number: number;
  layers: Layer[];
  activeLayerId: string;
  shapes: CanvasShape[];
  selectedIds: string[];
  zoom: number;
  panX: number;
  panY: number;
  artboardW: number;
  artboardH: number;
  documentUnit: DocumentUnit;
  nudgeDistance: number;
  duplicateOffsetX: number;
  duplicateOffsetY: number;
  strokeColor: string;
  fillColor: string;
  strokeWidth: number;
  clipboard: CanvasShape[];
  undoStack: UndoEntry[];
  redoStack: UndoEntry[];
}

interface CanvasState {
  // Open document workspaces
  documents: DocumentSession[];
  activeDocumentId: string;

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
  documentUnit: DocumentUnit;
  documentName: string;
  documentNumber: number;
  nudgeDistance: number;
  duplicateOffsetX: number;
  duplicateOffsetY: number;

  // Cursor (canvas-space)
  cursorX: number;
  cursorY: number;

  // Interaction state
  dragState: DragState | null;
  /** True while exact native geometry (booleans/offsets) is computing async. */
  isProcessingGeometry: boolean;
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
  updateSelectedShapes: (patch: Partial<CanvasShape>) => void;
  /** Create a text shape at a canvas point (mm-authoritative typography), select it, return it. */
  addTextShape: (input: {
    pos: Point2D; text: string; fontSizePx?: number; fontFamily?: string;
    typography?: Partial<TextTypography>; fill?: string;
  }) => CanvasShape | null;
  /** Live-edit typography on the selected text shape; recomputes bbox + preview px. */
  updateSelectedTextTypography: (patch: Partial<TextTypography>) => void;
  /** Replace the string content of the selected text shape; recomputes bbox + preview px. */
  updateSelectedTextContent: (text: string) => void;
  removeShape: (id: string) => void;
  removeShapes: (ids: string[]) => void;
  selectShape: (id: string, additive?: boolean) => void;
  selectShapes: (ids: string[], additive?: boolean) => void;
  clearSelection: () => void;
  setZoom: (z: number) => void;
  setArtboardSize: (width: number, height: number) => void;
  setDocumentUnit: (unit: DocumentUnit) => void;
  setDocumentName: (name: string) => void;
  newDocument: () => void;
  switchDocument: (id: string) => void;
  closeDocument: (id: string) => void;
  setNudgeDistance: (distance: number) => void;
  setDuplicateOffset: (x: number, y: number) => void;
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
  booleanOperation: (op: BooleanOpType) => Promise<CanvasShape[]>;

  // Clipboard
  copySelected: () => void;
  cutSelected: () => void;
  paste: () => void;

  // Grid
  toggleSnapToGrid: () => void;
  setGridSize: (size: number) => void;

  // Contour / Offset
  applyContour: (distance: number) => Promise<CanvasShape[]>;

  // Simplify
  simplifySelected: (tolerance: number) => void;
  /** Simplify all selected shapes (multi-select aware) */
  simplifySelectedPaths: (tolerance: number) => void;
  /** Apply a vector path op (combine/weld/intersect/trim/frontMinusBack/backMinusFront) to the selection */
  applyPathOp: (op: BooleanOp) => void;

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

  /** Screen â†’ canvas coords */
  screenToCanvas: (sx: number, sy: number, viewportRect: DOMRect) => Point2D;
}

let _documentCounter = 1;

function createDocumentSession(number: number): DocumentSession {
  const id = `document-${Date.now()}-${(++_documentCounter).toString(36)}`;
  // A4 sheet at 96 dpi: 210mm Ã— 297mm â†’ pixels
  const PX_PER_MM = 96 / 25.4; // â‰ˆ 3.7795 px/mm
  const defaultW = Math.round(210 * PX_PER_MM); // 794px
  const defaultH = Math.round(297 * PX_PER_MM); // 1123px
  return {
    id,
    name: `Untitled-${number}`,
    number,
    layers: [{ id: 'layer-1', name: 'Layer 1', visible: true, locked: false, color: '#1f8a6d' }],
    activeLayerId: 'layer-1',
    shapes: [],
    selectedIds: [],
    zoom: 1,
    panX: 0,
    panY: 0,
    artboardW: defaultW,
    artboardH: defaultH,
    documentUnit: 'millimeters',
    nudgeDistance: 1 * PX_PER_MM,          // 1mm nudge
    duplicateOffsetX: 5 * PX_PER_MM,       // 5mm offset
    duplicateOffsetY: 5 * PX_PER_MM,
    strokeColor: '#1a1a2e',
    fillColor: 'transparent',
    strokeWidth: 1,
    clipboard: [],
    undoStack: [],
    redoStack: [],
  };
}

function snapshotDocument(state: CanvasState): DocumentSession {
  return {
    id: state.activeDocumentId,
    name: state.documentName,
    number: state.documentNumber,
    layers: state.layers,
    activeLayerId: state.activeLayerId,
    shapes: state.shapes,
    selectedIds: state.selectedIds,
    zoom: state.zoom,
    panX: state.panX,
    panY: state.panY,
    artboardW: state.artboardW,
    artboardH: state.artboardH,
    documentUnit: state.documentUnit,
    nudgeDistance: state.nudgeDistance,
    duplicateOffsetX: state.duplicateOffsetX,
    duplicateOffsetY: state.duplicateOffsetY,
    strokeColor: state.strokeColor,
    fillColor: state.fillColor,
    strokeWidth: state.strokeWidth,
    clipboard: state.clipboard,
    undoStack: state.undoStack,
    redoStack: state.redoStack,
  };
}

function stateFromDocument(session: DocumentSession): Partial<CanvasState> {
  return {
    documentName: session.name,
    documentNumber: session.number,
    layers: session.layers,
    activeLayerId: session.activeLayerId,
    shapes: session.shapes,
    selectedIds: session.selectedIds,
    zoom: session.zoom,
    panX: session.panX,
    panY: session.panY,
    artboardW: session.artboardW,
    artboardH: session.artboardH,
    documentUnit: session.documentUnit,
    nudgeDistance: session.nudgeDistance,
    duplicateOffsetX: session.duplicateOffsetX,
    duplicateOffsetY: session.duplicateOffsetY,
    strokeColor: session.strokeColor,
    fillColor: session.fillColor,
    strokeWidth: session.strokeWidth,
    clipboard: session.clipboard,
    undoStack: session.undoStack,
    redoStack: session.redoStack,
    dragState: null,
    previewShape: null,
    penState: createPenToolState(),
    marqueeRect: null,
  };
}

const initialDocument = createDocumentSession(1);

export const useCanvasStore = create<CanvasState>((set, get) => ({
  documents: [initialDocument],
  activeDocumentId: initialDocument.id,
  layers: [{ id: 'layer-1', name: 'Layer 1', visible: true, locked: false, color: '#1f8a6d' }],
  activeLayerId: 'layer-1',
  shapes: [],
  selectedIds: [],
  zoom: 1,
  panX: 0,
  panY: 0,
  artboardW: Math.round(210 * (96 / 25.4)), // A4 width: 210mm at 96dpi = 794px
  artboardH: Math.round(297 * (96 / 25.4)), // A4 height: 297mm at 96dpi = 1123px
  documentUnit: 'millimeters',
  documentName: 'Untitled-1',
  documentNumber: 1,
  nudgeDistance: 96 / 25.4,           // 1mm in px
  duplicateOffsetX: 5 * (96 / 25.4),  // 5mm in px
  duplicateOffsetY: 5 * (96 / 25.4),  // 5mm in px
  cursorX: 0,
  cursorY: 0,
  dragState: null,
  isProcessingGeometry: false,
  previewShape: null,
  penState: createPenToolState(),
  marqueeRect: null,
  strokeColor: '#1a1a2e',
  fillColor: 'transparent',
  strokeWidth: 1,
  activeToolId: 'pick',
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
      shapes: s.shapes.map((sh) => (sh.id === id ? updateShapeGeometry(sh, patch) : sh)),
    })),

  updateSelectedShapes: (patch) => {
    const s = get();
    if (s.selectedIds.length === 0) return;
    get().pushUndo();
    const idSet = new Set(s.selectedIds);
    set((prev) => ({
      shapes: prev.shapes.map((sh) => (idSet.has(sh.id) ? updateShapeGeometry(sh, patch) : sh)),
    }));
  },

  addTextShape: ({ pos, text, fontSizePx, fontFamily, typography, fill }) => {
    const s = get();
    if (!text.trim()) return null;
    get().pushUndo();
    const shape = createTextShape(
      pos, text, s.activeLayerId,
      'transparent', fill ?? s.strokeColor,
      fontSizePx ?? 24, fontFamily ?? 'Inter, sans-serif',
      typography,
    );
    set((prev) => ({
      shapes: [...prev.shapes, shape],
      selectedIds: [shape.id],
    }));
    return shape;
  },

  updateSelectedTextTypography: (patch) => {
    const s = get();
    if (s.selectedIds.length === 0) return;
    get().pushUndo();
    const idSet = new Set(s.selectedIds);
    set((prev) => ({
      shapes: prev.shapes.map((sh) => {
        if (!idSet.has(sh.id)) return sh;
        if (sh.type !== 'text') return sh;
        // applyTextTypography mutates; clone first so Zustand sees a new ref.
        const clone: CanvasShape = JSON.parse(JSON.stringify(sh));
        applyTextTypography(clone, patch);
        return clone;
      }),
    }));
  },

  updateSelectedTextContent: (text) => {
    const s = get();
    if (s.selectedIds.length !== 1) return;
    get().pushUndo();
    const id = s.selectedIds[0]!;
    set((prev) => ({
      shapes: prev.shapes.map((sh) => {
        if (sh.id !== id || sh.type !== 'text') return sh;
        const clone: CanvasShape = JSON.parse(JSON.stringify(sh));
        clone.text = text;
        applyTextTypography(clone, {});
        return clone;
      }),
    }));
  },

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

  setArtboardSize: (width, height) => set({
    artboardW: Math.max(10, width),
    artboardH: Math.max(10, height),
  }),

  setDocumentUnit: (unit) => set({ documentUnit: unit }),
  setDocumentName: (name) => set((state) => {
    const normalized = name.trim().slice(0, 120) || `Untitled-${state.documentNumber}`;
    return {
      documentName: normalized,
      documents: state.documents.map((document) =>
        document.id === state.activeDocumentId ? { ...document, name: normalized } : document,
      ),
    };
  }),
  newDocument: () => set((state) => {
    const current = snapshotDocument(state);
    const savedDocuments = state.documents.map((document) =>
      document.id === state.activeDocumentId ? current : document,
    );
    const nextNumber = Math.max(state.documentNumber, ...savedDocuments.map((document) => document.number)) + 1;
    const next = createDocumentSession(nextNumber);
    return {
      ...stateFromDocument(next),
      documents: [...savedDocuments, next],
      activeDocumentId: next.id,
      cursorX: 0,
      cursorY: 0,
    };
  }),
  switchDocument: (id) => set((state) => {
    if (id === state.activeDocumentId) return {};
    const target = state.documents.find((document) => document.id === id);
    if (!target) return {};
    const current = snapshotDocument(state);
    return {
      ...stateFromDocument(target),
      documents: state.documents.map((document) =>
        document.id === state.activeDocumentId ? current : document,
      ),
      activeDocumentId: target.id,
      cursorX: 0,
      cursorY: 0,
    };
  }),
  closeDocument: (id) => set((state) => {
    if (state.documents.length <= 1) return {};
    const current = snapshotDocument(state);
    const savedDocuments = state.documents.map((document) =>
      document.id === state.activeDocumentId ? current : document,
    );
    const closingIndex = savedDocuments.findIndex((document) => document.id === id);
    if (closingIndex < 0) return {};
    const remaining = savedDocuments.filter((document) => document.id !== id);
    if (id !== state.activeDocumentId) return { documents: remaining };
    const next = remaining[Math.min(closingIndex, remaining.length - 1)]!;
    return {
      ...stateFromDocument(next),
      documents: remaining,
      activeDocumentId: next.id,
      cursorX: 0,
      cursorY: 0,
    };
  }),
  setNudgeDistance: (distance) => set({ nudgeDistance: Math.max(0.01, distance) }),
  setDuplicateOffset: (x, y) => set({ duplicateOffsetX: x, duplicateOffsetY: y }),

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

  // â”€â”€ Apply style to selected â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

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

  // â”€â”€ Duplicate â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  duplicateSelected: () => {
    const s = get();
    if (s.selectedIds.length === 0) return;
    get().pushUndo();
    const offsetX = s.duplicateOffsetX;
    const offsetY = s.duplicateOffsetY;
    const newIds: string[] = [];
    const newShapes: CanvasShape[] = [];
    for (const id of s.selectedIds) {
      const orig = s.shapes.find((sh) => sh.id === id);
      if (!orig) continue;
      const clone: CanvasShape = {
        ...orig,
        id: nextShapeId(),
        x: orig.x + offsetX,
        y: orig.y + offsetY,
        points: orig.points.map((p) => ({ x: p.x + offsetX, y: p.y + offsetY })),
        pathSegments: orig.pathSegments.map((seg) => ({
          ...seg,
          anchor: { x: seg.anchor.x + offsetX, y: seg.anchor.y + offsetY },
          handleIn: seg.handleIn ? { x: seg.handleIn.x + offsetX, y: seg.handleIn.y + offsetY } : null,
          handleOut: seg.handleOut ? { x: seg.handleOut.x + offsetX, y: seg.handleOut.y + offsetY } : null,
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

  // â”€â”€ Nudge â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  nudgeSelected: (dx, dy) => {
    const s = get();
    if (s.selectedIds.length === 0) return;
    get().pushUndo();
    set((prev) => ({ shapes: moveShapes(prev.shapes, s.selectedIds, dx, dy) }));
  },

  // â”€â”€ Rotate â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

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

  // â”€â”€ Drag Operations â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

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

      // Restore originals first, then apply delta â€” prevents compounding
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
        const restored: CanvasShape = {
          ...sh,
          x: orig.x,
          y: orig.y,
          width: orig.width,
          height: orig.height,
          points: orig.points.map((point) => ({ ...point })),
          pathSegments: orig.pathSegments.map((segment) => ({
            ...segment,
            anchor: { ...segment.anchor },
            handleIn: segment.handleIn ? { ...segment.handleIn } : null,
            handleOut: segment.handleOut ? { ...segment.handleOut } : null,
          })),
          // Reset compound loops to drag-start too — keeping the current ones
          // re-applies the frame delta on top of the previous frame (runaway).
          subpaths: orig.subpaths ? JSON.parse(JSON.stringify(orig.subpaths)) as Subpath[] : undefined,
          childShapes: orig.childShapes ? JSON.parse(JSON.stringify(orig.childShapes)) as CanvasShape[] : undefined,
        };
        return moveShapes([restored], [restored.id], snapDx, snapDy)[0] ?? sh;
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
          const restored = { ...base, x: orig.x, y: orig.y, width: orig.width, height: orig.height, points: [...orig.points], pathSegments: orig.pathSegments.map((segment) => ({ ...segment, anchor: { ...segment.anchor }, handleIn: segment.handleIn ? { ...segment.handleIn } : null, handleOut: segment.handleOut ? { ...segment.handleOut } : null })), subpaths: orig.subpaths ? JSON.parse(JSON.stringify(orig.subpaths)) as Subpath[] : undefined, childShapes: orig.childShapes ? JSON.parse(JSON.stringify(orig.childShapes)) as CanvasShape[] : undefined };
          // Raster images keep their intrinsic aspect ratio while scaling —
          // the visible pixels must stay glued to every edge of the box.
          const proportional = ds.shiftKey || base.type === 'image';
          const resized = resizeShape(restored, ds.handleId, dx, dy, proportional, ds.altKey);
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
          const restored = { ...base, x: orig.x, y: orig.y, width: orig.width, height: orig.height, rotation: 0, points: [...orig.points], pathSegments: orig.pathSegments.map((s) => ({ ...s, anchor: { ...s.anchor }, handleIn: s.handleIn ? { ...s.handleIn } : null, handleOut: s.handleOut ? { ...s.handleOut } : null })), subpaths: orig.subpaths ? JSON.parse(JSON.stringify(orig.subpaths)) as Subpath[] : undefined, childShapes: orig.childShapes ? JSON.parse(JSON.stringify(orig.childShapes)) as CanvasShape[] : undefined };
          // Compute rotation from start mouse to current mouse around shape center
          const cx = orig.x + orig.width / 2;
          const cy = orig.y + orig.height / 2;
          const startAngle = Math.atan2(ds.startMouse.y - cy, ds.startMouse.x - cx);
          const currentAngle = Math.atan2(mouseY - cy, mouseX - cx);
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

  // â”€â”€ Pen Tool â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  penStart: (pt) => {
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
    // Finalize the handle â€” recompute with final modifier state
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

  // â”€â”€ Boolean Operations â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  booleanOperation: async (op) => {
    const s = get();
    if (s.selectedIds.length < 2) return [];
    const shapeA = s.shapes.find((sh) => sh.id === s.selectedIds[0]);
    const shapeB = s.shapes.find((sh) => sh.id === s.selectedIds[1]);
    if (!shapeA || !shapeB) return [];
    set({ isProcessingGeometry: true });
    try {
      const { shapes: results } = await booleanOpExact(shapeA, shapeB, op);
      if (results.length === 0) return [];
      get().pushUndo();
      const idSet = new Set([shapeA.id, shapeB.id]);
      set((prev) => ({
        shapes: [...prev.shapes.filter((sh) => !idSet.has(sh.id)), ...results],
        selectedIds: results.map((r) => r.id),
      }));
      return results;
    } finally {
      set({ isProcessingGeometry: false });
    }
  },

  // â”€â”€ Contour / Offset â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  applyContour: async (distance) => {
    const s = get();
    if (s.selectedIds.length !== 1) return [];
    const shape = s.shapes.find((sh) => sh.id === s.selectedIds[0]);
    if (!shape) return [];
    set({ isProcessingGeometry: true });
    try {
      const { shapes: contours } = await contourShapeExact(shape, distance);
      if (contours.length === 0) return [];
      get().pushUndo();
      set((prev) => ({ shapes: [...prev.shapes, ...contours] }));
      return contours;
    } finally {
      set({ isProcessingGeometry: false });
    }
  },

  // â”€â”€ Simplify â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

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

  simplifySelectedPaths: (tolerance) => {
    const s = get();
    if (s.selectedIds.length === 0) return;
    get().pushUndo();
    const idSet = new Set(s.selectedIds);
    set((prev) => ({
      shapes: prev.shapes.map((sh) => (idSet.has(sh.id) ? simplifyShape(sh, tolerance) : sh)),
    }));
  },

  // â”€â”€ Path Ops (weld / intersect / trim / subtract via path-ops-engine) â”€â”€â”€â”€

  applyPathOp: (op) => {
    const s = get();
    if (s.selectedIds.length === 0) return;
    const selected = s.shapes.filter((sh) => s.selectedIds.includes(sh.id));
    const result = executePathOperationOnShapes(op, selected);
    if (!result) return;
    get().pushUndo();
    const idSet = new Set(s.selectedIds);
    set((prev) => ({
      shapes: [...prev.shapes.filter((sh) => !idSet.has(sh.id)), result],
      selectedIds: [result.id],
    }));
  },

  // â”€â”€ Smooth â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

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

  // â”€â”€ Combine â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  combineSelected: () => {
    const s = get();
    if (s.selectedIds.length < 2) return;
    get().pushUndo();
    const selected = s.shapes.filter((sh) => s.selectedIds.includes(sh.id));
    const allSubpaths: Subpath[] = [];

    for (const shape of selected) {
      if (shape.subpaths && shape.subpaths.length > 0) {
        allSubpaths.push(...shape.subpaths);
      } else if (shape.type === 'path' && shape.pathSegments.length > 0) {
        allSubpaths.push({ segments: shape.pathSegments, closed: shape.closed });
      } else if (shape.type === 'rect') {
        const segs: PathSegment[] = [
          { anchor: { x: shape.x, y: shape.y }, handleIn: null, handleOut: null },
          { anchor: { x: shape.x + shape.width, y: shape.y }, handleIn: null, handleOut: null },
          { anchor: { x: shape.x + shape.width, y: shape.y + shape.height }, handleIn: null, handleOut: null },
          { anchor: { x: shape.x, y: shape.y + shape.height }, handleIn: null, handleOut: null },
        ];
        allSubpaths.push({ segments: segs, closed: true });
      } else if (shape.type === 'ellipse') {
        const cx = shape.x + shape.width / 2;
        const cy = shape.y + shape.height / 2;
        const rx = shape.width / 2;
        const ry = shape.height / 2;
        const segs: PathSegment[] = Array.from({ length: 32 }, (_, i) => {
          const a = (Math.PI * 2 * i) / 32;
          return { anchor: { x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) }, handleIn: null, handleOut: null };
        });
        allSubpaths.push({ segments: segs, closed: true });
      } else if (shape.points.length >= 2) {
        allSubpaths.push({
          segments: shape.points.map((p) => ({ anchor: p, handleIn: null, handleOut: null })),
          closed: shape.closed,
        });
      }
    }

    if (allSubpaths.length === 0) return;

    const allAnchors = allSubpaths.flatMap((sp) => sp.segments.map((s) => s.anchor));
    const minX = Math.min(...allAnchors.map((p) => p.x));
    const minY = Math.min(...allAnchors.map((p) => p.y));
    const maxX = Math.max(...allAnchors.map((p) => p.x));
    const maxY = Math.max(...allAnchors.map((p) => p.y));
    const primary = allSubpaths[0]!;

    const combined: CanvasShape = {
      id: nextShapeId(),
      type: 'path',
      layerId: s.activeLayerId,
      x: Number.isFinite(minX) ? minX : 0,
      y: Number.isFinite(minY) ? minY : 0,
      width: Math.max(1, Number.isFinite(maxX - minX) ? maxX - minX : 1),
      height: Math.max(1, Number.isFinite(maxY - minY) ? maxY - minY : 1),
      rotation: 0,
      points: allAnchors,
      pathSegments: primary.segments,
      subpaths: allSubpaths,
      closed: primary.closed,
      text: `Combined (${selected.length})`,
      fontSize: 14,
      fontFamily: 'Inter, sans-serif',
      stroke: selected[0]?.stroke ?? '#1a1a2e',
      fill: selected[0]?.fill && selected[0].fill !== 'transparent' ? selected[0].fill : '#1a1a2e',
      fillRule: 'evenodd',
      strokeWidth: selected[0]?.strokeWidth ?? 1,
      opacity: 1,
    };

    const idSet = new Set(s.selectedIds);
    set((prev) => ({
      shapes: [...prev.shapes.filter((sh) => !idSet.has(sh.id)), combined],
      selectedIds: [combined.id],
    }));
  },

  // â”€â”€ Break Apart â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  breakApartSelected: () => {
    const s = get();
    if (s.selectedIds.length !== 1) return;
    const shape = s.shapes.find((sh) => sh.id === s.selectedIds[0]);
    if (!shape) return;
    get().pushUndo();
    if (shape.type === 'group' && (shape.childShapes?.length ?? 0) > 0) {
      const restoredChildren = bakeGroupTransform(shape);
      set((prev) => ({
        shapes: [...prev.shapes.filter((sh) => sh.id !== shape.id), ...restoredChildren],
        selectedIds: restoredChildren.map((child) => child.id),
      }));
      return;
    }
    // If shape has compound subpaths, split each subpath into its own independent shape
    if (shape.type === 'path' && shape.subpaths && shape.subpaths.length > 1) {
      const subPaths: CanvasShape[] = shape.subpaths.map((subpath) =>
        createPathShape(subpath.segments, subpath.closed, shape.layerId, shape.stroke, shape.fill, shape.strokeWidth)
      );
      set((prev) => ({
        shapes: [...prev.shapes.filter((sh) => sh.id !== shape.id), ...subPaths],
        selectedIds: subPaths.map((sp) => sp.id),
      }));
      return;
    }
    // Split path segments into individual sub-paths at large gaps
    if (shape.type === 'path' && shape.pathSegments.length >= 2) {
      const subPaths: CanvasShape[] = [];
      let currentSegs: PathSegment[] = [];
      for (let i = 0; i < shape.pathSegments.length; i++) {
        const seg = shape.pathSegments[i]!;
        const next = shape.pathSegments[i + 1];
        currentSegs.push(seg);
        if (next) {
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

  // â”€â”€ Convex Hull â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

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

  // â”€â”€ Undo / Redo â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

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

  // â”€â”€ Clipboard â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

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
        id: nextShapeId(),
      };
      const movedClone = moveShapes([clone], [clone.id], offset, offset)[0] ?? clone;
      newShapes.push(movedClone);
      newIds.push(movedClone.id);
    }
    set((prev) => ({
      shapes: [...prev.shapes, ...newShapes],
      selectedIds: newIds,
    }));
  },

  // â”€â”€ Grid â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  toggleSnapToGrid: () => set((s) => ({ snapToGrid: !s.snapToGrid })),
  setGridSize: (size) => set({ gridSize: Math.max(1, size) }),

  // â”€â”€ Preview â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  setPreviewShape: (shape) => set({ previewShape: shape }),

  // â”€â”€ Align â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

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

  // â”€â”€ Distribute â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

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

  // â”€â”€ Reverse path â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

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

  // â”€â”€ Z-order â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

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

  // â”€â”€ Group / Ungroup â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  groupSelected: () => {
    const s = get();
    if (s.selectedIds.length < 2) return;
    get().pushUndo();
    const selected = s.shapes.filter((sh) => s.selectedIds.includes(sh.id));
    const groupShape: CanvasShape = createGroupShape(selected, s.activeLayerId, `Group (${selected.length})`);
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
    // Restore the exact child geometry captured by the group. Imported SVGs
    // rely on this path so ungroup never falls back to placeholder rectangles.
    const childIds = shape.children ?? [];
    const storedChildren = shape.childShapes ?? [];
    if (storedChildren.length > 0) {
      const restoredChildren = bakeGroupTransform(shape);
      set((prev) => ({
        shapes: [...prev.shapes.filter((sh) => sh.id !== shape.id), ...restoredChildren],
        selectedIds: restoredChildren.map((child) => child.id),
      }));
      return;
    }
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
        // Children lost â€” create placeholder rects from group bounds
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
      // No children tracked â€” just remove the group
      set((prev) => ({
        shapes: prev.shapes.filter((sh) => sh.id !== shape.id),
        selectedIds: [],
      }));
    }
  },

  // â”€â”€ AI Layout â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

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

  // â”€â”€ Coords â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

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

// â”€â”€ Export helpers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export { hitTestAll, hitTestHandle };
