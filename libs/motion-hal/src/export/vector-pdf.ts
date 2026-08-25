/**
 * Pure vector PDF generation — zero rasterization.
 * Paths arrive in world-space millimetres and are emitted as native PDF
 * operators (`m`, `l`, `c`, `h`, `re`, `f`, `S`) with the mm → pt matrix
 * (1 pt = 1/72") and a bottom-up Y flip. Output is resolution-independent:
 * identical geometry prints sharp at any DPI.
 */

import type { ArmsMarkLayout } from '../drivers/arms-marks.js';
import { assemblePdf } from './pdf-core.js';

export interface VectorPdfPath {
  /** Polyline vertices in millimetres, canvas convention (y-down). */
  pointsMm: Array<{ x: number; y: number }>;
  closed: boolean;
  fillColor?: string; // '#rgb' | '#rrggbb' | 'transparent'
  strokeColor?: string;
  strokeWidthMm?: number; // default 0.25mm hairline
}

/** One anchor with optional cubic handles, millimetres, y-down canvas space. */
export interface VectorPdfAnchor {
  x: number;
  y: number;
  handleIn?: { x: number; y: number } | null;
  handleOut?: { x: number; y: number } | null;
}

/**
 * Native Bézier shape: control points pass through untouched so print output
 * stays mathematically smooth at any scale (cut engines flatten separately).
 */
export interface VectorPdfCurve {
  anchors: VectorPdfAnchor[];
  closed: boolean;
  fillColor?: string;
  strokeColor?: string;
  strokeWidthMm?: number;
}

export type VectorPdfItem = VectorPdfPath | VectorPdfCurve;

const isCurve = (item: VectorPdfItem): item is VectorPdfCurve =>
  (item as VectorPdfCurve).anchors !== undefined;

const MM_TO_PT = 72 / 25.4;

