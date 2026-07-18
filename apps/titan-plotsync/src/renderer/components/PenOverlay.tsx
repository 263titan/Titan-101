// ─────────────────────────────────────────────────────────────────────────────
// PlotSync Design Studio — Pen Tool Overlay
// Renders all pen tool visuals: anchors, handles, rubber band, ghost path,
// snap guides, node hover effects, and segment bend indicators.
// Isolated from Zustand — receives props, renders SVG.
// ─────────────────────────────────────────────────────────────────────────────

import React, { useMemo } from 'react';
import type { PathSegment, Point2D } from '../engine/canvas-operations.js';
import type { PenToolState } from '../engine/pen-tool.js';
import { rubberBandD, pathPreviewD, ghostPathD } from '../engine/pen-tool.js';
import { GRID_PRIMARY } from '../components/InteractiveCanvas.js';

interface PenOverlayProps {
  pen: PenToolState;
  zoom: number;
}

const ANCHOR_FILL = '#ffffff';
const ANCHOR_STROKE = '#1f8a6d';
const ANCHOR_STROKE_WIDTH = 1.5;
const HANDLE_FILL = '#1f8a6d';
const HANDLE_STROKE = '#ffffff';
const HANDLE_RADIUS = 3.5;
const HANDLE_LINE_WIDTH = 1;
const PATH_PREVIEW_COLOR = '#1f8a6d';
const PATH_PREVIEW_WIDTH = 1.5;
const RUBBER_BAND_COLOR = '#1f8a6d';
const GHOST_COLOR = '#34d399';
const CLOSE_INDICATOR_COLOR = '#10b981';
const SNAP_GUIDE_COLOR = '#f59e0b';
const NODE_HOVER_COLOR = '#3b82f6';
const BEND_INDICATOR_COLOR = '#f59e0b';

