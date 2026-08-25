// ─────────────────────────────────────────────────────────────────────────────
// PlotSync — Plotter Bed Live Job Preview
// WYSIWYG cut preview: renders the loaded media sheet on the plotter bed and
// projects the live workspace vector artwork (from the canvas store) onto it,
// showing exactly how the blade will traverse the physical vinyl.
// ─────────────────────────────────────────────────────────────────────────────

import React, { useMemo } from 'react';
import { PX_PER_MM } from '../engine/canvas-operations.js';
import type { CanvasShape, Point2D } from '../engine/canvas-operations.js';
import './PlotterBedJobPreview.css';

export interface VectorPath {
  id: string;
  /** SVG path data string positioned in canvas pixel coordinates. */
  d: string;
  strokeColor?: string;
  isContourCut?: boolean;
}

export interface ArtworkBoundsMm {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface PlotterBedJobPreviewProps {
  bedWidthMm: number;
  bedLengthMm: number;
  mediaWidthMm: number;
  mediaHeightMm: number;
  mediaOffsetXmm: number;
  pinchRollersX: number[];
  showArmsMarks: boolean;
  armsMarkSizeMm: number;
  armsMarkOffsetMm: number;
  workspacePaths: VectorPath[];
  artworkBoundsPx: { minX: number; minY: number; maxX: number; maxY: number } | null;
}

const PAD_MM = 40;

/** Convert one canvas shape to an SVG path `d` string in canvas pixel space. */
function shapeToPathD(shape: CanvasShape): string {
  const parts: string[] = [];

  const segToBeziers = (segs: Array<{ anchor: Point2D; handleIn: { x: number; y: number } | null; handleOut: { x: number; y: number } | null }>, closed: boolean) => {
    if (segs.length === 0) return;
    parts.push(`M ${r(segs[0]!.anchor.x)} ${r(segs[0]!.anchor.y)}`);
    for (let i = 1; i < segs.length; i++) {
      const prev = segs[i - 1]!;
      const curr = segs[i]!;
      const c1 = prev.handleOut ?? prev.anchor;
      const c2 = curr.handleIn ?? curr.anchor;
      if (prev.handleOut || curr.handleIn) {
        parts.push(`C ${r(c1.x)} ${r(c1.y)} ${r(c2.x)} ${r(c2.y)} ${r(curr.anchor.x)} ${r(curr.anchor.y)}`);
      } else {
        parts.push(`L ${r(curr.anchor.x)} ${r(curr.anchor.y)}`);
      }
    }
    if (closed && segs.length > 2) {
      const last = segs[segs.length - 1]!;
      const first = segs[0]!;
      const c1 = last.handleOut ?? last.anchor;
      const c2 = first.handleIn ?? first.anchor;
      if (last.handleOut || first.handleIn) {
        parts.push(`C ${r(c1.x)} ${r(c1.y)} ${r(c2.x)} ${r(c2.y)} ${r(first.anchor.x)} ${r(first.anchor.y)}`);
      }
      parts.push('Z');
    }
  };

  switch (shape.type) {
    case 'path': {
      if (shape.subpaths && shape.subpaths.length > 0) {
        for (const sp of shape.subpaths) segToBeziers(sp.segments, sp.closed);
      } else if (shape.pathSegments.length > 0) {
        segToBeziers(shape.pathSegments, shape.closed);
      } else if (shape.points.length >= 2) {
        parts.push(`M ${r(shape.points[0]!.x)} ${r(shape.points[0]!.y)}`);
        for (const p of shape.points.slice(1)) parts.push(`L ${r(p.x)} ${r(p.y)}`);
        if (shape.closed) parts.push('Z');
      }
      break;
    }
    case 'rect':
      parts.push(
        `M ${r(shape.x)} ${r(shape.y)} H ${r(shape.x + shape.width)} V ${r(shape.y + shape.height)} H ${r(shape.x)} Z`,
      );
      break;
    case 'ellipse': {
      const rx = shape.width / 2;
      const ry = shape.height / 2;
      const cx = shape.x + rx;
      const cy = shape.y + ry;
      parts.push(`M ${r(cx - rx)} ${r(cy)} A ${r(rx)} ${r(ry)} 0 1 0 ${r(cx + rx)} ${r(cy)} A ${r(rx)} ${r(ry)} 0 1 0 ${r(cx - rx)} ${r(cy)} Z`);
      break;
    }
    case 'line': {
      const [a, b] = shape.points;
      if (a && b) parts.push(`M ${r(a.x)} ${r(a.y)} L ${r(b.x)} ${r(b.y)}`);
      break;
    }
    case 'group': {
      // Group outlines render as their bounding box; children render separately.
      parts.push(
        `M ${r(shape.x)} ${r(shape.y)} H ${r(shape.x + shape.width)} V ${r(shape.y + shape.height)} H ${r(shape.x)} Z`,
      );
      break;
    }
    default:
      // text / image: cut preview shows placement bounding box only.
      parts.push(
        `M ${r(shape.x)} ${r(shape.y)} H ${r(shape.x + shape.width)} V ${r(shape.y + shape.height)} H ${r(shape.x)} Z`,
      );
  }
  return parts.join(' ');
}

function r(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Flatten group childShapes into a renderable list (one level of nesting). */
function flattenRenderableShapes(shapes: CanvasShape[]): CanvasShape[] {
  const out: CanvasShape[] = [];
  for (const s of shapes) {
    if (s.type === 'group' && s.childShapes?.length) out.push(...flattenRenderableShapes(s.childShapes));
    else out.push(s);
  }
  return out;
}

export function buildWorkspacePaths(shapes: CanvasShape[]): VectorPath[] {
  return flattenRenderableShapes(shapes)
    .filter((s) => !s.isRegistrationMark)
    .map((s) => ({ id: s.id, d: shapeToPathD(s), isContourCut: s.isCutPath }))
    .filter((p) => p.d.length > 0);
}

/** Combined bounding box (canvas px) of all renderable shapes, null when empty. */
export function boundsOfShapes(
  shapes: CanvasShape[],
): { minX: number; minY: number; maxX: number; maxY: number } | null {
  const list = flattenRenderableShapes(shapes).filter((s) => !s.isRegistrationMark);
  if (list.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const s of list) {
    minX = Math.min(minX, s.x);
    minY = Math.min(minY, s.y);
    maxX = Math.max(maxX, s.x + s.width);
    maxY = Math.max(maxY, s.y + s.height);
  }
  return { minX, minY, maxX, maxY };
}

export const PlotterBedJobPreview: React.FC<PlotterBedJobPreviewProps> = ({
  bedWidthMm,
  bedLengthMm,
  mediaWidthMm,
  mediaHeightMm,
  mediaOffsetXmm,
  pinchRollersX,
  showArmsMarks,
  armsMarkSizeMm,
  armsMarkOffsetMm,
  workspacePaths,
  artworkBoundsPx,
}) => {
  // Media sits at the feed-origin end (bottom) of the bed.
  const mediaX = mediaOffsetXmm;
  const mediaY = bedLengthMm - mediaHeightMm;

  // Artwork bbox in millimetres relative to the media's top-left corner.
  const artBbox = useMemo(() => {
    if (!artworkBoundsPx) return null;
    return {
      minX: artworkBoundsPx.minX / PX_PER_MM,
      minY: artworkBoundsPx.minY / PX_PER_MM,
      maxX: artworkBoundsPx.maxX / PX_PER_MM,
      maxY: artworkBoundsPx.maxY / PX_PER_MM,
    };
  }, [artworkBoundsPx]);

  // Safety checks: artwork must fit inside the loaded sheet.
  const overflowRight = artBbox ? Math.max(0, artBbox.maxX - mediaWidthMm) : 0;
  const overflowBottom = artBbox ? Math.max(0, artBbox.maxY - mediaHeightMm) : 0;
  const outOfBounds = overflowRight > 0 || overflowBottom > 0;

  // Roller collision: any roller clamp sitting inside the artwork's horizontal span.
  const rollerCollisions = artBbox
    ? pinchRollersX.filter((x) => {
        const relMinX = mediaX + artBbox.minX;
        const relMaxX = mediaX + artBbox.maxX;
        return x > relMinX && x < relMaxX;
      })
    : [];

  // Zoom-to-job viewBox: guarantee 100% of the media sheet AND all artwork is
  // visible without scrolling or clipping.
  const view = useMemo(() => {
    let minX = mediaX;
    let minY = mediaY;
    let maxX = mediaX + mediaWidthMm;
    let maxY = mediaY + mediaHeightMm;
    if (artBbox) {
      minX = Math.min(minX, mediaX + artBbox.minX);
      minY = Math.min(minY, mediaY + artBbox.minY);
      maxX = Math.max(maxX, mediaX + artBbox.maxX);
      maxY = Math.max(maxY, mediaY + artBbox.maxY);
    }
    minX -= PAD_MM;
    minY -= PAD_MM;
    maxX += PAD_MM;
    maxY += PAD_MM;
    return { x: minX, y: minY, w: Math.max(maxX - minX, 100), h: Math.max(maxY - minY, 100) };
  }, [mediaX, mediaY, mediaWidthMm, mediaHeightMm, artBbox]);

  const markOff = Math.max(armsMarkOffsetMm, 4);
  const markSize = Math.max(Math.min(armsMarkSizeMm, 40), 5);

  return (
    <div className="ps-bedjob">
      <div className="ps-bedjob-toolbar">
        <span className="ps-bedjob-fact cyan">BED {bedWidthMm} × {bedLengthMm} mm</span>
        <span className="ps-bedjob-sep">|</span>
        <span className="ps-bedjob-fact">MEDIA {mediaWidthMm} × {mediaHeightMm} mm</span>
        <span className="ps-bedjob-spacer" />
        <span className="ps-bedjob-chip green">PATHS {workspacePaths.length}</span>
        {outOfBounds ? (
          <span className="ps-bedjob-chip red">⚠ ARTWORK EXCEEDS SHEET{overflowRight > 0 ? ` +${overflowRight.toFixed(1)}mm X` : ''}{overflowBottom > 0 ? ` +${overflowBottom.toFixed(1)}mm Y` : ''}</span>
        ) : rollerCollisions.length > 0 ? (
          <span className="ps-bedjob-chip amber">⚠ {rollerCollisions.length} ROLLER(S) OVER ARTWORK</span>
        ) : (
          <span className="ps-bedjob-chip">READY TO CUT</span>
        )}
      </div>

      <div className="ps-bedjob-stage">
        <svg viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`} preserveAspectRatio="xMidYMid meet" className="ps-bedjob-svg">
          <defs>
            <pattern id="plotter-grid" width={50} height={50} patternUnits="userSpaceOnUse">
              <path d={`M 50 0 L 0 0 0 50`} fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth={0.8} />
            </pattern>
            <filter id="cut-glow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation={1.2} result="blur" />
              <feComposite in="SourceGraphic" in2="blur" operator="over" />
            </filter>
          </defs>

          {/* bed surface */}
          <rect x={0} y={0} width={bedWidthMm} height={bedLengthMm} fill="url(#plotter-grid)" />

          {/* pinch roller rails */}
          {pinchRollersX.map((x, idx) => (
            <g key={`roller-${idx}`}>
              <line x1={x} y1={0} x2={x} y2={bedLengthMm} stroke="#1e293b" strokeDasharray="4 4" strokeWidth={1} />
              <polygon points={`${x - 10},${mediaY - 14} ${x + 10},${mediaY - 14} ${x},${mediaY - 2}`} fill="#3b82f6" />
            </g>
          ))}

          {/* loaded media sheet */}
          <rect x={mediaX} y={mediaY} width={mediaWidthMm} height={mediaHeightMm} fill="#FFFFFF" stroke="#0ea5e9" strokeWidth={2} rx={3} />

          {/* ARMS registration marks */}
          {showArmsMarks && (
            <g fill="none" stroke="#111827" strokeWidth={2}>
              <path d={`M ${mediaX + markOff} ${mediaY + markOff + markSize} L ${mediaX + markOff} ${mediaY + markOff} L ${mediaX + markOff + markSize} ${mediaY + markOff}`} />
              <path d={`M ${mediaX + mediaWidthMm - markOff - markSize} ${mediaY + markOff} L ${mediaX + mediaWidthMm - markOff} ${mediaY + markOff} L ${mediaX + mediaWidthMm - markOff} ${mediaY + markOff + markSize}`} />
              <path d={`M ${mediaX + mediaWidthMm - markOff} ${mediaY + mediaHeightMm - markOff - markSize} L ${mediaX + mediaWidthMm - markOff} ${mediaY + mediaHeightMm - markOff} L ${mediaX + mediaWidthMm - markOff - markSize} ${mediaY + mediaHeightMm - markOff}`} />
            </g>
          )}

          {/* LIVE WORKSPACE CUT PATHS projected onto the sheet */}
          <g transform={`translate(${mediaX}, ${mediaY})`} filter="url(#cut-glow)">
            {workspacePaths.length > 0 ? (
              workspacePaths.map((path) => (
                <path
                  key={path.id}
                  d={path.d}
                  transform={`scale(${1 / PX_PER_MM})`}
                  fill="none"
                  stroke={outOfBounds ? '#ef4444' : path.isContourCut ? '#22d3ee' : '#ef4444'}
                  strokeWidth={outOfBounds ? 3 : 1.8}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ))
            ) : (
              <text
                x={mediaWidthMm / 2}
                y={mediaHeightMm / 2}
                textAnchor="middle"
                dominantBaseline="middle"
                fill="#94a3b8"
                fontSize={16}
                fontWeight={600}
                fontFamily="JetBrains Mono, monospace"
              >
                [ No workspace artwork — draw or import a design ]
              </text>
            )}
          </g>

          {/* machine cutting origin */}
          <g transform={`translate(${mediaX}, ${mediaY + mediaHeightMm})`}>
            <circle r={6} fill="#10b981" />
            <circle r={12} fill="none" stroke="#10b981" strokeWidth={1.5} strokeDasharray="2 2" />
            <text x={16} y={5} fill="#10b981" fontSize={12} fontWeight={700} fontFamily="JetBrains Mono, monospace">
              ORIGIN (0,0)
            </text>
          </g>

          {/* media feed direction */}
          <g transform={`translate(${mediaX + mediaWidthMm / 2}, ${mediaY + mediaHeightMm + 26})`}>
            <path d="M 0 -10 L 0 10 M -5 5 L 0 10 L 5 5" stroke="#38bdf8" strokeWidth={2} fill="none" />
            <text x={12} y={4} fill="#38bdf8" fontSize={10} fontWeight={700} fontFamily="JetBrains Mono, monospace">
              MEDIA FEED
            </text>
          </g>
        </svg>
      </div>

      <div className="ps-bedjob-caption">
        Live WYSIWYG preview — workspace vectors projected onto the loaded sheet at true scale · red = blade path · cyan = contour cut
      </div>
    </div>
  );
};
