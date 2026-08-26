// ─────────────────────────────────────────────────────────────────────────────
// PlotSync Design Studio — Export Dialog
// SVG/PNG image export plus device spool streams (HP-GL/2, GP-GL, G-code)
// with drag-knife compensation and ARMS mark parity.
// ─────────────────────────────────────────────────────────────────────────────

import React, { useCallback } from 'react';
import { useCanvasStore } from '../store/canvas-store.js';
import type { CanvasShape } from '../engine/canvas-operations.js';
import { textShapeFontSizePx } from '../engine/canvas-operations.js';
import { collectCutPaths, buildSpoolContours, weldCutPaths } from '../engine/toolpath-export.js';
import { buildSpoolStream, renderHighResArtworkStream, generatePureVectorPdf, PX_PER_MM } from '@titan/motion-hal';
import type { VectorPdfItem, VectorPdfAnchor } from '@titan/motion-hal';
import type { SpoolerFormat, PrintDpi } from '@titan/motion-hal';

const CUTTER_SETTINGS_KEY = 'titan-plotsync.cutter-settings.v1';
const REG_MARKS_KEY = 'titan-plotsync.regmarks.v1';

type ImageFormat = 'svg' | 'png';
type PrintFormat = 'pdf' | 'tiff' | 'jpeg' | 'bmp';
type ExportFormat = ImageFormat | SpoolerFormat | PrintFormat;

const IMAGE_FORMATS: ExportFormat[] = ['svg', 'png'];
const PRINT_FORMATS: ExportFormat[] = ['pdf', 'tiff', 'jpeg', 'bmp'];
const SPOOL_EXTENSIONS: Record<SpoolerFormat, string> = {
  hpgl2: 'hpgl',
  gpgl: 'gpgl',
  gcode: 'gcode',
  plt: 'plt',
  rml1: 'rml',
  dmpl: 'dmp',
};
const PRINT_EXTENSIONS: Record<PrintFormat, string> = {
  pdf: 'pdf',
  tiff: 'tiff',
  jpeg: 'jpg',
  bmp: 'bmp',
};

interface Props {
  visible: boolean;
  onClose: () => void;
}

function isImageFormat(format: ExportFormat): format is ImageFormat {
  return IMAGE_FORMATS.includes(format);
}

function isPrintFormat(format: ExportFormat): format is PrintFormat {
  return PRINT_FORMATS.includes(format);
}

