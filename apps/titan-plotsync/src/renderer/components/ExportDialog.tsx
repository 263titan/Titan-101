// ─────────────────────────────────────────────────────────────────────────────
// PlotSync Design Studio — Export Dialog
// SVG and PNG export with artboard dimensions and settings.
// ─────────────────────────────────────────────────────────────────────────────

import React, { useCallback } from 'react';
import { useCanvasStore } from '../store/canvas-store.js';
import type { CanvasShape, Point2D } from '../engine/canvas-operations.js';

interface Props {
  visible: boolean;
  onClose: () => void;
}

function shapesToSVG(shapes: CanvasShape[], w: number, h: number): string {
  const parts: string[] = [];
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`);

  for (const shape of shapes) {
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
      case 'text':
        parts.push(`  <text x="${shape.x}" y="${shape.y + shape.fontSize}" font-size="${shape.fontSize}" font-family="${shape.fontFamily}"${style}${transform}>${escapeXml(shape.text)}</text>`);
        break;
      case 'group':
        // Groups: render children inline
        break;
    }
  }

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

  const [format, setFormat] = React.useState<'svg' | 'png'>('svg');
  const [scale, setScale] = React.useState(2);

  const exportFile = useCallback(() => {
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
    onClose();
  }, [format, scale, shapes, artboardW, artboardH, onClose]);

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
            <select value={format} onChange={(e) => setFormat(e.target.value as 'svg' | 'png')}>
              <option value="svg">SVG (Vector)</option>
              <option value="png">PNG (Raster)</option>
            </select>
          </label>
          {format === 'png' && (
            <label className="ps-export-label">
              Scale
              <select value={scale} onChange={(e) => setScale(Number(e.target.value))}>
                <option value={1}>1×</option>
                <option value={2}>2×</option>
                <option value={3}>3×</option>
                <option value={4}>4×</option>
              </select>
            </label>
          )}
          <div className="ps-export-info">
            Artboard: {artboardW} × {artboardH}px
            {format === 'png' && ` → ${artboardW * scale} × ${artboardH * scale}px`}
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
