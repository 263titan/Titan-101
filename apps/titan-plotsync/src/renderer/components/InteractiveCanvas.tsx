// ─────────────────────────────────────────────────────────────────────────────
// PlotSync Design Studio — Interactive Canvas
// Full mouse/keyboard handling wired through engine bridge for real tool ops.
// ─────────────────────────────────────────────────────────────────────────────

import React, { useRef, useEffect, useCallback, useMemo, useState } from 'react';
import { useCanvasStore } from '../store/canvas-store.js';
import { getToolEngine } from '../engine/tool-engine.js';
import {
  hitTestAll, hitTestHandle, hitTestRotationHandle, getRotationHandle,
  createRectShape, createEllipseShape, createLineShape,
  createPolygonShape, createStarShape, createPathShape, textShapeFontSizePx,
  pathToSvgD,
} from '../engine/canvas-operations.js';

import {
  createPenToolState, hitTestFirstAnchor, constrainAngle, computeHandleIn,
  hitTestAnchor, hitTestSegment, bendSegment, autoSmoothPath,
  computeGhostPath, computeSnapGuides,
  hitTestSegmentIndex, addAnchorPoint, deleteAnchorPoint, convertAnchorPoint,
} from '../engine/pen-tool.js';
import type { Point2D, SelectionHandle, CanvasShape, PathSegment, Subpath } from '../engine/canvas-operations.js';
import type { PenToolState } from '../engine/pen-tool.js';
import { PenOverlay } from './PenOverlay.js';
import { TextEditorOverlay } from './TextEditorOverlay.js';
import { ToolpathPreviewOverlay, type ToolpathPreviewSettings } from './ToolpathPreviewOverlay.js';
import {
  generateArmsMarkLayout,
  getArmsMarkSpec,
  resolveArmsMarkSpec,
  type ArmsBounds,
  type ArmsMarkLayout,
  type ArmsMarkPrimitive,
} from '@titan/motion-hal';

/** Real artwork bounds (cuttable vectors only) in canvas px. */
function computeArtworkBoundsPx(shapes: CanvasShape[]): ArmsBounds | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const visit = (list: CanvasShape[]) => {
    for (const shape of list) {
      if (shape.type === 'group') { visit(shape.childShapes ?? []); continue; }
      if (shape.isRegistrationMark || shape.type === 'image' || shape.type === 'text') continue;
      minX = Math.min(minX, shape.x);
      minY = Math.min(minY, shape.y);
      maxX = Math.max(maxX, shape.x + shape.width);
      maxY = Math.max(maxY, shape.y + shape.height);
    }
  };
  visit(shapes);
  if (!Number.isFinite(minX) || maxX <= minX || maxY <= minY) return null;
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

interface RegMarksPreviewSettings { style?: string; cornerMarginMm?: number; matrixMode?: boolean }

function readRegMarksPreviewSettings(): RegMarksPreviewSettings {
  try {
    return JSON.parse(window.localStorage.getItem('titan-plotsync.regmarks.v1') ?? '{}') as RegMarksPreviewSettings;
  } catch {
    return {};
  }
}

function readCutterBrandForMarks(): { brand?: string; opticalEye: boolean } {
  try {
    const cutter = JSON.parse(window.localStorage.getItem('titan-plotsync.cutter-settings.v1') ?? '{}') as { vendor?: string; registrationMethod?: string };
    return { brand: typeof cutter.vendor === 'string' ? cutter.vendor : undefined, opticalEye: cutter.registrationMethod === 'optical' };
  } catch {
    return { opticalEye: false };
  }
}

function primitiveToPolylines(prim: ArmsMarkPrimitive): Point2D[][] {
  const twoPi = Math.PI * 2;
  if (prim.kind === 'circle') {
    const pts: Point2D[] = [];
    for (let i = 0; i <= 16; i++) {
      const angle = (i / 16) * twoPi;
      pts.push({ x: prim.cx + Math.cos(angle) * prim.r, y: prim.cy + Math.sin(angle) * prim.r });
    }
    return [pts];
  }
  if (prim.kind === 'square') {
    return [[
      { x: prim.x, y: prim.y },
      { x: prim.x + prim.w, y: prim.y },
      { x: prim.x + prim.w, y: prim.y + prim.h },
      { x: prim.x, y: prim.y + prim.h },
      { x: prim.x, y: prim.y },
    ]];
  }
  return [[{ x: prim.x1, y: prim.y1 }, { x: prim.x2, y: prim.y2 }]];
}

export const GRID_PRIMARY = '#1f8a6d';
const PX_PER_MM = 96 / 25.4;

