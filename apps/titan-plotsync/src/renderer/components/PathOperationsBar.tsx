// ─────────────────────────────────────────────────────────────────────────────
// PlotSync Design Studio — Vector Path Operations Bar
// Quick-access vector action bar for Combine, Weld, Intersect, Trim,
// Simplify, Front Minus Back, and Back Minus Front.
// ─────────────────────────────────────────────────────────────────────────────

import React from 'react';
import { useCanvasStore } from '../store/canvas-store.js';
import type { BooleanOp } from '../engine/path-ops-engine.js';

export function PathOperationsBar() {
  const selectedIds = useCanvasStore((s) => s.selectedIds);
  const applyPathOp = useCanvasStore((s) => s.applyPathOp);
  const simplifySelectedPaths = useCanvasStore((s) => s.simplifySelectedPaths);

  if (selectedIds.length === 0) return null;

  const isMultiSelection = selectedIds.length >= 2;

  return (
    <div
      className="ps-path-ops-bar"
      style={{
        position: 'absolute',
        bottom: 20,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 50,
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        background: 'rgba(15, 23, 42, 0.92)',
        backdropFilter: 'blur(12px)',
        border: '1px solid rgba(255, 255, 255, 0.12)',
        borderRadius: 8,
        padding: '5px 8px',
        boxShadow: '0 8px 24px rgba(0, 0, 0, 0.4), 0 2px 6px rgba(0, 0, 0, 0.2)',
        color: '#e2e8f0',
        fontSize: 12,
        userSelect: 'none',
      }}
      aria-label="Path Operations"
    >
      {/* Simplify (Works on 1 or more shapes) */}
      <button
        type="button"
        onClick={() => simplifySelectedPaths(0.5)}
        className="ps-path-op-btn"
        title="Simplify Path Nodes (Reduce node bloat for smooth cutter motion)"
        style={btnStyle}
      >
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
          <path d="M4 14h8M4 2h8M8 5v6M5 8h6" strokeLinecap="round" />
        </svg>
        <span>Simplify</span>
      </button>

      {isMultiSelection && (
        <>
          <div style={{ width: 1, height: 18, background: 'rgba(255, 255, 255, 0.15)', margin: '0 2px' }} />

          {/* Combine */}
          <button
            type="button"
            onClick={() => applyPathOp('combine')}
            className="ps-path-op-btn"
            title="Combine (Compound path with cutouts / evenodd fill)"
            style={btnStyle}
          >
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
              <rect x="2" y="2" width="8" height="8" rx="1" />
              <rect x="6" y="6" width="8" height="8" rx="1" strokeDasharray="2 1.5" />
            </svg>
            <span>Combine</span>
          </button>

          {/* Weld / Union */}
          <button
            type="button"
            onClick={() => applyPathOp('weld')}
            className="ps-path-op-btn"
            title="Weld (Merge overlapping perimeters into one outline)"
            style={btnStyle}
          >
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M6 2H2v8h4v4h8V6h-4V2H6z" />
            </svg>
            <span>Weld</span>
          </button>

          {/* Intersect */}
          <button
            type="button"
            onClick={() => applyPathOp('intersect')}
            className="ps-path-op-btn"
            title="Intersect (Retain only overlapping geometry)"
            style={btnStyle}
          >
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
              <rect x="2" y="2" width="7" height="7" opacity="0.4" />
              <rect x="7" y="7" width="7" height="7" opacity="0.4" />
              <rect x="5" y="5" width="6" height="6" fill="currentColor" fillOpacity="0.3" />
            </svg>
            <span>Intersect</span>
          </button>

          {/* Trim */}
          <button
            type="button"
            onClick={() => applyPathOp('trim')}
            className="ps-path-op-btn"
            title="Trim (Cut top shape footprint out of bottom shape)"
            style={btnStyle}
          >
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
              <circle cx="5" cy="5" r="3" />
              <circle cx="11" cy="5" r="3" />
              <path d="M7 7l4 7M9 7l-4 7" strokeLinecap="round" />
            </svg>
            <span>Trim</span>
          </button>

          <div style={{ width: 1, height: 18, background: 'rgba(255, 255, 255, 0.15)', margin: '0 2px' }} />

          {/* Front Minus Back */}
          <button
            type="button"
            onClick={() => applyPathOp('frontMinusBack')}
            className="ps-path-op-btn"
            title="Front Minus Back (Subtract bottom shape from top shape)"
            style={btnStyle}
          >
            <span style={{ fontSize: 11, fontWeight: 600 }}>Front − Back</span>
          </button>

          {/* Back Minus Front */}
          <button
            type="button"
            onClick={() => applyPathOp('backMinusFront')}
            className="ps-path-op-btn"
            title="Back Minus Front (Subtract top shape from bottom shape)"
            style={btnStyle}
          >
            <span style={{ fontSize: 11, fontWeight: 600 }}>Back − Front</span>
          </button>
        </>
      )}
    </div>
  );
}

const btnStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 5,
  background: 'rgba(255, 255, 255, 0.06)',
  border: '1px solid rgba(255, 255, 255, 0.08)',
  color: '#cbd5e1',
  borderRadius: 5,
  padding: '4px 8px',
  cursor: 'pointer',
  transition: 'all 0.15s ease',
  fontSize: 11,
  fontWeight: 500,
};
