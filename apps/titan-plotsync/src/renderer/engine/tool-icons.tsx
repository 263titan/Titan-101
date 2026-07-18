// ─────────────────────────────────────────────────────────────────────────────
// PlotSync Design Studio — Tool Icons
// All icons keyed by registry icon/tool IDs. Driven by the tool-registry.
// ─────────────────────────────────────────────────────────────────────────────

import React from 'react';

type IconNode = React.ReactNode;

function icon(d: string, vp = '0 0 18 18'): IconNode {
  return (
    <svg viewBox={vp} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}

// ── Selection ────────────────────────────────────────────────────────────────

const PICK: IconNode = icon('M4 2l10 7.5-4.5.5L7 14.5z');
const FREEHAND_PICK: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 2c2 0 3 1 5 1s3-1 5-1c1 0 2 1 2 2s-1 3-2 4c-1 1-2 1-3 2s-1 3-2 3-1-2-2-3-2-1-3-2c-1-1-2-3-2-4s1-2 2-2z" />
  </svg>
);
const FREE_TRANSFORM: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <rect x="4" y="4" width="10" height="10" rx="0.5" />
    <path d="M2 2l2 2M16 2l-2 2M2 16l2-2M16 16l-2-2" />
    <circle cx="4" cy="4" r="1.2" fill="currentColor" />
    <circle cx="14" cy="4" r="1.2" fill="currentColor" />
    <circle cx="4" cy="14" r="1.2" fill="currentColor" />
    <circle cx="14" cy="14" r="1.2" fill="currentColor" />
  </svg>
);

// ── Shape Edit ───────────────────────────────────────────────────────────────

const SHAPE_EDIT: IconNode = icon('M3 15l2-6L13.5 3.5a1 1 0 011.4 0l.6.6a1 1 0 010 1.4L7 13l-6 2z M11 6l2 2');
const SMOOTH: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 14c2-6 4-6 6-2s4 2 6-4" />
  </svg>
);
const SMEAR: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 14c2-4 4-8 6-8s3 4 6 2" />
    <path d="M7 3v3M11 2v4" />
  </svg>
);
const TWIRL: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <path d="M9 3c3 0 5 2 5 4.5S12 12 9 12s-4.5-1-4.5-3S6 3 9 3z" />
    <path d="M9 7v5" />
  </svg>
);
const ATTRACT: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="9" cy="9" r="6" />
    <circle cx="9" cy="9" r="2" />
    <path d="M9 3v-1M9 16v-1M3 9H2M16 9h-1" />
  </svg>
);
const REPEL: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="9" cy="9" r="6" />
    <circle cx="9" cy="9" r="2" />
    <path d="M5 5l-1-1M13 5l1-1M5 13l-1 1M13 13l1 1" />
  </svg>
);
const ROUGHEN: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <path d="M2 14l1-3 2 1 1-2 2 2 1-3 2 1 1-2 2 3 1-2" />
  </svg>
);

// ── Crop ─────────────────────────────────────────────────────────────────────

const CROP: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 2v11h11M2 5h11v11" />
  </svg>
);
const KNIFE: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 15L15 3" />
    <path d="M10 3h5v5" />
  </svg>
);
const ERASER: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <path d="M8 16h7M3 12l5 5 8-8-5-5z" />
    <path d="M3 12l5 5" />
  </svg>
);
const VIRTUAL_SEGMENT_DELETE: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 9h12M9 3v12" />
    <path d="M5 5l8 8M13 5l-8 8" />
    <circle cx="9" cy="9" r="1.5" fill="currentColor" />
  </svg>
);

// ── Draw ─────────────────────────────────────────────────────────────────────

