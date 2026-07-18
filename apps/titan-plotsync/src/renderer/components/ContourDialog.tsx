// ─────────────────────────────────────────────────────────────────────────────
// PlotSync Design Studio — Contour Dialog
// Replaces browser prompt() for contour distance with an inline panel.
// Shows a small floating panel near the properties bar when contour tool
// is active.
// ─────────────────────────────────────────────────────────────────────────────

import React, { useRef, useEffect, useCallback } from 'react';
import { useCanvasStore } from '../store/canvas-store.js';

interface Props {
  visible: boolean;
  onClose: () => void;
}

export const ContourDialog: React.FC<Props> = ({ visible, onClose }) => {
  const activeToolId = useCanvasStore((s) => s.activeToolId);
  const applyContour = useCanvasStore((s) => s.applyContour);
  const selectedIds = useCanvasStore((s) => s.selectedIds);

  const [distance, setDistance] = React.useState('5');
  const inputRef = useRef<HTMLInputElement>(null);

  const show = visible && activeToolId === 'contour' && selectedIds.length === 1;

  useEffect(() => {
    if (show && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [show]);

  const apply = useCallback(() => {
    const d = parseFloat(distance);
    if (isNaN(d) || d === 0) return;
    applyContour(d);
    onClose();
  }, [distance, applyContour, onClose]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Enter') apply();
    if (e.key === 'Escape') onClose();
  }, [apply, onClose]);

  if (!show) return null;

  return (
    <div
      style={{
        position: 'absolute',
        top: 72,
        right: 280,
        zIndex: 100,
        background: 'rgba(10, 12, 18, 0.92)',
        border: '1px solid rgba(16, 185, 129, 0.4)',
        borderRadius: 8,
        padding: '10px 14px',
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        backdropFilter: 'blur(12px)',
        boxShadow: '0 4px 24px rgba(0,0,0,0.4)',
      }}
    >
      <span style={{ color: '#a1a1aa', fontSize: 12, whiteSpace: 'nowrap' }}>Contour offset</span>
      <input
        ref={inputRef}
        type="number"
        value={distance}
        onChange={(e) => setDistance(e.target.value)}
        onKeyDown={handleKeyDown}
        style={{
          width: 64,
          padding: '4px 6px',
          fontSize: 13,
          fontFamily: 'var(--font-sans, Inter, sans-serif)',
          color: '#e4e4e7',
          background: 'rgba(255,255,255,0.05)',
          border: '1px solid rgba(255,255,255,0.15)',
          borderRadius: 4,
          outline: 'none',
        }}
      />
      <span style={{ color: '#71717a', fontSize: 11 }}>px</span>
      <button
        onClick={apply}
        style={{
          padding: '4px 12px',
          fontSize: 12,
          fontFamily: 'var(--font-sans, Inter, sans-serif)',
          color: '#0a0c12',
          background: '#10b981',
          border: 'none',
          borderRadius: 4,
          cursor: 'pointer',
          fontWeight: 600,
        }}
      >
        Apply
      </button>
    </div>
  );
};