export function InteractiveCanvas({ showRegistrationMarks = false, toolpathPreview = null }: { showRegistrationMarks?: boolean; toolpathPreview?: ToolpathPreviewSettings | null }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  // ── Zustand subscriptions ────────────────────────────────────────────────
  const zoom = useCanvasStore((s) => s.zoom);
  const panX = useCanvasStore((s) => s.panX);
  const panY = useCanvasStore((s) => s.panY);
  const artboardW = useCanvasStore((s) => s.artboardW);
  const artboardH = useCanvasStore((s) => s.artboardH);
  const shapes = useCanvasStore((s) => s.shapes);
  const layers = useCanvasStore((s) => s.layers);

  // ── Genuine ARMS registration-mark preview ────────────────────────────────
  // Runs the SAME motion-hal generator the RegistrationMarksDialog uses
  // (resolveArmsMarkSpec → generateArmsMarkLayout) against real artwork
  // bounds and persisted mark settings, so what you see on canvas is exactly
  // what "Generate Marks" will commit. No hardcoded corner decorations.
  const regMarksPolylines = useMemo<Point2D[][]>(() => {
    if (!showRegistrationMarks) return [];
    const boundsPx = computeArtworkBoundsPx(shapes);
    if (!boundsPx) return [];
    const persisted = readRegMarksPreviewSettings();
    const { brand, opticalEye } = readCutterBrandForMarks();
    const style = (persisted.style ?? resolveArmsMarkSpec(brand, opticalEye).style) as Parameters<typeof getArmsMarkSpec>[0];
    const spec = getArmsMarkSpec(style);
    const layout = generateArmsMarkLayout(
      {
        x: boundsPx.x / PX_PER_MM,
        y: boundsPx.y / PX_PER_MM,
        width: boundsPx.width / PX_PER_MM,
        height: boundsPx.height / PX_PER_MM,
      },
      spec,
      {
        cornerMarginMm: typeof persisted.cornerMarginMm === 'number' ? persisted.cornerMarginMm : spec.cornerMarginMm,
        matrixMode: persisted.matrixMode === true,
      },
    );
    return layout.marks.flatMap((mark) =>
      mark.primitives.flatMap((prim) =>
        primitiveToPolylines(prim).map((line) =>
          line.map((p) => ({ x: boundsPx.x + p.x * PX_PER_MM, y: boundsPx.y + p.y * PX_PER_MM })),
        ),
      ),
    );
  }, [showRegistrationMarks, shapes]);

  const selectedIds = useCanvasStore((s) => s.selectedIds);
  const strokeColor = useCanvasStore((s) => s.strokeColor);
  const fillColor = useCanvasStore((s) => s.fillColor);
  const strokeWidth = useCanvasStore((s) => s.strokeWidth);
  const activeLayerId = useCanvasStore((s) => s.activeLayerId);
  const dragState = useCanvasStore((s) => s.dragState);
  const previewShape = useCanvasStore((s) => s.previewShape);
  const marqueeRect = useCanvasStore((s) => s.marqueeRect);
  const setPreviewShape = useCanvasStore((s) => s.setPreviewShape);

  const setCursor = useCanvasStore((s) => s.setCursor);
  const setZoom = useCanvasStore((s) => s.setZoom);
  const zoomAtPoint = useCanvasStore((s) => s.zoomAtPoint);
  const setPan = useCanvasStore((s) => s.setPan);
  const addShape = useCanvasStore((s) => s.addShape);
  const selectShape = useCanvasStore((s) => s.selectShape);
  const selectShapes = useCanvasStore((s) => s.selectShapes);
  const clearSelection = useCanvasStore((s) => s.clearSelection);
  const removeShape = useCanvasStore((s) => s.removeShape);
  const setFillColor = useCanvasStore((s) => s.setFillColor);
  const setStrokeColor = useCanvasStore((s) => s.setStrokeColor);
  const startDrag = useCanvasStore((s) => s.startDrag);
  const updateDrag = useCanvasStore((s) => s.updateDrag);
  const endDrag = useCanvasStore((s) => s.endDrag);
  const pushUndo = useCanvasStore((s) => s.pushUndo);
  const smoothSelected = useCanvasStore((s) => s.smoothSelected);
  const screenToCanvas = useCanvasStore((s) => s.screenToCanvas);

  const engine = getToolEngine();
  const activeToolId = engine.getActiveTool().id;
  const isPenTool = activeToolId === 'pen' || activeToolId === 'polyline';
  const isAddAnchorTool = activeToolId === 'add-anchor';
  const isDeleteAnchorTool = activeToolId === 'delete-anchor';
  const isConvertAnchorTool = activeToolId === 'convert-anchor';
  const isAnchorEditTool = isAddAnchorTool || isDeleteAnchorTool || isConvertAnchorTool;

  // ── Pen cursor indicator ────────────────────────────────────────────────
  const [penCursorIndicator, setPenCursorIndicator] = useState<'circle' | 'slash' | 'star' | null>(null);

  // ── Pen tool local state ────────────────────────────────────────────────
  const penRef = useRef<PenToolState>(createPenToolState());
  const [, setPenRenderTick] = useState(0);
  const penRafRef = useRef(0);
  const schedulePenRender = useCallback(() => {
    if (penRafRef.current) return;
    penRafRef.current = requestAnimationFrame(() => {
      penRafRef.current = 0;
      setPenRenderTick((n) => n + 1);
    });
  }, []);
  const commitPen = useCallback((next: PenToolState) => {
    penRef.current = next;
    schedulePenRender();
  }, [schedulePenRender]);

  useEffect(() => () => {
    if (penRafRef.current) cancelAnimationFrame(penRafRef.current);
  }, []);

  useEffect(() => {
    if (!isPenTool && penRef.current.active) {
      penRef.current = createPenToolState();
      schedulePenRender();
    }
    if (!isPenTool) setPenCursorIndicator(null);
  }, [isPenTool, schedulePenRender]);

  // ── Resize handles ───────────────────────────────────────────────────────
  const [activeHandle, setActiveHandle] = useState<SelectionHandle | null>(null);
  const [hoveringRotationHandle, setHoveringRotationHandle] = useState(false);

  // ── Cursor ───────────────────────────────────────────────────────────────
  const cursorForTool = useCallback((toolId: string): string => {
    if (activeHandle) return activeHandle.cursor;
    if (hoveringRotationHandle) return 'crosshair';
    switch (toolId) {
      case 'pick': return 'default';
      case 'freehand-pick': return 'crosshair';
      case 'shape-edit': return 'default';
      case 'pen': case 'bezier': case 'b-spline': case 'polyline': case '3point-curve': return 'crosshair';
      case 'line': return 'crosshair';
      case 'rect': case '3point-rect': return 'crosshair';
      case 'ellipse': case '3point-ellipse': return 'crosshair';
      case 'polygon': case 'star': case 'complex-star': case 'graph-paper': case 'spiral': return 'crosshair';
      case 'text': case 'artistic-text': case 'paragraph-text': return 'text';
      case 'crop': case 'knife': case 'eraser': case 'virtual-segment-delete': return 'crosshair';
      case 'pan': case 'hand': return 'grab';
      case 'zoom': return 'zoom-in';
      case 'color-picker': case 'attribute-picker': return 'crosshair';
      case 'move': case 'free-transform': return 'move';
      default: return 'default';
    }
  }, [activeHandle, hoveringRotationHandle]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    el.style.cursor = cursorForTool(activeToolId);
  }, [activeToolId, cursorForTool]);

  // ── Zoom (Ctrl + wheel) ──────────────────────────────────────────────────
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const rect = el.getBoundingClientRect();
        const vx = e.clientX - rect.left;
        const vy = e.clientY - rect.top;
        const cx = rect.width / 2 + panX;
        const cy = rect.height / 2 + panY;
        zoomAtPoint(e.deltaY, vx - cx, vy - cy);
      } else {
        e.preventDefault();
        setPan(panX - e.deltaX, panY - e.deltaY);
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [panX, panY, zoomAtPoint, setPan]);

  // ── Keyboard shortcuts ───────────────────────────────────────────────────
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      const pen = penRef.current;

      if (pen.active) {
        if (e.key === 'Escape') {
          e.preventDefault();
          if (pen.points.length >= 2) {
            const shape = createPathShape(pen.points, false, activeLayerId, strokeColor, 'transparent', strokeWidth);
            pushUndo(); addShape(shape); selectShape(shape.id);
          }
          commitPen(createPenToolState());
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          if (pen.points.length >= 2) {
            const shape = createPathShape(pen.points, true, activeLayerId, strokeColor, fillColor, strokeWidth);
            pushUndo(); addShape(shape); selectShape(shape.id);
          }
          commitPen(createPenToolState());
          return;
        }
        if (e.key === 'Backspace') {
          e.preventDefault();
          if (pen.points.length <= 1) {
            commitPen(createPenToolState());
          } else {
            commitPen({ ...pen, points: pen.points.slice(0, -1), draggingIndex: pen.points.length - 2, isDragging: false });
          }
          return;
        }
        if (e.key === 'a' && !e.ctrlKey && !e.metaKey) {
          e.preventDefault();
          const newSmooth = !pen.autoSmooth;
          const smoothed = newSmooth ? autoSmoothPath(pen.points) : pen.points;
          commitPen({ ...pen, autoSmooth: newSmooth, points: smoothed });
          return;
        }
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedIds.length > 0) {
          pushUndo();
          for (const id of selectedIds) removeShape(id);
          clearSelection();
        }
        return;
      }
      if (e.key === 'Escape') { clearSelection(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !e.shiftKey) { e.preventDefault(); useCanvasStore.getState().undo(); return; }
      if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || (e.key === 'z' && e.shiftKey))) { e.preventDefault(); useCanvasStore.getState().redo(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key === 'a') { e.preventDefault(); selectShapes(shapes.map((s) => s.id)); return; }
      if ((e.ctrlKey || e.metaKey) && e.key === 'd') { e.preventDefault(); useCanvasStore.getState().duplicateSelected(); return; }
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key) && selectedIds.length > 0) {
        e.preventDefault();
        const step = useCanvasStore.getState().nudgeDistance * (e.shiftKey ? 10 : 1);
        if (e.key === 'ArrowUp') useCanvasStore.getState().nudgeSelected(0, -step);
        if (e.key === 'ArrowDown') useCanvasStore.getState().nudgeSelected(0, step);
        if (e.key === 'ArrowLeft') useCanvasStore.getState().nudgeSelected(-step, 0);
        if (e.key === 'ArrowRight') useCanvasStore.getState().nudgeSelected(step, 0);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedIds, shapes, activeLayerId, strokeColor, fillColor, strokeWidth, removeShape, clearSelection, selectShapes, pushUndo, commitPen, addShape, selectShape]);

  // ── Mouse → Canvas coords ────────────────────────────────────────────────
  const toCanvas = useCallback((e: React.MouseEvent): Point2D => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return screenToCanvas(e.clientX, e.clientY, rect);
  }, [screenToCanvas]);

  // ── Mouse Down ───────────────────────────────────────────────────────────
  const onMouseDown = useCallback((e: React.MouseEvent) => {
    const pt = toCanvas(e);

    if (e.button === 1 || (e.button === 0 && (activeToolId === 'pan' || activeToolId === 'hand'))) {
      startDrag({ type: 'pan', startMouse: { x: e.clientX, y: e.clientY }, startShapes: new Map(), initialPan: { x: panX, y: panY } });
      return;
    }

    if (e.button === 0 && activeToolId === 'zoom') {
      setZoom(zoom * (e.shiftKey ? 0.8 : 1.25));
      return;
    }

    if (e.button !== 0) return;

    if (activeToolId === 'smooth') {
      if (selectedIds.length === 1) smoothSelected();
      return;
    }

    // ── Pen tool ───────────────────────────────────────────────────────────
    if (isPenTool) {
      const pen = penRef.current;

      if (!pen.active) {
        pushUndo();
        commitPen({
          ...createPenToolState(),
          active: true,
          points: [{ anchor: { ...pt }, handleIn: null, handleOut: null }],
          draggingIndex: 0,
          isDragging: true,
          mousePos: { ...pt },
          lastMousePos: { ...pt },
          lastMoveTime: Date.now(),
        });
        return;
      }

      if (pen.points.length > 2 && hitTestFirstAnchor(pt, pen.points[0]!.anchor, zoom)) {
        const closedPts = pen.autoSmooth ? autoSmoothPath(pen.points) : pen.points;
        const shape = createPathShape(closedPts, true, activeLayerId, strokeColor, fillColor, strokeWidth);
        pushUndo(); addShape(shape); selectShape(shape.id);
        commitPen(createPenToolState());
        return;
      }

      const nodeIdx = pen.points.findIndex((s) => hitTestAnchor(pt, s.anchor, zoom));
      if (nodeIdx >= 0) {
        commitPen({ ...pen, nodeDragIndex: nodeIdx, mousePos: { ...pt } });
        return;
      }

      if (pen.points.length >= 2) {
        const segHit = hitTestSegment(pt, pen.points, 12 / zoom);
        if (segHit) {
          commitPen({
            ...pen,
            bendSegmentIndex: segHit.segIndex,
            bendT: segHit.t,
            bendStart: { ...pt },
            mousePos: { ...pt },
          });
          return;
        }
      }

      const newSeg: PathSegment = { anchor: { ...pt }, handleIn: null, handleOut: null };
      const newPoints = [...pen.points, newSeg];
      commitPen({
        ...pen,
        points: newPoints,
        draggingIndex: newPoints.length - 1,
        isDragging: true,
        isHoveringFirst: false,
        mousePos: { ...pt },
        lastMousePos: { ...pt },
        lastMoveTime: Date.now(),
      });
      return;
    }

    // ── Anchor edit tools ─────────────────────────────────────────────────
    if (isAnchorEditTool) {
      const clickedShape = shapes.find((sh) =>
        selectedIds.includes(sh.id) && sh.type === 'path' && sh.pathSegments.length > 0
      );
      if (!clickedShape || clickedShape.type !== 'path') return;

      const segs = clickedShape.pathSegments;

      if (isAddAnchorTool) {
        const hit = hitTestSegmentIndex(pt.x, pt.y, segs, 12 / zoom, clickedShape.closed);
        if (hit) {
          pushUndo();
          const newSegs = addAnchorPoint(segs, hit.segIndex, hit.t);
          useCanvasStore.getState().updateShape(clickedShape.id, { pathSegments: newSegs });
        }
        return;
      }

      if (isDeleteAnchorTool) {
        let bestIdx = -1;
        let bestDist = 10 / zoom;
        for (let i = 0; i < segs.length; i++) {
          const d = Math.hypot(pt.x - segs[i]!.anchor.x, pt.y - segs[i]!.anchor.y);
          if (d < bestDist) { bestDist = d; bestIdx = i; }
        }
        if (bestIdx >= 0) {
          pushUndo();
          const newSegs = deleteAnchorPoint(segs, bestIdx);
          useCanvasStore.getState().updateShape(clickedShape.id, { pathSegments: newSegs });
        }
        return;
      }

      if (isConvertAnchorTool) {
        let bestIdx = -1;
        let bestDist = 10 / zoom;
        for (let i = 0; i < segs.length; i++) {
          const d = Math.hypot(pt.x - segs[i]!.anchor.x, pt.y - segs[i]!.anchor.y);
          if (d < bestDist) { bestDist = d; bestIdx = i; }
        }
        if (bestIdx >= 0) {
          pushUndo();
          const newSegs = convertAnchorPoint(segs, bestIdx);
          useCanvasStore.getState().updateShape(clickedShape.id, { pathSegments: newSegs });
        }
        return;
      }
    }

    // ── Selection tools ────────────────────────────────────────────────────
    if (activeToolId === 'pick' || activeToolId === 'freehand-pick' || activeToolId === 'shape-edit' || activeToolId === 'free-transform') {
      if (selectedIds.length === 1) {
        const shape = shapes.find((s) => s.id === selectedIds[0]);
        if (shape) {
          const snapSubpaths = () => shape.subpaths ? JSON.parse(JSON.stringify(shape.subpaths)) as Subpath[] : undefined;
          if (hitTestRotationHandle(pt.x, pt.y, shape, zoom)) {
            pushUndo();
            const ss = new Map<string, { x: number; y: number; width: number; height: number; points: Point2D[]; pathSegments: PathSegment[]; subpaths?: Subpath[]; childShapes?: CanvasShape[] }>();
            ss.set(shape.id, { x: shape.x, y: shape.y, width: shape.width, height: shape.height, points: shape.points.map((p) => ({ ...p })), pathSegments: shape.pathSegments.map((s) => ({ ...s, anchor: { ...s.anchor }, handleIn: s.handleIn ? { ...s.handleIn } : null, handleOut: s.handleOut ? { ...s.handleOut } : null })), subpaths: snapSubpaths(), childShapes: shape.childShapes ? JSON.parse(JSON.stringify(shape.childShapes)) as CanvasShape[] : undefined });
            startDrag({ type: 'rotate', startMouse: pt, startShapes: ss, shiftKey: e.shiftKey });
            return;
          }
          if (shape.type === 'path' && shape.pathSegments.length > 0) {
            for (let ai = 0; ai < shape.pathSegments.length; ai++) {
              const seg = shape.pathSegments[ai]!;
              if (hitTestAnchor(pt, seg.anchor, zoom)) {
                pushUndo();
                const ss = new Map<string, { x: number; y: number; width: number; height: number; points: Point2D[]; pathSegments: PathSegment[]; subpaths?: Subpath[]; childShapes?: CanvasShape[] }>();
                ss.set(shape.id, { x: shape.x, y: shape.y, width: shape.width, height: shape.height, points: shape.points.map((p) => ({ ...p })), pathSegments: shape.pathSegments.map((s) => ({ ...s, anchor: { ...s.anchor }, handleIn: s.handleIn ? { ...s.handleIn } : null, handleOut: s.handleOut ? { ...s.handleOut } : null })), subpaths: snapSubpaths(), childShapes: shape.childShapes ? JSON.parse(JSON.stringify(shape.childShapes)) as CanvasShape[] : undefined });
                startDrag({ type: 'move', startMouse: pt, startShapes: ss, handleId: `node-${ai}` });
                return;
              }
            }
          }
          const handle = hitTestHandle(pt.x, pt.y, shape, zoom);
          if (handle) {
            pushUndo();
            const ss = new Map<string, { x: number; y: number; width: number; height: number; points: Point2D[]; pathSegments: PathSegment[]; subpaths?: Subpath[]; childShapes?: CanvasShape[] }>();
            ss.set(shape.id, { x: shape.x, y: shape.y, width: shape.width, height: shape.height, points: [...shape.points], pathSegments: shape.pathSegments.map((s) => ({ ...s, anchor: { ...s.anchor }, handleIn: s.handleIn ? { ...s.handleIn } : null, handleOut: s.handleOut ? { ...s.handleOut } : null })), subpaths: snapSubpaths(), childShapes: shape.childShapes ? JSON.parse(JSON.stringify(shape.childShapes)) as CanvasShape[] : undefined });
            startDrag({ type: 'resize', startMouse: pt, startShapes: ss, handleId: handle.id, shiftKey: e.shiftKey, altKey: e.altKey });
            return;
          }
        }
      }
      const hits = hitTestAll(pt.x, pt.y, shapes);
      if (hits.length > 0) {
        const topId = hits[0]!;
        if (e.shiftKey) selectShape(topId, true);
        else if (!selectedIds.includes(topId)) selectShape(topId, false);
        const ss = new Map<string, { x: number; y: number; width: number; height: number; points: Point2D[]; pathSegments: PathSegment[]; subpaths?: Subpath[]; childShapes?: CanvasShape[] }>();
        const idsToMove = e.shiftKey ? [...selectedIds, topId] : [topId];
        for (const id of idsToMove) {
          const sh = shapes.find((s) => s.id === id);
          if (sh) ss.set(sh.id, { x: sh.x, y: sh.y, width: sh.width, height: sh.height, points: sh.points.map((p) => ({ ...p })), pathSegments: sh.pathSegments.map((s) => ({ ...s, anchor: { ...s.anchor }, handleIn: s.handleIn ? { ...s.handleIn } : null, handleOut: s.handleOut ? { ...s.handleOut } : null })), subpaths: sh.subpaths ? JSON.parse(JSON.stringify(sh.subpaths)) as Subpath[] : undefined, childShapes: sh.childShapes ? JSON.parse(JSON.stringify(sh.childShapes)) as CanvasShape[] : undefined });
        }
        pushUndo();
        startDrag({ type: 'move', startMouse: pt, startShapes: ss });
      } else {
        clearSelection();
        startDrag({ type: 'marquee', startMouse: pt, startShapes: new Map() });
      }
      return;
    }

    // ── Shape drawing ──────────────────────────────────────────────────────
    if (['rect', '3point-rect', 'ellipse', '3point-ellipse', 'polygon', 'star', 'complex-star', 'line'].includes(activeToolId)) {
      startDrag({ type: 'draw', startMouse: pt, startShapes: new Map() });
      return;
    }

    // ── Eraser / Knife ─────────────────────────────────────────────────────
    if (activeToolId === 'eraser' || activeToolId === 'knife') {
      const hits = hitTestAll(pt.x, pt.y, shapes);
      if (hits.length > 0) { pushUndo(); removeShape(hits[0]!); }
      return;
    }

    // ── Color picker ───────────────────────────────────────────────────────
    if (activeToolId === 'color-picker') {
      const hits = hitTestAll(pt.x, pt.y, shapes);
      if (hits.length > 0) {
        const shape = shapes.find((s) => s.id === hits[0]!);
        if (shape) { setFillColor(shape.fill); setStrokeColor(shape.stroke); }
      }
      return;
    }

    // ── Text tool ──────────────────────────────────────────────────────────
    if (activeToolId === 'text' || activeToolId === 'artistic-text') {
      const text = prompt('Enter text:', 'Text');
      if (text) {
        useCanvasStore.getState().addTextShape({
          pos: pt, text, fontSizePx: 24, fontFamily: 'Inter, sans-serif',
          fill: strokeColor || fillColor,
        });
      }
      return;
    }

    // ── Boolean tools ──────────────────────────────────────────────────────
    if (activeToolId.startsWith('boolean-')) {
      const op = activeToolId.replace('boolean-', '') as 'union' | 'subtract' | 'intersect' | 'exclude';
      useCanvasStore.getState().booleanOperation(op);
      return;
    }

    // ── Contour ────────────────────────────────────────────────────────────
    if (activeToolId === 'contour') {
      const dist = parseFloat(prompt('Contour offset (mm):', '2.5') ?? '2.5');
      if (!isNaN(dist)) useCanvasStore.getState().applyContour(dist * PX_PER_MM);
      return;
    }
  }, [activeToolId, shapes, selectedIds, zoom, activeLayerId, strokeColor, fillColor, strokeWidth, isPenTool, panX, panY, smoothSelected,
      toCanvas, startDrag, selectShape, selectShapes, clearSelection, setZoom, setPan,
      addShape, removeShape, setFillColor, setStrokeColor, pushUndo, commitPen]);

  // ── Mouse Move ───────────────────────────────────────────────────────────
  const onMouseMove = useCallback((e: React.MouseEvent) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const pt = screenToCanvas(e.clientX, e.clientY, rect);
    setCursor(pt.x, pt.y);

    // Pan drag
    if (dragState?.type === 'pan' && dragState.initialPan) {
      const dx = e.clientX - dragState.startMouse.x;
      const dy = e.clientY - dragState.startMouse.y;
      setPan(dragState.initialPan.x + dx, dragState.initialPan.y + dy);
      return;
    }

    // Move / resize / rotate drag
    if (dragState?.type === 'move' || dragState?.type === 'resize' || dragState?.type === 'rotate') {
      updateDrag(pt.x, pt.y);
      return;
    }

    // Marquee selection
    if (dragState?.type === 'marquee') {
      const start = dragState.startMouse;
      useCanvasStore.setState({ marqueeRect: { x: Math.min(pt.x, start.x), y: Math.min(pt.y, start.y), w: Math.abs(pt.x - start.x), h: Math.abs(pt.y - start.y) } });
      return;
    }

    // ── Pen tool mouse move ────────────────────────────────────────────────
    if (isPenTool && penRef.current.active) {
      const pen = penRef.current;
      const now = Date.now();
      const dt = Math.max(1, now - pen.lastMoveTime);
      const velX = (pt.x - pen.lastMousePos.x) / dt * 16;
      const velY = (pt.y - pen.lastMousePos.y) / dt * 16;

      if (pen.nodeDragIndex >= 0 && pen.nodeDragIndex < pen.points.length) {
        const segs = pen.points.map((s, i) => i === pen.nodeDragIndex
          ? { ...s, anchor: { ...pt }, handleIn: s.handleIn ? { x: s.handleIn.x + (pt.x - s.anchor.x), y: s.handleIn.y + (pt.y - s.anchor.y) } : null, handleOut: s.handleOut ? { x: s.handleOut.x + (pt.x - s.anchor.x), y: s.handleOut.y + (pt.y - s.anchor.y) } : null }
          : s
        );
        commitPen({ ...pen, points: segs, mousePos: { ...pt }, lastMousePos: { ...pt }, lastMoveTime: now });
        return;
      }

      if (pen.bendSegmentIndex >= 0) {
        const segs = bendSegment(pen.points, pen.bendSegmentIndex, pen.bendT, pt);
        const ghost = computeGhostPath(segs, pt, { x: velX, y: velY });
        const snaps = computeSnapGuides(pt, segs, segs[segs.length - 1]?.anchor ?? null);
        commitPen({ ...pen, points: segs, ghostPath: ghost, snapGuides: snaps, mousePos: { ...pt }, lastMousePos: { ...pt }, lastMoveTime: now });
        return;
      }

      if (pen.isDragging && pen.draggingIndex >= 0 && pen.draggingIndex < pen.points.length) {
        const segs = [...pen.points];
        const seg = { ...segs[pen.draggingIndex]! };
        let handleOut: Point2D = pt;
        if (e.shiftKey) handleOut = constrainAngle(seg.anchor, pt, true);
        const handleIn = computeHandleIn(seg.anchor, handleOut, e.altKey);
        seg.handleOut = { ...handleOut };
        seg.handleIn = { ...handleIn };
        segs[pen.draggingIndex] = seg;
        const ghost = computeGhostPath(segs, pt, { x: velX, y: velY });
        const snaps = computeSnapGuides(pt, segs, segs[segs.length - 1]?.anchor ?? null);
        commitPen({ ...pen, points: segs, ghostPath: ghost, snapGuides: snaps, mousePos: { ...pt }, lastMousePos: { ...pt }, lastMoveTime: now });
        return;
      }

      let nodeHover = -1;
      for (let i = 0; i < pen.points.length; i++) {
        if (hitTestAnchor(pt, pen.points[i]!.anchor, zoom)) { nodeHover = i; break; }
      }

      let hoveringFirst = pen.isHoveringFirst;
      if (pen.points.length > 2) {
        hoveringFirst = hitTestFirstAnchor(pt, pen.points[0]!.anchor, zoom);
      }

      let indicator: 'circle' | 'slash' | 'star' | null = null;
      if (hoveringFirst && pen.points.length > 2) {
        indicator = 'circle';
      } else if (nodeHover >= 0) {
        indicator = 'slash';
      } else {
        indicator = 'star';
      }
      setPenCursorIndicator(indicator);

      const ghost = computeGhostPath(pen.points, pt, { x: velX, y: velY });
      const snaps = computeSnapGuides(pt, pen.points, pen.points.length > 0 ? pen.points[pen.points.length - 1]!.anchor : null);
      const animDt = Math.min(32, now - (pen.anim.lastFrameTime ?? now));
      const closeIncrement = animDt > 0 ? (animDt / 16) * 0.08 : 0;
      const closeProgress = hoveringFirst ? Math.min(1, pen.anim.closeProgress + closeIncrement) : 0;

      commitPen({
        ...pen,
        mousePos: { ...pt },
        isHoveringFirst: hoveringFirst,
        nodeHoverIndex: nodeHover,
        ghostPath: ghost,
        snapGuides: snaps,
        anim: { ...pen.anim, closeProgress, lastFrameTime: now },
        lastMousePos: { ...pt },
        lastMoveTime: now,
      });
      return;
    }

    // Shape drawing → live preview
    if (dragState?.type === 'draw') {
      const start = dragState.startMouse;
      const w = Math.abs(pt.x - start.x);
      const h = Math.abs(pt.y - start.y);
      if (w > 1 || h > 1) {
        if (activeToolId === 'rect' || activeToolId === '3point-rect') setPreviewShape(createRectShape(start, pt, activeLayerId, strokeColor, fillColor, strokeWidth));
        else if (activeToolId === 'ellipse' || activeToolId === '3point-ellipse') setPreviewShape(createEllipseShape(start, pt, activeLayerId, strokeColor, fillColor, strokeWidth));
        else if (activeToolId === 'polygon' || activeToolId === 'star' || activeToolId === 'complex-star') {
          const cx = (start.x + pt.x) / 2, cy = (start.y + pt.y) / 2, radius = Math.min(w, h) / 2;
          const sides = activeToolId === 'star' ? 5 : 6;
          if (activeToolId === 'star' || activeToolId === 'complex-star') setPreviewShape(createStarShape({ x: cx, y: cy }, radius, radius * 0.4, sides, activeLayerId, strokeColor, fillColor, strokeWidth));
          else setPreviewShape(createPolygonShape({ x: cx, y: cy }, radius, sides, activeLayerId, strokeColor, fillColor, strokeWidth));
        } else if (activeToolId === 'line') setPreviewShape(createLineShape(start, pt, activeLayerId, strokeColor, strokeWidth));
      }
      return;
    }

    // Hover: check resize + rotation handles
    if (selectedIds.length === 1) {
      const shape = shapes.find((s) => s.id === selectedIds[0]);
      if (shape) {
        if (hitTestRotationHandle(pt.x, pt.y, shape, zoom)) { setActiveHandle(null); setHoveringRotationHandle(true); return; }
        const handle = hitTestHandle(pt.x, pt.y, shape, zoom);
        setActiveHandle(handle); setHoveringRotationHandle(false);
        return;
      }
    }
    setActiveHandle(null);
    setHoveringRotationHandle(false);
  }, [dragState, activeToolId, shapes, selectedIds, zoom, activeLayerId, strokeColor, fillColor, strokeWidth, isPenTool,
      setCursor, setPan, startDrag, updateDrag, setPreviewShape, screenToCanvas, commitPen]);

  // ── Mouse Up ─────────────────────────────────────────────────────────────
  const onMouseUp = useCallback((e: React.MouseEvent) => {
    const pt = toCanvas(e);

    if (dragState?.type === 'pan') { endDrag(); return; }
    if (dragState?.type === 'move' || dragState?.type === 'resize' || dragState?.type === 'rotate') { endDrag(); return; }

    // Pen tool: finalize handle drag or node drag or segment bend
    if (isPenTool && penRef.current.active) {
      const pen = penRef.current;

      if (pen.nodeDragIndex >= 0) {
        commitPen({ ...pen, nodeDragIndex: -1 });
        return;
      }

      if (pen.bendSegmentIndex >= 0) {
        const smoothed = pen.autoSmooth ? autoSmoothPath(pen.points) : pen.points;
        commitPen({ ...pen, points: smoothed, bendSegmentIndex: -1, bendT: 0 });
        return;
      }

      if (pen.isDragging) {
        const idx = pen.draggingIndex;
        if (idx >= 0 && idx < pen.points.length) {
          const seg = pen.points[idx]!;
          const d = Math.hypot(pt.x - seg.anchor.x, pt.y - seg.anchor.y);
          if (d < 2 / zoom) {
            const segs = [...pen.points];
            segs[idx] = { ...segs[idx]!, handleIn: null, handleOut: null };
            commitPen({ ...pen, points: segs, isDragging: false, ghostPath: [] });
            return;
          }
        }
        commitPen({ ...pen, isDragging: false, ghostPath: [] });
        return;
      }
    }

    // Marquee end
    if (dragState?.type === 'marquee') {
      const marquee = useCanvasStore.getState().marqueeRect;
      if (marquee && marquee.w > 2 && marquee.h > 2) {
        const hits: string[] = [];
        for (const shape of shapes) {
          if (shape.x < marquee.x + marquee.w && shape.x + shape.width > marquee.x &&
              shape.y < marquee.y + marquee.h && shape.y + shape.height > marquee.y) hits.push(shape.id);
        }
        if (hits.length > 0) selectShapes(hits);
      }
      useCanvasStore.setState({ marqueeRect: null });
      endDrag();
      return;
    }

    // Draw end
    if (dragState?.type === 'draw') {
      const start = dragState.startMouse;
      const w = Math.abs(pt.x - start.x), h = Math.abs(pt.y - start.y);
      if (w > 2 || h > 2) {
        let shape: CanvasShape | null = null;
        if (activeToolId === 'rect' || activeToolId === '3point-rect') shape = createRectShape(start, pt, activeLayerId, strokeColor, fillColor, strokeWidth);
        else if (activeToolId === 'ellipse' || activeToolId === '3point-ellipse') shape = createEllipseShape(start, pt, activeLayerId, strokeColor, fillColor, strokeWidth);
        else if (activeToolId === 'polygon' || activeToolId === 'star' || activeToolId === 'complex-star') {
          const cx = (start.x + pt.x) / 2, cy = (start.y + pt.y) / 2, radius = Math.min(w, h) / 2;
          const sides = activeToolId === 'star' ? 5 : 6;
          if (activeToolId === 'star' || activeToolId === 'complex-star') shape = createStarShape({ x: cx, y: cy }, radius, radius * 0.4, sides, activeLayerId, strokeColor, fillColor, strokeWidth);
          else shape = createPolygonShape({ x: cx, y: cy }, radius, sides, activeLayerId, strokeColor, fillColor, strokeWidth);
        } else if (activeToolId === 'line') shape = createLineShape(start, pt, activeLayerId, strokeColor, strokeWidth);
        if (shape) { addShape(shape); selectShape(shape.id); }
      }
      setPreviewShape(null);
      endDrag();
      return;
    }
  }, [dragState, activeToolId, activeLayerId, strokeColor, fillColor, strokeWidth, zoom, isPenTool, shapes,
      toCanvas, addShape, selectShape, selectShapes, setPreviewShape, endDrag, commitPen]);

  // Double-click to finish pen (close)
  const onDoubleClick = useCallback(() => {
    if (penRef.current.active) {
      const pen = penRef.current;
      if (pen.points.length >= 2) {
        const closedPts = pen.autoSmooth ? autoSmoothPath(pen.points) : pen.points;
        const shape = createPathShape(closedPts, true, activeLayerId, strokeColor, fillColor, strokeWidth);
        pushUndo(); addShape(shape); selectShape(shape.id);
      }
      commitPen(createPenToolState());
    }
  }, [activeLayerId, strokeColor, fillColor, strokeWidth, pushUndo, addShape, selectShape, commitPen]);

  // ── Render helpers ─────────────────────────────────────────────────────────
  const artboardStyle: React.CSSProperties = {
    width: artboardW, height: artboardH, background: '#ffffff',
    boxShadow: '0 0 0 1px rgba(0,0,0,0.06), 0 4px 24px rgba(0,0,0,0.3), 0 12px 48px rgba(0,0,0,0.15)',
    borderRadius: 1, position: 'absolute', left: '50%', top: '50%',
    transform: `translate(-50%, -50%) translate(${panX}px, ${panY}px) scale(${zoom})`,
    transformOrigin: 'center center',
  };

  const renderShape = (shape: CanvasShape, isPreview = false) => {
    const isSel = !isPreview && selectedIds.includes(shape.id);
    const sk = isSel ? '#1f8a6d' : shape.stroke;
    const sw = isSel ? Math.max(shape.strokeWidth, 1.5) : shape.strokeWidth;
    const opacity = isPreview ? 0.5 : shape.opacity;
    const key = isPreview ? `preview-${shape.id}` : shape.id;
    const cx = shape.x + shape.width / 2;
    const cy = shape.y + shape.height / 2;
    const rotDeg = (shape.rotation * 180) / Math.PI;
    const transform = shape.rotation !== 0 ? `rotate(${rotDeg} ${cx} ${cy})` : undefined;

    if (shape.type === 'group') {
      return (
        <g key={key} opacity={opacity} transform={transform}>
          {(shape.childShapes ?? []).map((child) => renderShape(child, isPreview))}
        </g>
      );
    }

    if (shape.type === 'rect') return <g key={key} opacity={opacity} transform={transform}><rect x={shape.x} y={shape.y} width={shape.width} height={shape.height} stroke={sk} fill={shape.fill} strokeWidth={sw} /></g>;
    if (shape.type === 'ellipse') return <g key={key} opacity={opacity} transform={transform}><ellipse cx={cx} cy={cy} rx={shape.width / 2} ry={shape.height / 2} stroke={sk} fill={shape.fill} strokeWidth={sw} /></g>;
    if (shape.type === 'line' && shape.points.length === 2) return <g key={key} opacity={opacity} transform={transform}><line x1={shape.points[0]!.x} y1={shape.points[0]!.y} x2={shape.points[1]!.x} y2={shape.points[1]!.y} stroke={sk} strokeWidth={sw} strokeLinecap="round" /></g>;
    if (shape.type === 'path') {
      const d = pathToSvgD(shape);
      const fillRule = shape.fillRule || 'evenodd';
      return (
        <g key={key} opacity={opacity} transform={transform}>
          <path d={d} stroke={sk} fill={shape.fill} fillRule={fillRule} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
        </g>
      );
    }
    if (shape.type === 'text') {
      const px = textShapeFontSizePx(shape);
      const anchor = shape.typography?.textAlign === 'center' ? 'middle' : shape.typography?.textAlign === 'right' ? 'end' : undefined;
      const baselineX = shape.typography?.textAlign === 'center' ? shape.x + shape.width / 2 : shape.typography?.textAlign === 'right' ? shape.x + shape.width : shape.x;
      return (
        <g key={key} opacity={opacity} transform={transform}>
          <text x={baselineX} y={shape.y + shape.height} fontSize={px} fontFamily={shape.fontFamily}
            letterSpacing={shape.typography ? shape.typography.letterSpacingMm * PX_PER_MM : undefined}
            textAnchor={anchor} fill={shape.fill}>{shape.text}</text>
        </g>
      );
    }
    if (shape.type === 'image' && shape.asset) {
      return <g key={key} opacity={opacity} transform={transform}><image href={shape.asset.dataUrl} x={shape.x} y={shape.y} width={shape.width} height={shape.height} preserveAspectRatio="none" /></g>;
    }
    return null;
  };

  const renderSelectionHandles = () => {
    if (selectedIds.length !== 1) return null;
    const shape = shapes.find((s) => s.id === selectedIds[0]);
    if (!shape) return null;
    const cx = shape.x + shape.width / 2;
    const rh = getRotationHandle(shape);
    const handles = [
      { id: 'nw', x: shape.x, y: shape.y }, { id: 'n', x: shape.x + shape.width / 2, y: shape.y },
      { id: 'ne', x: shape.x + shape.width, y: shape.y }, { id: 'e', x: shape.x + shape.width, y: shape.y + shape.height / 2 },
      { id: 'se', x: shape.x + shape.width, y: shape.y + shape.height }, { id: 's', x: shape.x + shape.width / 2, y: shape.y + shape.height },
      { id: 'sw', x: shape.x, y: shape.y + shape.height }, { id: 'w', x: shape.x, y: shape.y + shape.height / 2 },
    ];
    return (
      <g>
        <rect x={shape.x} y={shape.y} width={shape.width} height={shape.height} fill="none" stroke="#1f8a6d" strokeWidth={1 / zoom} strokeDasharray={`${4 / zoom} ${3 / zoom}`} pointerEvents="none" />
        <line x1={cx} y1={shape.y} x2={rh.x} y2={rh.y} stroke="#1f8a6d" strokeWidth={1 / zoom} opacity={0.5} pointerEvents="none" />
        <circle cx={rh.x} cy={rh.y} r={4 / zoom} fill="#1f8a6d" stroke="#fff" strokeWidth={1.5 / zoom} style={{ cursor: 'crosshair' }} />
        {handles.map((h) => <rect key={h.id} x={h.x - 3 / zoom} y={h.y - 3 / zoom} width={6 / zoom} height={6 / zoom} fill="#fff" stroke="#1f8a6d" strokeWidth={1.5 / zoom} style={{ cursor: `${h.id}-resize` }} />)}
      </g>
    );
  };

  // ── Render ──────────────────────────────────────────────────────────────
  const pen = penRef.current;

  const getCursorClass = (): string | undefined => {
    if (dragState?.type === 'pan') return 'grabbing';
    if (isPenTool && penRef.current.active) {
      if (penCursorIndicator === 'circle') return 'ps-cursor-close';
      if (penCursorIndicator === 'slash') return 'ps-cursor-edit';
      return 'ps-cursor-crosshair';
    }
    if (isAnchorEditTool) return 'ps-cursor-node';
    if (isPenTool) return 'ps-cursor-crosshair';
    if (activeToolId === 'pick') return undefined;
    if (activeToolId === 'zoom') return 'ps-cursor-zoom';
    return undefined;
  };

  return (
    <div ref={containerRef} className={`ps-canvas-inner${getCursorClass() ? ` ${getCursorClass()}` : ''}`}
      style={{ position: 'absolute', inset: 0, cursor: dragState?.type === 'pan' ? 'grabbing' : undefined }}
      onMouseDown={onMouseDown} onMouseMove={onMouseMove} onMouseUp={onMouseUp}
      onMouseLeave={() => { if (dragState?.type === 'pan') endDrag(); }}
      onDoubleClick={onDoubleClick}
    >
      <div className="ps-canvas-grid" />
      <div className="ps-canvas-grid-major" />
      <div style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
        <div style={artboardStyle}>
          <svg ref={svgRef} width={artboardW} height={artboardH} style={{ display: 'block' }}>
            {shapes.filter((s) => layers.find((l) => l.id === s.layerId)?.visible !== false).map((shape) => renderShape(shape))}
            {previewShape && renderShape(previewShape, true)}
            {renderSelectionHandles()}
            {marqueeRect && (
              <rect x={marqueeRect.x} y={marqueeRect.y} width={marqueeRect.w} height={marqueeRect.h}
                fill="rgba(31,138,109,0.08)" stroke="#1f8a6d" strokeWidth={1 / zoom} strokeDasharray={`${4 / zoom} ${3 / zoom}`} />
            )}
            {pen.active && (
              <PenOverlay pen={pen} zoom={zoom} />
            )}
            {showRegistrationMarks && regMarksPolylines.length > 0 && (
              <g aria-label="Registration marks preview" fill="none" stroke="#f59e0b" strokeWidth={1.2 / zoom} pointerEvents="none" strokeDasharray={`${3 / zoom} ${2 / zoom}`}>
                {regMarksPolylines.map((poly, index) => (
                  <polyline key={index} points={poly.map((p) => `${p.x},${p.y}`).join(' ')} />
                ))}
              </g>
            )}
            {toolpathPreview && <ToolpathPreviewOverlay settings={toolpathPreview} />}
            {shapes.length === 0 && !pen.active && (
              <text x={artboardW / 2} y={artboardH / 2} textAnchor="middle" fill="rgba(0,0,0,0.15)" fontSize="14" fontFamily="Inter, sans-serif">
                Select a tool and draw on the canvas
              </text>
            )}
          </svg>
        </div>
      </div>
      <TextEditorOverlay
        canvasRect={containerRef.current?.getBoundingClientRect() ?? null}
        zoom={zoom}
        panX={panX}
        panY={panY}
        artboardW={artboardW}
        artboardH={artboardH}
      />
    </div>
  );
}