const PEN: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    {/* Bezier curve */}
    <path d="M3 15C6 9 12 9 15 3" />
    {/* Anchor points */}
    <rect x="1.5" y="13.5" width="3" height="3" rx="0.5" fill="currentColor" stroke="none" />
    <rect x="13.5" y="1.5" width="3" height="3" rx="0.5" fill="currentColor" stroke="none" />
    {/* Handle lines (dashed) */}
    <path d="M3 15V8" strokeDasharray="1.5 1.5" opacity="0.45" />
    <path d="M15 3v7" strokeDasharray="1.5 1.5" opacity="0.45" />
    {/* Handle endpoints */}
    <circle cx="3" cy="8" r="1.2" fill="currentColor" opacity="0.7" />
    <circle cx="15" cy="10" r="1.2" fill="currentColor" opacity="0.7" />
  </svg>
);
const ADD_ANCHOR: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    {/* Path segment */}
    <path d="M3 14C6 8 12 8 15 4" />
    {/* Existing anchors */}
    <rect x="1.5" y="12.5" width="3" height="3" rx="0.5" fill="currentColor" stroke="none" />
    <rect x="13.5" y="2.5" width="3" height="3" rx="0.5" fill="currentColor" stroke="none" />
    {/* Plus sign for "add" */}
    <line x1="9" y1="5.5" x2="9" y2="11.5" strokeWidth="1.5" />
    <line x1="6" y1="8.5" x2="12" y2="8.5" strokeWidth="1.5" />
  </svg>
);
const DELETE_ANCHOR: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    {/* Path segment */}
    <path d="M3 14C6 8 12 8 15 4" />
    {/* Existing anchors */}
    <rect x="1.5" y="12.5" width="3" height="3" rx="0.5" fill="currentColor" stroke="none" />
    <rect x="13.5" y="2.5" width="3" height="3" rx="0.5" fill="currentColor" stroke="none" />
    {/* Minus sign for "delete" */}
    <line x1="6" y1="8.5" x2="12" y2="8.5" strokeWidth="1.5" />
  </svg>
);
const CONVERT_ANCHOR: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    {/* Smooth curve with sharp corner conversion */}
    <path d="M3 15C7 5 11 5 15 15" />
    {/* Anchor points */}
    <rect x="1.5" y="13.5" width="3" height="3" rx="0.5" fill="currentColor" stroke="none" />
    <rect x="13.5" y="13.5" width="3" height="3" rx="0.5" fill="currentColor" stroke="none" />
    {/* Bend/convert caret indicator at top */}
    <path d="M7.5 3L9 1.5L10.5 3" strokeWidth="1.5" />
    <line x1="9" y1="3" x2="9" y2="7" strokeDasharray="1.5 1.5" opacity="0.5" />
  </svg>
);
const BEZIER: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 15c3-6 5-12 12-12" />
    <circle cx="3" cy="15" r="1.5" fill="currentColor" />
    <circle cx="15" cy="3" r="1.5" fill="currentColor" />
    <path d="M3 15V9M15 3v6" strokeDasharray="2 2" opacity="0.5" />
  </svg>
);
const B_SPLINE: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 14c2-4 4-10 6-10s4 6 6 2" />
    <circle cx="3" cy="14" r="1" fill="currentColor" />
    <circle cx="9" cy="4" r="1" fill="currentColor" />
    <circle cx="15" cy="6" r="1" fill="currentColor" />
  </svg>
);
const POLYLINE: IconNode = icon('M3 14l3-4 3 3 3-6 3 4');
const THREE_POINT_CURVE: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 14c3-8 12-8 12 0" />
    <circle cx="3" cy="14" r="1" fill="currentColor" />
    <circle cx="9" cy="4" r="1" fill="currentColor" />
    <circle cx="15" cy="14" r="1" fill="currentColor" />
  </svg>
);
const LINE: IconNode = icon('M4 14L14 4');

// ── Rectangle ────────────────────────────────────────────────────────────────

const RECT: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="4" width="12" height="10" rx="1" />
  </svg>
);
const THREE_POINT_RECT: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 13l10-8" />
    <rect x="2" y="4.5" width="12" height="8" rx="0.5" transform="rotate(-10 8 9)" />
  </svg>
);

// ── Ellipse ──────────────────────────────────────────────────────────────────

