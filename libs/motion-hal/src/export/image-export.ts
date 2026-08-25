/**
 * High-resolution print export: renders cut geometry + ARMS registration marks
 * onto a print-DPI canvas and encodes PNG/JPEG/BMP/TIFF/PDF.
 *
 * DOM-dependent (canvas); all pure math lives in computePrintDimensions and
 * the encoders so it stays unit-testable under Node.
 */

import type { ArmsMarkLayout } from '../drivers/arms-marks.js';
import { encodeBMP, encodeTIFF } from './encoders.js';
import { assemblePdf } from './pdf-core.js';
import { PX_PER_MM } from '../spooler/spooler.js';

export { PX_PER_MM };

export type HighResExportFormat = 'png' | 'jpeg' | 'bmp' | 'tiff' | 'pdf';
export type PrintDpi = 150 | 300 | 600;

export interface PrintPath {
  /** Polyline points in canvas pixels (96 DPI, y-down). */
  points: Array<{ x: number; y: number }>;
  closed: boolean;
}

export interface HighResExportOptions {
  widthMm: number;
  heightMm: number;
  dpi: PrintDpi;
  format: HighResExportFormat;
  includeRegistrationMarks: boolean;
  armsLayout?: ArmsMarkLayout;
  backgroundColor?: string; // default '#ffffff'
}

export interface PrintDimensions {
  widthPx: number;
  heightPx: number;
  pxPerMm: number;
}

/** Floor formula from the print spec: px = floor(mm × DPI / 25.4). */
export function computePrintDimensions(
  widthMm: number,
  heightMm: number,
  dpi: PrintDpi,
): PrintDimensions {
  const pxPerMm = dpi / 25.4;
  return {
    widthPx: Math.floor(widthMm * pxPerMm),
    heightPx: Math.floor(heightMm * pxPerMm),
    pxPerMm,
  };
}

/**
 * Renders paths + registration marks at target DPI and encodes to a Blob.
 * Registration mark primitives are drawn in pure #000000 over the background.
 */
export async function renderHighResArtworkStream(
  paths: PrintPath[],
  options: HighResExportOptions,
): Promise<Blob> {
  const {
    widthMm, heightMm, dpi, format,
    includeRegistrationMarks, armsLayout,
    backgroundColor = '#ffffff',
  } = options;

  const dims = computePrintDimensions(widthMm, heightMm, dpi);
  const canvas = document.createElement('canvas');
  canvas.width = dims.widthPx;
  canvas.height = dims.heightPx;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Failed to create 2D canvas context for print export');

  ctx.fillStyle = backgroundColor;
  ctx.fillRect(0, 0, dims.widthPx, dims.heightPx);

  // Draw everything in mm space; one scale matrix maps mm → device px exactly.
  ctx.save();
  const scale = dims.pxPerMm;
  ctx.scale(scale, scale);

  for (const path of paths) {
    if (path.points.length < 2) continue;
    ctx.beginPath();
    ctx.moveTo(path.points[0]!.x / PX_PER_MM, path.points[0]!.y / PX_PER_MM);
    for (let i = 1; i < path.points.length; i++) {
      ctx.lineTo(path.points[i]!.x / PX_PER_MM, path.points[i]!.y / PX_PER_MM);
    }
    if (path.closed) ctx.closePath();
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 0.25; // hairline in mm — survives 150 DPI without clogging fine detail
    ctx.stroke();
  }

  if (includeRegistrationMarks && armsLayout) {
    // Optical fiducials must be 100% key black on white — no alpha blending.
    ctx.fillStyle = '#000000';
    ctx.strokeStyle = '#000000';
    ctx.lineCap = 'butt';
    for (const prim of armsLayout.geometry) {
      if (prim.kind === 'circle') {
        ctx.beginPath();
        ctx.arc(prim.cx, prim.cy, prim.r, 0, Math.PI * 2);
        if (prim.filled) ctx.fill();
        else { ctx.lineWidth = prim.r / 3; ctx.stroke(); }
      } else if (prim.kind === 'square') {
        if (prim.filled) ctx.fillRect(prim.x, prim.y, prim.w, prim.h);
        else { ctx.lineWidth = 0.3; ctx.strokeRect(prim.x, prim.y, prim.w, prim.h); }
      } else {
        ctx.beginPath();
        ctx.moveTo(prim.x1, prim.y1);
        ctx.lineTo(prim.x2, prim.y2);
        ctx.lineWidth = 0.5;
        ctx.stroke();
      }
    }
  }

  ctx.restore();

  if (format === 'png') {
    return await canvasToBlob(canvas, 'image/png');
  }
  if (format === 'jpeg') {
    return await canvasToBlob(canvas, 'image/jpeg', 0.95);
  }

  const imageData = ctx.getImageData(0, 0, dims.widthPx, dims.heightPx);

  if (format === 'bmp') {
    return new Blob([encodeBMP({ width: dims.widthPx, height: dims.heightPx, data: imageData.data }, dpi)], { type: 'image/bmp' });
  }
  if (format === 'tiff') {
    return new Blob([encodeTIFF({ width: dims.widthPx, height: dims.heightPx, data: imageData.data }, dpi)], { type: 'image/tiff' });
  }
  if (format === 'pdf') {
    const jpegUrl = canvas.toDataURL('image/jpeg', 0.95);
    return buildImagePdf(jpegUrl, dims.widthPx, dims.heightPx, widthMm, heightMm);
  }

  throw new Error(`Unsupported export format: ${format}`);
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error(`Canvas encode failed for ${type}`))),
      type,
      quality,
    );
  });
}

/**
 * Wraps a JPEG data URL into a minimal valid PDF 1.4 (single page, DCTDecode
 * image XObject). Byte offsets for the xref table are computed while emitting
 * objects — hardcoded offsets are the classic hand-rolled-PDF failure mode.
 */
export function buildImagePdf(
  jpegDataUrl: string,
  imageWidthPx: number,
  imageHeightPx: number,
  widthMm: number,
  heightMm: number,
): Blob {
  const ptWidth = ((widthMm * 72) / 25.4).toFixed(2);
  const ptHeight = ((heightMm * 72) / 25.4).toFixed(2);

  const base64 = jpegDataUrl.slice(jpegDataUrl.indexOf(',') + 1);
  const binary = atob(base64);
  const jpegBytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) jpegBytes[i] = binary.charCodeAt(i);

  const contentStream = `q\n${ptWidth} 0 0 ${ptHeight} 0 0 cm\n/Img1 Do\nQ\n`;
  const encoder = new TextEncoder();
  const dict =
    `<< /Type /XObject /Subtype /Image /Width ${imageWidthPx} /Height ${imageHeightPx} ` +
    `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`;
  const dictBytes = encoder.encode(dict);

  // Single Uint8Array body: dictionary + raw JPEG; assembler appends
  // endstream/endobj for binary bodies.
  const imageBody = new Uint8Array(dictBytes.length + jpegBytes.length);
  imageBody.set(dictBytes, 0);
  imageBody.set(jpegBytes, dictBytes.length);

  return assemblePdf([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ptWidth} ${ptHeight}] ` +
      `/Contents 4 0 R /Resources << /XObject << /Img1 5 0 R >> >> >>`,
    `<< /Length ${contentStream.length} >>\nstream\n${contentStream}endstream`,
    imageBody,
  ]).blob;
}
