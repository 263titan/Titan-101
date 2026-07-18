// ─────────────────────────────────────────────────────────────────────────────
// PlotSync Design Studio — Inline Text Editor
// Replaces browser prompt() with a contentEditable overlay on the canvas.
// Appears when user clicks with the text tool, allows typing, and commits
// on Enter or blur.
// ─────────────────────────────────────────────────────────────────────────────

import React, { useRef, useEffect, useCallback } from 'react';
import { useCanvasStore } from '../store/canvas-store.js';
import { createTextShape } from '../engine/canvas-operations.js';

interface Props {
  canvasRect: DOMRect | null;
  zoom: number;
  panX: number;
  panY: number;
  artboardW: number;
  artboardH: number;
}

export const TextEditorOverlay: React.FC<Props> = ({
  canvasRect, zoom, panX, panY, artboardW, artboardH,
}) => {
  const activeToolId = useCanvasStore((s) => s.activeToolId);
  const fillColor = useCanvasStore((s) => s.fillColor);
  const strokeColor = useCanvasStore((s) => s.strokeColor);
  const strokeWidth = useCanvasStore((s) => s.strokeWidth);
  const addShape = useCanvasStore((s) => s.addShape);
  const pushUndo = useCanvasStore((s) => s.pushUndo);
  const activeLayerId = useCanvasStore((s) => s.activeLayerId);

  const [editing, setEditing] = React.useState(false);
  const [pos, setPos] = React.useState({ x: 0, y: 0 });
  const [canvasPos, setCanvasPos] = React.useState({ x: 0, y: 0 });
  const ref = useRef<HTMLDivElement>(null);

  // Canvas click handler — start editing at click position
  const handleCanvasClick = useCallback((e: MouseEvent) => {
    if (activeToolId !== 'text') return;
    if (editing) return;
    if (!canvasRect) return;

    const sx = e.clientX;
    const sy = e.clientY;
    const vx = sx - canvasRect.left;
    const vy = sy - canvasRect.top;
    const viewW = canvasRect.width;
    const viewH = canvasRect.height;
    const cx = viewW / 2 + panX;
    const cy = viewH / 2 + panY;
    const canvasX = (vx - cx) / zoom + artboardW / 2;
    const canvasY = (vy - cy) / zoom + artboardH / 2;

    setPos({ x: sx - canvasRect.left, y: sy - canvasRect.top });
    setCanvasPos({ x: canvasX, y: canvasY });
    setEditing(true);
  }, [activeToolId, editing, canvasRect, zoom, panX, panY, artboardW, artboardH]);

  useEffect(() => {
    const el = ref.current?.closest('.ps-canvas-inner') ?? document.querySelector('.ps-canvas-inner');
    if (!el) return;
    el.addEventListener('click', handleCanvasClick as EventListener);
    return () => el.removeEventListener('click', handleCanvasClick as EventListener);
  }, [handleCanvasClick]);

  // Focus the editor when it appears
  useEffect(() => {
    if (editing && ref.current) {
      ref.current.focus();
      // Place cursor at end
      const range = document.createRange();
      const sel = window.getSelection();
      range.selectNodeContents(ref.current);
      range.collapse(false);
      sel?.removeAllRanges();
      sel?.addRange(range);
    }
  }, [editing]);

  const commit = useCallback(() => {
    if (!ref.current) return;
    const text = ref.current.innerText.trim();
    if (text.length > 0) {
      pushUndo();
      const shape = createTextShape(
        { x: canvasPos.x, y: canvasPos.y }, text,
        activeLayerId, strokeColor, fillColor, 16, 'Inter, sans-serif',
      );
      addShape(shape);
    }
    setEditing(false);
    ref.current.innerText = '';
  }, [canvasPos, fillColor, strokeColor, strokeWidth, activeLayerId, addShape, pushUndo]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      commit();
    }
    if (e.key === 'Escape') {
      setEditing(false);
      if (ref.current) ref.current.innerText = '';
    }
  }, [commit]);

  if (!editing || activeToolId !== 'text') return null;

  return (
    <div
      style={{
        position: 'absolute',
        left: pos.x,
        top: pos.y,
        zIndex: 50,
        pointerEvents: 'auto',
      }}
    >
      <div
        ref={ref}
        contentEditable
        suppressContentEditableWarning
        onKeyDown={handleKeyDown}
        onBlur={commit}
        style={{
          minWidth: 60,
          minHeight: 24,
          padding: '2px 4px',
          fontSize: 16,
          fontFamily: 'Inter, sans-serif',
          color: fillColor !== 'transparent' ? fillColor : strokeColor,
          background: 'rgba(10, 12, 18, 0.6)',
          border: '1px solid rgba(16, 185, 129, 0.5)',
          borderRadius: 4,
          outline: 'none',
          whiteSpace: 'pre-wrap',
          lineHeight: 1.3,
        }}
      />
    </div>
  );
};