const ELLIPSE: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
    <ellipse cx="9" cy="9" rx="6" ry="5" />
  </svg>
);
const THREE_POINT_ELLIPSE: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 14h12" />
    <ellipse cx="9" cy="8" rx="5" ry="5.5" />
  </svg>
);

// ── Polygon ──────────────────────────────────────────────────────────────────

const POLYGON: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <path d="M9 2l6 4.5v7L9 18 3 13.5v-7z" />
  </svg>
);
const STAR: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <path d="M9 2l2 5h5l-4 3.5 1.5 5L9 12.5 4.5 15.5 6 10.5 2 7h5z" />
  </svg>
);
const COMPLEX_STAR: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M9 1l2.5 5.5L17 7l-4 4 1 5.5L9 13l-5 3.5 1-5.5-4-4 5.5-.5z" />
    <path d="M6 6l6 6M12 6l-6 6" opacity="0.5" />
  </svg>
);
const GRAPH_PAPER: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="2" y="2" width="14" height="14" rx="1" />
    <path d="M2 7h14M2 12h14M7 2v14M12 2v14" />
  </svg>
);
const SPIRAL: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <path d="M9 9c0-2 2-3 3-3s2 1 2 2-1 2-2 2-3-1-3-3 3-4 5-4 4 2 4 4-2 5-5 5-5-2-5-5 3-6 7-6" />
  </svg>
);

// ── Text ─────────────────────────────────────────────────────────────────────

const ARTISTIC_TEXT: IconNode = icon('M4 4h10M9 4v11M6 15h6');
const PARAGRAPH_TEXT: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="2" width="12" height="14" rx="1" />
    <path d="M6 6h6M6 9h4M6 12h5" />
  </svg>
);

// ── Connector ────────────────────────────────────────────────────────────────

const CONNECTOR: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 15L15 3" />
    <rect x="1" y="13" width="4" height="4" rx="0.5" fill="currentColor" fillOpacity="0.15" />
    <rect x="13" y="1" width="4" height="4" rx="0.5" fill="currentColor" fillOpacity="0.15" />
  </svg>
);
const RIGHT_ANGLE_CONNECTOR: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 15V9h12V3" />
    <rect x="1" y="13" width="4" height="4" rx="0.5" fill="currentColor" fillOpacity="0.15" />
    <rect x="13" y="1" width="4" height="4" rx="0.5" fill="currentColor" fillOpacity="0.15" />
  </svg>
);

// ── Dimension ────────────────────────────────────────────────────────────────

const DIMENSION: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 14L14 3" />
    <path d="M2 13v2h2M14 2h2v2" />
    <path d="M7.5 10.5l3-3" />
  </svg>
);
const ANGULAR_DIMENSION: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 14L14 4" />
    <path d="M4 14c0-4 4-8 8-8" />
    <path d="M7 10l1 1.5L10 9" />
  </svg>
);
const SEGMENT_DIMENSION: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 9h12" />
    <path d="M3 7v4M15 7v4" />
    <path d="M8 7v4" strokeDasharray="1.5 1.5" />
  </svg>
);

// ── Interactive Effects ──────────────────────────────────────────────────────

const BLEND: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="2" y="5" width="4" height="8" rx="1" />
    <rect x="12" y="5" width="4" height="8" rx="1" />
    <path d="M6 7h6M6 9h6M6 11h6" opacity="0.4" />
  </svg>
);
const CONTOUR: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round">
    <ellipse cx="9" cy="9" rx="6" ry="4" />
    <ellipse cx="9" cy="9" rx="3.5" ry="2" opacity="0.5" />
    <ellipse cx="9" cy="9" rx="1.5" ry="0.8" opacity="0.3" />
  </svg>
);
const SHADOW: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="3" width="8" height="8" rx="1" />
    <rect x="6" y="6" width="8" height="8" rx="1" opacity="0.3" />
  </svg>
);
const GLOW: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="9" cy="9" r="3" />
    <circle cx="9" cy="9" r="5.5" opacity="0.3" />
    <circle cx="9" cy="9" r="7.5" opacity="0.15" />
  </svg>
);
const DISTORT: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 14c2-8 4-8 5-4s3 0 5-6" />
  </svg>
);
const ENVELOPE: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 5c3-2 6-1 6 0s3-2 6 0v8c-3 2-6 1-6 0s-3 2-6 0z" />
    <circle cx="3" cy="5" r="1" fill="currentColor" />
    <circle cx="15" cy="5" r="1" fill="currentColor" />
    <circle cx="3" cy="13" r="1" fill="currentColor" />
    <circle cx="15" cy="13" r="1" fill="currentColor" />
  </svg>
);
const EXTRUDE: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 12l5-3V4l5 3v5l-5 3z" />
    <path d="M4 12l5 3M9 9v6M14 12l-5 3" opacity="0.5" />
  </svg>
);

