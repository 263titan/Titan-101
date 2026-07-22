import { useRef, useEffect, useCallback, useState } from 'react';
import { useArtworkStore, type CanvasTool } from '../store/artwork-store.js';
import { useCanvasStore } from '../store/canvas-store.js';
import { CanvasMathEngine, type ArtworkObject } from '../utils/canvasMath.js';
import { ContextMenu } from './ContextMenu.js';

export function SceneOverlay() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const {
    objects, selection, tool, setTool,
    selectOnly, clearSelection, moveObject,
    updateObject, duplicateSelection, deleteSelection,
    bringToFront, sendToBack, rotateObject90, flipHorizontal,
    centerOnMedia, undo, redo,
  } = useArtworkStore();
  const { zoom, panX, panY, mediaW, mediaH } = useCanvasStore();
  const [dragging, setDragging] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [dragObjStart, setDragObjStart] = useState({ x: 0, y: 0 });
  const [resizing, setResizing] = useState(false);
  const [resizeHandle, setResizeHandle] = useState<string | null>(null);
  const [resizeStartSheet, setResizeStartSheet] = useState({ x: 0, y: 0 });
  const [resizeOrigObj, setResizeOrigObj] = useState<ArtworkObject | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; targetId: string | null } | null>(null);

  const vp = { panX, panY, zoom };

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (w <= 0 || h <= 0) return;
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    const sorted = [...objects].sort((a, b) => a.zIndex - b.zIndex);

    for (const obj of sorted) {
      const sw = obj.width * Math.abs(obj.scaleX) * CanvasMathEngine.MM_TO_PX * zoom;
      const sh = obj.height * Math.abs(obj.scaleY) * CanvasMathEngine.MM_TO_PX * zoom;
      const cx = (obj.x + (obj.width * Math.abs(obj.scaleX)) / 2) * CanvasMathEngine.MM_TO_PX * zoom + panX;
      const cy = (obj.y + (obj.height * Math.abs(obj.scaleY)) / 2) * CanvasMathEngine.MM_TO_PX * zoom + panY;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((obj.rotationDeg * Math.PI) / 180);

      ctx.fillStyle = 'rgba(0,173,128,0.06)';
      ctx.fillRect(-sw / 2, -sh / 2, sw, sh);
      ctx.strokeStyle = 'rgba(0,173,128,0.25)';
      ctx.lineWidth = 1;
      ctx.strokeRect(-sw / 2, -sh / 2, sw, sh);

      ctx.fillStyle = 'rgba(157,175,181,0.6)';
      ctx.font = `${Math.max(9, Math.min(12, sw / 15))}px monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const label = obj.label || obj.filePath.split(/[/\\]/).pop() || 'artwork';
      const maxChars = Math.floor(sw / 7);
      const displayLabel = label.length > maxChars ? label.slice(0, maxChars - 1) + '…' : label;
      ctx.fillText(displayLabel, 0, 0);

      const isSelected = selection.includes(obj.id);
      if (isSelected) {
        ctx.strokeStyle = '#00ad80';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 3]);
        ctx.strokeRect(-sw / 2 - 2, -sh / 2 - 2, sw + 4, sh + 4);
        ctx.setLineDash([]);

        const handleSize = 8;
        const handles = [
          { name: 'nw', hx: -sw / 2, hy: -sh / 2 },
          { name: 'n',  hx: 0,       hy: -sh / 2 },
          { name: 'ne', hx: sw / 2,  hy: -sh / 2 },
          { name: 'e',  hx: sw / 2,  hy: 0 },
          { name: 'se', hx: sw / 2,  hy: sh / 2 },
          { name: 's',  hx: 0,       hy: sh / 2 },
          { name: 'sw', hx: -sw / 2, hy: sh / 2 },
          { name: 'w',  hx: -sw / 2, hy: 0 },
        ];

        const cursors: Record<string, string> = {
          nw: 'nwse-resize', n: 'ns-resize', ne: 'nesw-resize', e: 'ew-resize',
          se: 'nwse-resize', s: 'ns-resize', sw: 'nesw-resize', w: 'ew-resize',
        };

        for (const h of handles) {
          ctx.fillStyle = '#00ad80';
          ctx.fillRect(h.hx - handleSize / 2, h.hy - handleSize / 2, handleSize, handleSize);
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1;
          ctx.strokeRect(h.hx - handleSize / 2, h.hy - handleSize / 2, handleSize, handleSize);
        }
      }

      ctx.restore();
    }

    ctx.restore();
  }, [objects, selection, zoom, panX, panY, mediaW, mediaH]);

  useEffect(() => {
    let id: number;
    const loop = () => { draw(); id = requestAnimationFrame(loop); };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, [draw]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const ctrl = e.ctrlKey || e.metaKey;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        deleteSelection();
      } else if (ctrl && e.key === 'z') {
        e.preventDefault();
        undo();
      } else if (ctrl && e.key === 'y') {
        e.preventDefault();
        redo();
      } else if (ctrl && e.key === 'd') {
        e.preventDefault();
        duplicateSelection();
      } else if (ctrl && e.key === ']') {
        e.preventDefault();
        if (selection.length > 0) bringToFront(selection[selection.length - 1]);
      } else if (ctrl && e.key === '[') {
        e.preventDefault();
        if (selection.length > 0) sendToBack(selection[selection.length - 1]);
      } else if (ctrl && e.key === 'r') {
        e.preventDefault();
        if (selection.length > 0) rotateObject90(selection[selection.length - 1]);
      } else if (e.key === '1') {
        setTool('select');
      } else if (e.key === '2') {
        setTool('pan');
      } else if (e.key === ' ') {
        e.preventDefault();
        setTool(tool === 'pan' ? 'select' : 'pan');
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [selection, deleteSelection, undo, redo, duplicateSelection, bringToFront, sendToBack, rotateObject90, setTool, tool]);

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    if (e.button === 2) return;
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const screenPt = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    const sheetPt = CanvasMathEngine.screenToSheet(screenPt, vp);

    if (tool === 'pan' || e.button === 1) {
      return;
    }

    if (tool === 'select') {
      if (selection.length > 0) {
        const selectedObj = objects.find((o) => o.id === selection[selection.length - 1]);
        if (selectedObj) {
          const handle = CanvasMathEngine.getScaleHandle(sheetPt, selectedObj);
          if (handle) {
            setResizing(true);
            setResizeHandle(handle);
            setResizeStartSheet(sheetPt);
            setResizeOrigObj({ ...selectedObj });
            e.preventDefault();
            return;
          }
        }
      }

      const hit = CanvasMathEngine.hitTest(sheetPt, objects);
      if (hit) {
        selectOnly(hit.id);
        setDragging(true);
        setDragId(hit.id);
        setDragStart(sheetPt);
        setDragObjStart({ x: hit.x, y: hit.y });
      } else {
        clearSelection();
      }
    }
  }, [tool, objects, selection, vp, selectOnly, clearSelection]);

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const screenPt = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    const sheetPt = CanvasMathEngine.screenToSheet(screenPt, vp);

    if (dragging && dragId) {
      const dx = sheetPt.x - dragStart.x;
      const dy = sheetPt.y - dragStart.y;
      updateObject(dragId, { x: dragObjStart.x + dx, y: dragObjStart.y + dy });
    }

    if (resizing && resizeHandle && resizeOrigObj) {
      const origW = resizeOrigObj.width * Math.abs(resizeOrigObj.scaleX);
      const origH = resizeOrigObj.height * Math.abs(resizeOrigObj.scaleY);
      const anchor = CanvasMathEngine.getAnchorPoint(resizeOrigObj, resizeHandle);
      const dx = sheetPt.x - anchor.x;
      const dy = sheetPt.y - anchor.y;
      const angle = (resizeOrigObj.rotationDeg * Math.PI) / 180;
      const cos = Math.cos(-angle);
      const sin = Math.sin(-angle);
      const localDx = dx * cos - dy * sin;
      const localDy = dx * sin + dy * cos;

      let newW = Math.max(5, Math.abs(localDx));
      let newH = Math.max(5, Math.abs(localDy));

      if (e.shiftKey) {
        const ratio = origW / origH;
        if (newW / newH > ratio) newW = newH * ratio;
        else newH = newW / ratio;
      }

      const scaleX = newW / resizeOrigObj.width;
      const scaleY = newH / resizeOrigObj.height;
      updateObject(resizeOrigObj.id, { scaleX, scaleY });
    }
  }, [dragging, dragId, dragStart, dragObjStart, resizing, resizeHandle, resizeOrigObj, vp, updateObject]);

  const handleMouseUp = useCallback(() => {
    setDragging(false);
    setDragId(null);
    setResizing(false);
    setResizeHandle(null);
    setResizeOrigObj(null);
  }, []);

  const handleContextMenu = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const screenPt = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    const sheetPt = CanvasMathEngine.screenToSheet(screenPt, vp);
    const hit = CanvasMathEngine.hitTest(sheetPt, objects);
    if (hit && !selection.includes(hit.id)) {
      selectOnly(hit.id);
    }
    setContextMenu({ x: e.clientX, y: e.clientY, targetId: hit?.id ?? null });
  }, [objects, selection, vp, selectOnly]);

  const getCursor = useCallback(() => {
    if (tool === 'pan') return 'grab';
    if (dragging) return 'grabbing';
    if (resizing) return 'nwse-resize';
    return 'default';
  }, [tool, dragging, resizing]);

  return (
    <>
      <canvas
        ref={canvasRef}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          cursor: getCursor(),
          zIndex: 10,
        }}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onContextMenu={handleContextMenu}
      />
      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          targetId={contextMenu.targetId}
          onClose={() => setContextMenu(null)}
        />
      )}
    </>
  );
}