function PenOverlayInner({ pen, zoom }: PenOverlayProps) {
  const { points, isDragging, draggingIndex, mousePos, isHoveringFirst } = pen;

  // ── Path preview (solid line) ────────────────────────────────────────────
  const previewPath = useMemo(() => {
    if (points.length < 2) return null;
    const d = pathPreviewD(points, false);
    if (!d) return null;
    return (
      <path
        d={d}
        fill="none"
        stroke={PATH_PREVIEW_COLOR}
        strokeWidth={PATH_PREVIEW_WIDTH / zoom}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    );
  }, [points, zoom]);

  // ── Rubber band (dashed line from last point to cursor) ──────────────────
  const rubberBandPath = useMemo(() => {
    if (points.length === 0 || isDragging) return null;
    const lastAnchor = points[points.length - 1]!.anchor;
    const d = rubberBandD(lastAnchor, mousePos);
    return (
      <path
        d={d}
        fill="none"
        stroke={RUBBER_BAND_COLOR}
        strokeWidth={1 / zoom}
        strokeDasharray={`${6 / zoom} ${4 / zoom}`}
        strokeLinecap="round"
        opacity={0.7}
      />
    );
  }, [points, mousePos, isDragging, zoom]);

  // ── Ghost path (predictive preview) ─────────────────────────────────────
  const ghostPath = useMemo(() => {
    if (pen.ghostPath.length < 2) return null;
    const d = ghostPathD(pen.ghostPath);
    return (
      <path
        d={d}
        fill="none"
        stroke={GHOST_COLOR}
        strokeWidth={1 / zoom}
        strokeDasharray={`${4 / zoom} ${4 / zoom}`}
        strokeLinecap="round"
        opacity={0.5}
      />
    );
  }, [pen.ghostPath, zoom]);

  // ── Snap guides ─────────────────────────────────────────────────────────
  const snapGuides = useMemo(() => {
    if (pen.snapGuides.length === 0) return null;
    return (
      <g>
        {pen.snapGuides.map((guide, i) => (
          <line
            key={i}
            x1={guide.start.x}
            y1={guide.start.y}
            x2={guide.end.x}
            y2={guide.end.y}
            stroke={SNAP_GUIDE_COLOR}
            strokeWidth={0.75 / zoom}
            strokeDasharray={`${3 / zoom} ${3 / zoom}`}
            opacity={0.6}
          />
        ))}
      </g>
    );
  }, [pen.snapGuides, zoom]);

  // ── Close indicator ring (animated) ─────────────────────────────────────
  const closeIndicator = useMemo(() => {
    if (!isHoveringFirst || points.length < 3) return null;
    const firstAnchor = points[0]!.anchor;
    const r = 8 / zoom;
    const circumference = 2 * Math.PI * r;
    const progress = pen.anim.closeProgress;
    return (
      <circle
        cx={firstAnchor.x}
        cy={firstAnchor.y}
        r={r}
        fill="none"
        stroke={CLOSE_INDICATOR_COLOR}
        strokeWidth={2 / zoom}
        strokeDasharray={circumference}
        strokeDashoffset={circumference * (1 - progress)}
        strokeLinecap="round"
        opacity={0.8}
      />
    );
  }, [isHoveringFirst, points, pen.anim.closeProgress, zoom]);

  // ── Handles and anchors ──────────────────────────────────────────────────
  const handleLines = useMemo(() => {
    const lines: React.ReactNode[] = [];
    const circles: React.ReactNode[] = [];

    for (let i = 0; i < points.length; i++) {
      const seg = points[i]!;
      const { anchor, handleIn, handleOut } = seg;

      // Handle lines and circles
      if (handleIn) {
        lines.push(
          <line
            key={`hi-${i}`}
            x1={anchor.x} y1={anchor.y}
            x2={handleIn.x} y2={handleIn.y}
            stroke={HANDLE_FILL}
            strokeWidth={HANDLE_LINE_WIDTH / zoom}
            opacity={0.8}
          />
        );
        circles.push(
          <circle
            key={`hic-${i}`}
            cx={handleIn.x} cy={handleIn.y}
            r={HANDLE_RADIUS / zoom}
            fill={HANDLE_FILL}
            stroke={HANDLE_STROKE}
            strokeWidth={ANCHOR_STROKE_WIDTH / zoom}
          />
        );
      }

      if (handleOut) {
        lines.push(
          <line
            key={`ho-${i}`}
            x1={anchor.x} y1={anchor.y}
            x2={handleOut.x} y2={handleOut.y}
            stroke={HANDLE_FILL}
            strokeWidth={HANDLE_LINE_WIDTH / zoom}
            opacity={0.8}
          />
        );
        circles.push(
          <circle
            key={`hoc-${i}`}
            cx={handleOut.x} cy={handleOut.y}
            r={HANDLE_RADIUS / zoom}
            fill={HANDLE_FILL}
            stroke={HANDLE_STROKE}
            strokeWidth={ANCHOR_STROKE_WIDTH / zoom}
          />
        );
      }
    }

    return (
      <g>
        {lines}
        {circles}
      </g>
    );
  }, [points, zoom]);

  // ── Anchor squares ───────────────────────────────────────────────────────
  const anchors = useMemo(() => {
    const size = 5 / zoom;
    const half = size / 2;
    return (
      <g>
        {points.map((seg, i) => {
          const isHovered = pen.nodeHoverIndex === i;
          const isDraggingAnchor = pen.nodeDragIndex === i;
          const isLast = i === points.length - 1;
          return (
            <rect
              key={`a-${i}`}
              x={seg.anchor.x - half}
              y={seg.anchor.y - half}
              width={size}
              height={size}
              fill={isHovered ? NODE_HOVER_COLOR : ANCHOR_FILL}
              stroke={isHovered ? NODE_HOVER_COLOR : ANCHOR_STROKE}
              strokeWidth={ANCHOR_STROKE_WIDTH / zoom}
              opacity={isDraggingAnchor ? 0.7 : 1}
              rx={1 / zoom}
            />
          );
        })}
      </g>
    );
  }, [points, zoom, pen.nodeHoverIndex, pen.nodeDragIndex]);

  // ── Bending indicator ────────────────────────────────────────────────────
  const bendIndicator = useMemo(() => {
    if (pen.bendSegmentIndex < 0 || pen.bendSegmentIndex >= points.length - 1) return null;
    // Show a small dot at the bend target point
    return (
      <circle
        cx={pen.bendStart.x}
        cy={pen.bendStart.y}
        r={4 / zoom}
        fill={BEND_INDICATOR_COLOR}
        stroke={BEND_INDICATOR_COLOR}
        strokeWidth={1 / zoom}
        opacity={0.6}
      />
    );
  }, [pen.bendSegmentIndex, pen.bendStart, zoom, points.length]);

  // ── Combine everything ───────────────────────────────────────────────────
  return (
    <g className="pen-overlay" data-testid="pen-overlay">
      {snapGuides}
      {ghostPath}
      {previewPath}
      {rubberBandPath}
      {handleLines}
      {anchors}
      {closeIndicator}
      {bendIndicator}
    </g>
  );
}

export const PenOverlay = React.memo(PenOverlayInner);