// ── Boolean ──────────────────────────────────────────────────────────────────

const BOOLEAN_UNION: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="7" cy="8" r="4.5" />
    <circle cx="11" cy="10" r="4.5" />
  </svg>
);
const BOOLEAN_INTERSECT: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="7" cy="8" r="4.5" />
    <circle cx="11" cy="10" r="4.5" />
    <path d="M9 6.5a3 3 0 010 5" fill="currentColor" fillOpacity="0.15" />
  </svg>
);
const BOOLEAN_SUBTRACT: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="7" cy="8" r="4.5" />
    <circle cx="11" cy="10" r="4.5" strokeDasharray="2 2" opacity="0.4" />
  </svg>
);
const BOOLEAN_EXCLUDE: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="7" cy="8" r="4.5" />
    <circle cx="11" cy="10" r="4.5" />
    <path d="M9 6.5a3 3 0 010 5" fill="var(--ps-canvas-bg)" />
  </svg>
);
const BOOLEAN_SIMPLIFY: IconNode = BOOLEAN_UNION;
const BOOLEAN_TRIM: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="7" cy="8" r="4.5" />
    <path d="M11 10a4.5 4.5 0 01-4 0" />
  </svg>
);
const BOOLEAN_WELD: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 4c1-1 3-1 4 0 1 1 3 1 4 0M5 4v6c0 4 3 6 4 6s4-2 4-6V4" />
  </svg>
);

// ── Fill ─────────────────────────────────────────────────────────────────────

const UNIFORM_FILL: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="3" width="12" height="12" rx="1" fill="currentColor" fillOpacity="0.2" />
  </svg>
);
const GRADIENT_FILL: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <defs>
      <linearGradient id="gf" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stopColor="currentColor" stopOpacity="0.05" />
        <stop offset="100%" stopColor="currentColor" stopOpacity="0.4" />
      </linearGradient>
    </defs>
    <rect x="3" y="3" width="12" height="12" rx="1" fill="url(#gf)" />
  </svg>
);
const PATTERN_FILL: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="3" width="12" height="12" rx="1" />
    <path d="M3 7h12M3 11h12M7 3v12M11 3v12" opacity="0.3" />
  </svg>
);
const MESH_FILL: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="3" width="12" height="12" rx="1" />
    <path d="M3 7c3 1 6-1 9 1M3 11c3 1 6-1 9 1M7 3c1 3-1 6 1 9M11 3c1 3-1 6 1 9" />
  </svg>
);
const POSTSCRIPT_FILL: IconNode = UNIFORM_FILL;

// ── Eyedropper ───────────────────────────────────────────────────────────────

const COLOR_PICKER: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <path d="M14 3l1 1-2 2-1-1zM12 5L6 11l-1 4 4-1 6-6z" />
  </svg>
);
const ATTRIBUTE_PICKER: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <path d="M14 3l1 1-2 2-1-1zM12 5L6 11" />
    <rect x="2" y="10" width="6" height="6" rx="0.5" />
  </svg>
);

// ── Effects ──────────────────────────────────────────────────────────────────