function shapesToSVG(shapes: CanvasShape[], w: number, h: number): string {
  const parts: string[] = [];
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`);

  const appendShape = (shape: CanvasShape) => {
    const fill = shape.fill === 'transparent' ? 'none' : shape.fill;
    const stroke = shape.stroke === 'transparent' ? 'none' : shape.stroke;
    const transform = shape.rotation ? ` transform="rotate(${(shape.rotation * 180) / Math.PI} ${shape.x + shape.width / 2} ${shape.y + shape.height / 2})"` : '';
    const style = ` fill="${fill}" stroke="${stroke}" stroke-width="${shape.strokeWidth}" opacity="${shape.opacity}"`;

    switch (shape.type) {
      case 'rect':
        parts.push(`  <rect x="${shape.x}" y="${shape.y}" width="${shape.width}" height="${shape.height}"${style}${transform}/>`);
        break;
      case 'ellipse': {
        const cx = shape.x + shape.width / 2;
        const cy = shape.y + shape.height / 2;
        parts.push(`  <ellipse cx="${cx}" cy="${cy}" rx="${shape.width / 2}" ry="${shape.height / 2}"${style}${transform}/>`);
        break;
      }
      case 'line':
        if (shape.points.length >= 2) {
          parts.push(`  <line x1="${shape.points[0]!.x}" y1="${shape.points[0]!.y}" x2="${shape.points[1]!.x}" y2="${shape.points[1]!.y}"${style}${transform}/>`);
        }
        break;
      case 'path': {
        if (shape.pathSegments.length === 0) break;
        let d = `M ${shape.pathSegments[0]!.anchor.x} ${shape.pathSegments[0]!.anchor.y}`;
        for (let i = 1; i < shape.pathSegments.length; i++) {
          const prev = shape.pathSegments[i - 1]!;
          const curr = shape.pathSegments[i]!;
          if (prev.handleOut || curr.handleIn) {
            const h1 = prev.handleOut ?? prev.anchor;
            const h2 = curr.handleIn ?? curr.anchor;
            d += ` C ${h1.x} ${h1.y} ${h2.x} ${h2.y} ${curr.anchor.x} ${curr.anchor.y}`;
          } else {
            d += ` L ${curr.anchor.x} ${curr.anchor.y}`;
          }
        }
        if (shape.closed) d += ' Z';
        parts.push(`  <path d="${d}"${style}${transform}/>`);
        break;
      }
      case 'text': {
        const px = textShapeFontSizePx(shape);
        const anchorAttr = shape.typography?.textAlign === 'center'
          ? ' text-anchor="middle"'
          : shape.typography?.textAlign === 'right' ? ' text-anchor="end"' : '';
        const baselineX = shape.typography?.textAlign === 'center' ? shape.x + shape.width / 2
          : shape.typography?.textAlign === 'right' ? shape.x + shape.width : shape.x;
        const spacingAttr = shape.typography && shape.typography.letterSpacingMm !== 0
          ? ` letter-spacing="${(shape.typography.letterSpacingMm * PX_PER_MM).toFixed(3)}"` : '';
        parts.push(`  <text x="${baselineX}" y="${shape.y + px}" font-size="${px}" font-family="${shape.fontFamily}"${spacingAttr}${anchorAttr}${style}${transform}>${escapeXml(shape.text)}</text>`);
        break;
      }
      case 'image':
        if (shape.asset) {
          parts.push(`  <image href="${escapeXml(shape.asset.dataUrl)}" x="${shape.x}" y="${shape.y}" width="${shape.width}" height="${shape.height}" preserveAspectRatio="none"${transform}/>`);
        }
        break;
      case 'group':
        parts.push(`  <g${transform} opacity="${shape.opacity}">`);
        for (const child of shape.childShapes ?? []) appendShape(child);
        parts.push('  </g>');
        break;
    }
  };

  for (const shape of shapes) appendShape(shape);

  parts.push('</svg>');
  return parts.join('\n');
}

function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export const ExportDialog: React.FC<Props> = ({ visible, onClose }) => {
  const shapes = useCanvasStore((s) => s.shapes);
  const artboardW = useCanvasStore((s) => s.artboardW);
  const artboardH = useCanvasStore((s) => s.artboardH);

  const [format, setFormat] = React.useState<ExportFormat>('svg');
  const [scale, setScale] = React.useState(2);
  const [speed, setSpeed] = React.useState(300);
  const [force, setForce] = React.useState(100);
  const [printDpi, setPrintDpi] = React.useState<PrintDpi>(300);

  // Parity with dispatch + preview: registration marks ride along only when
  // the operator opted in for manual-alignment workflows.
  const regMarksIncluded = React.useMemo(() => {
    try {
      const marks = JSON.parse(window.localStorage.getItem(REG_MARKS_KEY) ?? '{}') as {
        includeInCutFile?: boolean;
      };
      return marks.includeInCutFile === true;
    } catch {
      return false;
    }
  }, []);

  const buildSpoolText = useCallback((): string => {
    const cutter = (() => {
      try {
        return JSON.parse(window.localStorage.getItem(CUTTER_SETTINGS_KEY) ?? '{}') as {
          bladeOffsetMm?: number;
          overcutMm?: number;
        };
      } catch {
        return {};
      }
    })();
    const offsetMm = typeof cutter.bladeOffsetMm === 'number' ? cutter.bladeOffsetMm : 0;
    const overcutMm = typeof cutter.overcutMm === 'number' ? cutter.overcutMm : 0.2;

    // Spooler contract: compensate in millimetre space, spool in millimetres.
    // Weld first — union is identity on disjoint loops, only overlaps merge.
    const { paths: cutPaths } = weldCutPaths(
      collectCutPaths(shapes, [], { includeRegistrationMarks: regMarksIncluded }),
    );
    const contours = buildSpoolContours(cutPaths, offsetMm, overcutMm);

    const stream = buildSpoolStream(
      { contours, artboard: { widthPx: artboardW, heightPx: artboardH } },
      {
        format: format as SpoolerFormat,
        originPosition: 'bottom-left',
        speedMmPerSecond: speed,
        force,
        bladeOffsetMm: offsetMm,
      },
    );
    return stream.chunks.join('');
  }, [shapes, artboardW, artboardH, format, speed, force, regMarksIncluded]);

  const exportFile = useCallback(async () => {
    if (isImageFormat(format)) {
      if (format === 'svg') {
        const svg = shapesToSVG(shapes, artboardW, artboardH);
        const blob = new Blob([svg], { type: 'image/svg+xml' });
        downloadBlob(blob, 'titan-export.svg');
      } else {
        // PNG: render to canvas then download
        const canvas = document.createElement('canvas');
        canvas.width = artboardW * scale;
        canvas.height = artboardH * scale;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.scale(scale, scale);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, artboardW, artboardH);
        // Render SVG to canvas via Image
        const svg = shapesToSVG(shapes, artboardW, artboardH);
        const img = new Image();
        const svgBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
        const url = URL.createObjectURL(svgBlob);
        img.onload = () => {
          ctx.drawImage(img, 0, 0, artboardW, artboardH);
          URL.revokeObjectURL(url);
          canvas.toBlob((blob) => {
            if (blob) downloadBlob(blob, 'titan-export.png');
          }, 'image/png');
        };
        img.src = url;
      }
    } else if (isPrintFormat(format)) {
      const cutPaths = collectCutPaths(shapes, [], { includeRegistrationMarks: regMarksIncluded });
      if (format === 'pdf') {
        // Pure vector PDF: reads RAW shape handle geometry (never collectCutPaths,
        // which stays blade-flattened for the spooler). Registration marks are
        // ordinary shapes, so the walker picks them up under the same opt-in.
        downloadBlob(
          generatePureVectorPdf(
            shapesToVectorPdfItems(shapes, regMarksIncluded),
            artboardW / PX_PER_MM,
            artboardH / PX_PER_MM,
          ),
          'titan-print.pdf',
        );
      } else {
        // Raster pipeline: cut geometry rendered as pure #000000 hairlines at
        // print DPI on white. Marks already arrive as shapes, so the layout
        // must not be drawn twice.
        const blob = await renderHighResArtworkStream(cutPaths, {
          widthMm: artboardW / PX_PER_MM,
          heightMm: artboardH / PX_PER_MM,
          dpi: printDpi,
          format,
          includeRegistrationMarks: false,
        });
        downloadBlob(blob, `titan-print.${PRINT_EXTENSIONS[format]}`);
      }
    } else {
      const text = buildSpoolText();
      downloadBlob(new Blob([text], { type: 'text/plain' }), `plot_job.${SPOOL_EXTENSIONS[format as SpoolerFormat]}`);
    }
    onClose();
  }, [format, scale, shapes, artboardW, artboardH, printDpi, regMarksIncluded, onClose, buildSpoolText]);

  if (!visible) return null;

  return (
    <div className="ps-modal-overlay" onClick={onClose}>
      <div className="ps-modal" onClick={(e) => e.stopPropagation()}>
        <div className="ps-modal-header">
          <span>Export Design</span>
          <button className="ps-modal-close" onClick={onClose}>×</button>
        </div>
        <div className="ps-modal-body">
          <label className="ps-export-label">
            Format
            <select value={format} onChange={(e) => setFormat(e.target.value as ExportFormat)}>
              <optgroup label="Image">
                <option value="svg">SVG (Vector)</option>
                <option value="png">PNG (Raster)</option>
              </optgroup>
              <optgroup label="Print file (registration-ready)">
                <option value="pdf">PDF (Pure Vector)</option>
                <option value="tiff">TIFF (Uncompressed 24-bit)</option>
                <option value="jpeg">JPEG (High Quality)</option>
                <option value="bmp">BMP (Windows Bitmap)</option>
              </optgroup>
              <optgroup label="Cutter file (compensated)">
                <option value="hpgl2">HP-GL/2 (.hpgl)</option>
                <option value="gpgl">GP-GL (.gpgl)</option>
                <option value="gcode">G-code (.gcode)</option>
                <option value="plt">Generic HP-GL (.plt)</option>
              </optgroup>
            </select>
          </label>
          {isPrintFormat(format) && (
            <label className="ps-export-label">
              Print resolution
              <select value={printDpi} onChange={(e) => setPrintDpi(Number(e.target.value) as PrintDpi)}>
                <option value={150}>150 DPI (Draft)</option>
                <option value={300}>300 DPI (Print)</option>
                <option value={600}>600 DPI (Fine)</option>
              </select>
            </label>
          )}
          {isImageFormat(format) ? (
            format === 'png' && (
              <label className="ps-export-label">
                Scale
                <select value={scale} onChange={(e) => setScale(Number(e.target.value))}>
                  <option value={1}>1×</option>
                  <option value={2}>2×</option>
                  <option value={3}>3×</option>
                  <option value={4}>4×</option>
                </select>
              </label>
            )
          ) : (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <label className="ps-export-label">
                  Speed (mm/s)
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    value={speed}
                    onChange={(e) => setSpeed(Math.max(1, Number(e.target.value) || 1))}
                    style={{ width: '100%', marginTop: 4, padding: '4px 8px' }}
                  />
                </label>
                <label className="ps-export-label">
                  Force (g)
                  <input
                    type="number"
                    min={0}
                    max={600}
                    value={force}
                    onChange={(e) => setForce(Math.max(0, Number(e.target.value) || 0))}
                    style={{ width: '100%', marginTop: 4, padding: '4px 8px' }}
                  />
                </label>
              </div>
              <div className="ps-export-info">
                Blade offset compensation is applied from the cutter setup
                (origin bottom-left; registration marks{' '}
                {regMarksIncluded ? 'included' : 'excluded'}).
              </div>
            </>
          )}
          <div className="ps-export-info">
            Artboard: {artboardW} × {artboardH}px
            {format === 'png' && ` → ${artboardW * scale} × ${artboardH * scale}px`}
            {isPrintFormat(format) &&
              ` → ${Math.floor((artboardW / PX_PER_MM) * (printDpi / 25.4))} × ` +
              `${Math.floor((artboardH / PX_PER_MM) * (printDpi / 25.4))}px @ ${printDpi} DPI`}
            {isPrintFormat(format) && regMarksIncluded && ' · registration marks included in #000'}
          </div>
        </div>
        <div className="ps-modal-footer">
          <button className="ps-btn ps-btn-ghost" onClick={onClose}>Cancel</button>
          <button className="ps-btn ps-btn-primary" onClick={exportFile}>Export</button>
        </div>
      </div>
    </div>
  );
};

/** Circle Bézier constant: handle offset = κ × radius for a quarter arc. */
const BEZIER_KAPPA = 0.552284749831;

const mm = (px: number) => px / PX_PER_MM;

/**
 * Walks raw CanvasShape geometry into vector-PDF items, preserving cubic
 * handles end-to-end. Rectangles map to exact 4-anchor closed curves (no
 * handles — straight spans); ellipses use the κ quarter-circle approximation.
 * Text/image shapes are skipped; groups recurse. Registration-mark shapes are
 * included only when the operator opted in.
 */
function shapesToVectorPdfItems(shapes: CanvasShape[], includeRegMarks: boolean): VectorPdfItem[] {
  const items: VectorPdfItem[] = [];

  const pushAnchors = (anchors: VectorPdfAnchor[], closed: boolean) => {
    if (anchors.length >= 2) items.push({ anchors, closed });
  };

  const walk = (shape: CanvasShape) => {
    if (shape.isRegistrationMark && !includeRegMarks) return;

    switch (shape.type) {
      case 'path':
        pushAnchors(
          shape.pathSegments.map((seg) => ({
            x: mm(seg.anchor.x),
            y: mm(seg.anchor.y),
            handleIn: seg.handleIn
              ? { x: mm(seg.handleIn.x), y: mm(seg.handleIn.y) }
              : null,
            handleOut: seg.handleOut
              ? { x: mm(seg.handleOut.x), y: mm(seg.handleOut.y) }
              : null,
          })),
          shape.closed,
        );
        break;
      case 'rect':
        pushAnchors(
          [
            { x: mm(shape.x), y: mm(shape.y) },
            { x: mm(shape.x + shape.width), y: mm(shape.y) },
            { x: mm(shape.x + shape.width), y: mm(shape.y + shape.height) },
            { x: mm(shape.x), y: mm(shape.y + shape.height) },
          ],
          true,
        );
        break;
      case 'ellipse': {
        const cx = shape.x + shape.width / 2;
        const cy = shape.y + shape.height / 2;
        const rx = shape.width / 2;
        const ry = shape.height / 2;
        const kx = rx * BEZIER_KAPPA;
        const ky = ry * BEZIER_KAPPA;
        // Four anchors at the compass points, handles tangent to the rim.
        pushAnchors(
          [
            { x: mm(cx - rx), y: mm(cy), handleIn: { x: mm(cx - rx), y: mm(cy - ky) }, handleOut: { x: mm(cx - rx), y: mm(cy + ky) } },
            { x: mm(cx), y: mm(cy + ry), handleIn: { x: mm(cx - kx), y: mm(cy + ry) }, handleOut: { x: mm(cx + kx), y: mm(cy + ry) } },
            { x: mm(cx + rx), y: mm(cy), handleIn: { x: mm(cx + rx), y: mm(cy + ky) }, handleOut: { x: mm(cx + rx), y: mm(cy - ky) } },
            { x: mm(cx), y: mm(cy - ry), handleIn: { x: mm(cx + kx), y: mm(cy - ry) }, handleOut: { x: mm(cx - kx), y: mm(cy - ry) } },
          ],
          true,
        );
        break;
      }
      case 'line':
        pushAnchors(
          [
            { x: mm(shape.points[0]!.x), y: mm(shape.points[0]!.y) },
            { x: mm(shape.points[1]!.x), y: mm(shape.points[1]!.y) },
          ],
          false,
        );
        break;
      case 'group':
        for (const child of shape.childShapes ?? []) walk(child);
        break;
      default:
        break; // text/image have no cut-relevant vector outline
    }
  };

  for (const shape of shapes) walk(shape);
  return items;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