/** Parses #rgb / #rrggbb into normalized RGB triples (null for 'transparent'). */
export function hexToRgb(hex: string): [number, number, number] | null {
  if (!hex || hex === 'transparent') return null;
  let body = hex.replace('#', '');
  if (body.length === 3) {
    body = body[0]! + body[0]! + body[1]! + body[1]! + body[2]! + body[2]!;
  }
  if (body.length !== 6) return null;
  const value = parseInt(body, 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

function fmt(n: number): string {
  // 0.001pt precision ≈ 0.35µm on paper — beyond cutter repeatability.
  return (Math.round(n * 1000) / 1000).toString();
}

function colorOp(rgb: [number, number, number], kind: 'fill' | 'stroke'): string {
  const [r, g, b] = rgb.map((c) => fmt(Math.round(c * 1000) / 1000));
  return `${r} ${g} ${b} ${kind === 'fill' ? 'rg' : 'RG'}\n`;
}

/** Emits one closed circle as four Bézier segments (kappa approximation). */
function emitCircle(cx: number, cy: number, r: number): string {
  const k = r * 0.5522847498;
  const pt = (x: number, y: number) => `${fmt(x * MM_TO_PT)} ${fmt(y * MM_TO_PT)}`;
  return (
    `${pt(cx + r, cy)} m\n` +
    `${pt(cx + r, cy + k)} ${pt(cx + k, cy + r)} ${pt(cx, cy + r)} c\n` +
    `${pt(cx - k, cy + r)} ${pt(cx - r, cy + k)} ${pt(cx - r, cy)} c\n` +
    `${pt(cx - r, cy - k)} ${pt(cx - k, cy - r)} ${pt(cx, cy - r)} c\n` +
    `${pt(cx + k, cy - r)} ${pt(cx + r, cy - k)} ${pt(cx + r, cy)} c\n` +
    `h f\n`
  );
}

/**
 * Builds the page content stream: artwork paths then registration geometry,
 * all in PDF user space with y flipped per point (canvas y-down → PDF y-up).
 */
/** Shared path-paint resolution: fill-only `f`, both `B`, stroke-only `S`. */
function paintOps(
  fillColor: string | undefined,
  strokeColor: string | undefined,
  hasStrokeKey: boolean,
  strokeWidthMm: number | undefined,
): string {
  const fill = hexToRgb(fillColor ?? 'transparent');
  const stroke =
    !hasStrokeKey ? hexToRgb('#000000')
      : strokeColor === undefined || strokeColor === 'transparent' ? null
        : hexToRgb(strokeColor);
  const width = `${fmt((strokeWidthMm ?? 0.25) * MM_TO_PT)} w\n`;
  if (fill && !stroke) return colorOp(fill, 'fill') + 'f\n';
  if (fill && stroke) return colorOp(fill, 'fill') + colorOp(stroke, 'stroke') + width + 'B\n';
  return colorOp(stroke ?? [0, 0, 0], 'stroke') + width + 'S\n';
}

function emitPolyline(path: VectorPdfPath, pageHeightMm: number): string {
  if (path.pointsMm.length < 2) return '';
  const yUp = (y: number) => (pageHeightMm - y) * MM_TO_PT;
  let out = `${fmt(path.pointsMm[0]!.x * MM_TO_PT)} ${fmt(yUp(path.pointsMm[0]!.y))} m\n`;
  for (let i = 1; i < path.pointsMm.length; i++) {
    out += `${fmt(path.pointsMm[i]!.x * MM_TO_PT)} ${fmt(yUp(path.pointsMm[i]!.y))} l\n`;
  }
  if (path.closed) out += 'h\n';
  return out + paintOps(path.fillColor, path.strokeColor, 'strokeColor' in path, path.strokeWidthMm);
}

/**
 * Emits cubic Béziers from anchor handle pairs: c1 = prev.handleOut,
 * c2 = curr.handleIn (falling back to anchors when handles are absent).
 * Closed shapes close last→first using the wrap-around handle pair.
 */
function emitCurve(curve: VectorPdfCurve, pageHeightMm: number): string {
  const pts = curve.anchors;
  if (pts.length < 2) return '';
  const yUp = (y: number) => (pageHeightMm - y) * MM_TO_PT;
  const p = (a: { x: number; y: number }) => `${fmt(a.x * MM_TO_PT)} ${fmt(yUp(a.y))}`;

  let out = `${p(pts[0]!)} m\n`;
  const segCount = curve.closed ? pts.length : pts.length - 1;
  for (let i = 1; i <= segCount; i++) {
    const prev = pts[i - 1]!;
    const curr = pts[i % pts.length]!;
    const c1 = prev.handleOut ?? prev;
    const c2 = curr.handleIn ?? curr;
    out += `${p(c1)} ${p(c2)} ${p(curr)} c\n`;
  }
  if (!curve.closed && pts.length >= 2) {
    // open paths already connect every consecutive pair above
  }
  return out + paintOps(curve.fillColor, curve.strokeColor, 'strokeColor' in curve, curve.strokeWidthMm);
}

export function buildVectorPdfContent(
  paths: VectorPdfItem[],
  pageWidthMm: number,
  pageHeightMm: number,
  armsLayout?: ArmsMarkLayout,
): string {
  void pageWidthMm; // MediaBox carries page size; kept for API symmetry/logging callers
  const yUp = (yMm: number) => (pageHeightMm - yMm) * MM_TO_PT;
  const xPt = (xMm: number) => xMm * MM_TO_PT;
  let out = '';
  for (const path of paths) {
    if (isCurve(path)) {
      out += emitCurve(path, pageHeightMm);
    } else {
      out += emitPolyline(path, pageHeightMm);
    }
  }

  if (armsLayout) {
    for (const prim of armsLayout.geometry) {
      if (prim.kind === 'circle') {
        out += colorOp([0, 0, 0], 'fill');
        if (prim.filled) {
          out += emitCircle(prim.cx, prim.cy, prim.r);
        } else {
          out += emitCircle(prim.cx, prim.cy, prim.r)
            .replace('h f\n', 'h S\n');
        }
      } else if (prim.kind === 'square') {
        const x = fmt(xPt(prim.x));
        const y = fmt(yUp(prim.y + prim.h)); // rect's top edge maps to PDF bottom of box
        const w = fmt(prim.w * MM_TO_PT);
        const h = fmt(prim.h * MM_TO_PT);
        out += colorOp([0, 0, 0], 'fill') + `${x} ${y} ${w} ${h} re ${prim.filled ? 'f' : 'S'}\n`;
      } else {
        out +=
          colorOp([0, 0, 0], 'stroke') +
          `0.5 w\n` +
          `${fmt(xPt(prim.x1))} ${fmt(yUp(prim.y1))} m\n` +
          `${fmt(xPt(prim.x2))} ${fmt(yUp(prim.y2))} l S\n`;
      }
    }
  }

  return out;
}

/**
 * Generates a pure vector PDF 1.4 single-page document.
 * No image XObjects, no DCTDecode — only drawing operators.
 */
export function generatePureVectorPdf(
  paths: VectorPdfItem[],
  pageWidthMm: number,
  pageHeightMm: number,
  armsLayout?: ArmsMarkLayout,
): Blob {
  const content = buildVectorPdfContent(paths, pageWidthMm, pageHeightMm, armsLayout);
  const ptWidth = fmt(pageWidthMm * MM_TO_PT);
  const ptHeight = fmt(pageHeightMm * MM_TO_PT);

  const bodies = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ptWidth} ${ptHeight}] /Contents 4 0 R >>`,
    `<< /Length ${content.length} >>\nstream\n${content}endstream`,
  ];

  return assemblePdf(bodies).blob;
}