const DROP_SHADOW: IconNode = SHADOW;
const INNER_SHADOW: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="3" width="12" height="12" rx="1" />
    <rect x="5" y="5" width="8" height="8" rx="0.5" opacity="0.3" />
  </svg>
);
const BEVEL: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 14l6-11 6 11H3z" />
    <path d="M6 9h6" opacity="0.5" />
  </svg>
);
const EMBOSS: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <rect x="4" y="4" width="10" height="10" rx="1" />
    <path d="M6 6h2M6 8h3M6 10h2M10 6h2M10 8h2" opacity="0.4" />
  </svg>
);

// ── Raster ───────────────────────────────────────────────────────────────────

const IMAGE_ADJUST: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="3" width="12" height="12" rx="1" />
    <circle cx="7" cy="7" r="1.5" />
    <path d="M3 13l3-3 2 2 3-4 4 5" />
  </svg>
);
const BLUR: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="9" cy="9" r="5" opacity="0.6" />
    <circle cx="9" cy="9" r="3" opacity="0.4" />
    <circle cx="9" cy="9" r="1.5" />
  </svg>
);
const SHARPEN: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <path d="M9 2l2 5h5l-4 3.5 1.5 5L9 12.5 4.5 15.5 6 10.5 2 7h5z" />
  </svg>
);
const NOISE: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="3" width="12" height="12" rx="1" />
    <path d="M6 6v1M8 9v1M10 6v1M12 10v1M7 12v1M11 8v1M9 5v1M13 7v1" />
  </svg>
);
const COLOR_TRANSFORM: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="9" cy="9" r="6" />
    <path d="M9 3a6 6 0 010 12" fill="currentColor" fillOpacity="0.1" />
    <path d="M5 6h8M5 12h8" />
  </svg>
);

// ── View ─────────────────────────────────────────────────────────────────────

const ZOOM: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="8" cy="8" r="4.5" />
    <path d="M11.5 11.5L15 15" />
    <path d="M6 8h4M8 6v4" />
  </svg>
);
const PAN: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <path d="M9 15c-2.8 0-5-2.2-5-5V6a1 1 0 012 0v3M6 7V4a1 1 0 012 0v4M8 6V3a1 1 0 012 0v5M10 6V4.5A1 1 0 0112 5V9c0 3.3-2.2 6-5 6" />
  </svg>
);
const FIT: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <path d="M2 5V3a1 1 0 011-1h2M11 2h2a1 1 0 011 1v2M14 11v2a1 1 0 01-1 1h-2M5 14H3a1 1 0 01-1-1v-2" />
  </svg>
);

const AI_LAYOUT: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 3h5v5H3zM10 3h5v5h-5zM3 10h5v5H3z" />
    <path d="M12 10v5M10 12.5h5" strokeDasharray="2 1" />
    <circle cx="12.5" cy="12.5" r="1.5" fill="currentColor" opacity="0.4" />
  </svg>
);

const AI_AUTO_ALIGN: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <line x1="9" y1="2" x2="9" y2="16" strokeDasharray="2 1" />
    <rect x="3" y="4" width="4" height="3" rx="0.5" />
    <rect x="11" y="5" width="4" height="3" rx="0.5" />
    <rect x="5" y="11" width="8" height="3" rx="0.5" />
  </svg>
);

const AI_AUTO_DISTRIBUTE: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <rect x="1" y="5" width="3" height="3" rx="0.5" />
    <rect x="7.5" y="5" width="3" height="3" rx="0.5" />
    <rect x="14" y="5" width="3" height="3" rx="0.5" />
    <path d="M4 6.5h3.5M10.5 6.5h3.5" strokeDasharray="1.5 1" />
    <line x1="4" y1="12" x2="14" y2="12" strokeDasharray="2 1" />
  </svg>
);

const AI_OPTIMIZE: IconNode = (
  <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
    <path d="M9 2l1.5 3h3l-2.5 2 1 3L9 8.5 6 10l1-3L4.5 5h3z" />
    <rect x="3" y="12" width="4" height="4" rx="1" />
    <rect x="11" y="12" width="4" height="4" rx="1" />
    <path d="M7 14h4" strokeDasharray="1.5 1" />
  </svg>
);

