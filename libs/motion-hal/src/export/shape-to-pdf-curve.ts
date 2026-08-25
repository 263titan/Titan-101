/**
 * Shape walker & primitive converter: maps canvas primitives into native
 * cubic Bézier items for the pure-vector PDF pipeline. Cut engines flatten
 * separately (collectCutPaths); this module preserves mathematical curvature.
 *
 * Input is a structural CanvasShape subset (app types remain decoupled);
 * coordinates arrive in canvas pixels (96 DPI) and convert to world mm.
 */

import type { VectorPdfAnchor, VectorPdfCurve, VectorPdfItem } from './vector-pdf.js';
import { PX_PER_MM } from '../spooler/spooler.js';

export interface CanvasPathPoint {
  x: number;
  y: number;
  handleIn?: { x: number; y: number };
  handleOut?: { x: number; y: number };
}

export interface CanvasShapeLike {
  id?: string;
  type?: 'path' | 'rect' | 'ellipse' | 'polygon' | 'line';
  pathSegments?: CanvasPathPoint[];
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  rx?: number;
  ry?: number;
  closed?: boolean;
  strokeColor?: string;
  strokeWidthMm?: number;
  fillColor?: string;
}

/** κ = 4(√2−1)/3 — exact quarter-circle Bézier handle ratio. */
const KAPPA = 0.5522847498307936;

const pxToMm = (val: number) => val / PX_PER_MM;

function paint(shape: CanvasShapeLike) {
  return {
    fillColor: shape.fillColor,
    strokeColor: shape.strokeColor,
    strokeWidthMm: shape.strokeWidthMm,
  };
}

/** Converts an ellipse/circle primitive into a 4-anchor Bézier circle. */
export function convertEllipseToVectorPdfCurve(shape: CanvasShapeLike): VectorPdfCurve {
  const wMm = pxToMm(shape.width ?? 0);
  const hMm = pxToMm(shape.height ?? 0);
  const rx = wMm / 2;
  const ry = hMm / 2;
  const cx = pxToMm(shape.x ?? 0) + rx;
  const cy = pxToMm(shape.y ?? 0) + ry;

  const dx = rx * KAPPA;
  const dy = ry * KAPPA;

  const anchors: VectorPdfAnchor[] = [
    { x: cx, y: cy - ry, handleIn: { x: cx - dx, y: cy - ry }, handleOut: { x: cx + dx, y: cy - ry } },
    { x: cx + rx, y: cy, handleIn: { x: cx + rx, y: cy - dy }, handleOut: { x: cx + rx, y: cy + dy } },
    { x: cx, y: cy + ry, handleIn: { x: cx + dx, y: cy + ry }, handleOut: { x: cx - dx, y: cy + ry } },
    { x: cx - rx, y: cy, handleIn: { x: cx - rx, y: cy + dy }, handleOut: { x: cx - rx, y: cy - dy } },
  ];

  return { anchors, closed: true, ...paint(shape) };
}

/** Converts a rectangle (sharp or rounded) into native curve anchors. */
export function convertRectToVectorPdfCurve(shape: CanvasShapeLike): VectorPdfCurve {
  const x = pxToMm(shape.x ?? 0);
  const y = pxToMm(shape.y ?? 0);
  const w = pxToMm(shape.width ?? 0);
  const h = pxToMm(shape.height ?? 0);
  const rx = Math.min(pxToMm(shape.rx ?? 0), w / 2);
  const ry = Math.min(pxToMm(shape.ry ?? 0), h / 2);

  if (rx <= 0 || ry <= 0) {
    return {
      anchors: [
        { x, y },
        { x: x + w, y },
        { x: x + w, y: y + h },
        { x, y: y + h },
      ],
      closed: true,
      ...paint(shape),
    };
  }

  // Rounded corners: edge-midpoint anchors carry κ handles so each corner
  // span closes through the wrap-around handle pairing in emitCurve.
  const dx = rx * KAPPA;
  const dy = ry * KAPPA;

  return {
    anchors: [
      { x: x + rx, y, handleIn: { x: x + rx - dx, y } },
      { x: x + w - rx, y, handleOut: { x: x + w - rx + dx, y } },
      { x: x + w, y: y + ry, handleIn: { x: x + w, y: y + ry - dy } },
      { x: x + w, y: y + h - ry, handleOut: { x: x + w, y: y + h - ry + dy } },
      { x: x + w - rx, y: y + h, handleIn: { x: x + w - rx + dx, y: y + h } },
      { x: x + rx, y: y + h, handleOut: { x: x + rx - dx, y: y + h } },
      { x, y: y + h - ry, handleIn: { x, y: y + h - ry + dy } },
      { x, y: y + ry, handleOut: { x, y: y + ry - dy } },
    ],
    closed: true,
    ...paint(shape),
  };
}

/** Dispatches any supported shape into a vector-PDF item, handles intact. */
export function convertCanvasShapeToVectorPdfItem(shape: CanvasShapeLike): VectorPdfItem {
  if (shape.type === 'ellipse') return convertEllipseToVectorPdfCurve(shape);
  if (shape.type === 'rect') return convertRectToVectorPdfCurve(shape);

  const segments = shape.pathSegments ?? [];
  return {
    anchors: segments.map((pt) => ({
      x: pxToMm(pt.x),
      y: pxToMm(pt.y),
      handleIn: pt.handleIn ? { x: pxToMm(pt.handleIn!.x), y: pxToMm(pt.handleIn!.y) } : undefined,
      handleOut: pt.handleOut ? { x: pxToMm(pt.handleOut!.x), y: pxToMm(pt.handleOut!.y) } : undefined,
    })),
    closed: shape.closed ?? true,
    ...paint(shape),
  };
}