// ── Icon Map ─────────────────────────────────────────────────────────────────

export const TOOL_ICONS: Record<string, IconNode> = {
  // Selection
  'pick': PICK, 'freehand-pick': FREEHAND_PICK, 'free-transform': FREE_TRANSFORM,
  // Shape edit
  'shape-edit': SHAPE_EDIT, 'smooth': SMOOTH, 'smear': SMEAR, 'twirl': TWIRL,
  'attract': ATTRACT, 'repel': REPEL, 'roughen': ROUGHEN,
  // Crop
  'crop': CROP, 'knife': KNIFE, 'eraser': ERASER, 'virtual-segment-delete': VIRTUAL_SEGMENT_DELETE,
  // Draw
  'pen': PEN, 'add-anchor': ADD_ANCHOR, 'delete-anchor': DELETE_ANCHOR, 'convert-anchor': CONVERT_ANCHOR,
  'bezier': BEZIER, 'b-spline': B_SPLINE, 'polyline': POLYLINE, '3point-curve': THREE_POINT_CURVE, 'line': LINE,
  // Rect
  'rect': RECT, '3point-rect': THREE_POINT_RECT,
  // Ellipse
  'ellipse': ELLIPSE, '3point-ellipse': THREE_POINT_ELLIPSE,
  // Polygon
  'polygon': POLYGON, 'star': STAR, 'complex-star': COMPLEX_STAR, 'graph-paper': GRAPH_PAPER, 'spiral': SPIRAL,
  // Text
  'artistic-text': ARTISTIC_TEXT, 'paragraph-text': PARAGRAPH_TEXT,
  // Connector
  'straight-connector': CONNECTOR, 'right-angle-connector': RIGHT_ANGLE_CONNECTOR,
  // Dimension
  'parallel-dimension': DIMENSION, 'angular-dimension': ANGULAR_DIMENSION, 'segment-dimension': SEGMENT_DIMENSION,
  // Interactive
  'blend': BLEND, 'contour': CONTOUR, 'shadow': SHADOW, 'glow': GLOW, 'distort': DISTORT, 'envelope': ENVELOPE, 'extrude': EXTRUDE,
  // Boolean
  'boolean-union': BOOLEAN_UNION, 'boolean-intersect': BOOLEAN_INTERSECT, 'boolean-subtract': BOOLEAN_SUBTRACT,
  'boolean-exclude': BOOLEAN_EXCLUDE, 'boolean-simplify': BOOLEAN_SIMPLIFY, 'boolean-trim': BOOLEAN_TRIM, 'boolean-weld': BOOLEAN_WELD,
  // Fill
  'uniform-fill': UNIFORM_FILL, 'gradient-fill': GRADIENT_FILL, 'pattern-fill': PATTERN_FILL,
  'mesh-fill': MESH_FILL, 'postscript-fill': POSTSCRIPT_FILL,
  // Eyedropper
  'color-picker': COLOR_PICKER, 'attribute-picker': ATTRIBUTE_PICKER,
  // Effects
  'drop-shadow': DROP_SHADOW, 'inner-shadow': INNER_SHADOW, 'bevel': BEVEL, 'emboss': EMBOSS,
  // Raster
  'image-adjust': IMAGE_ADJUST, 'blur': BLUR, 'sharpen': SHARPEN, 'noise': NOISE, 'color-transform': COLOR_TRANSFORM,
  // View
  'zoom': ZOOM, 'pan': PAN, 'fit': FIT,
  // AI Layout
  'ai-layout-hints': AI_LAYOUT, 'ai-auto-align': AI_AUTO_ALIGN, 'ai-auto-distribute': AI_AUTO_DISTRIBUTE, 'ai-optimize-layout': AI_OPTIMIZE,
};

export function getToolIcon(toolId: string): IconNode {
  return TOOL_ICONS[toolId] ?? PICK;
}
