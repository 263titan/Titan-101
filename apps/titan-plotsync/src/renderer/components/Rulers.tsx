import React, { type ReactNode, useRef, useEffect, useCallback } from 'react';
import { useCanvasStore } from '../store/canvas-store.js';

// Physical coordinate system
// ─────────────────────────────────────────────────────────────────────────────
// Internal canvas coordinates are always stored in pixels at 96 dpi.
//   1 mm = 96 / 25.4 ≈ 3.7795 px
//   1 in = 96 px
// The ruler converts pixel coords → physical units before drawing labels.
// ─────────────────────────────────────────────────────────────────────────────

const PX_PER_MM   = 96 / 25.4;
const PX_PER_INCH = 96;
const RULER_SIZE  = 24;

/** Choose a human-friendly step size in physical units given current zoom. */
function chooseMmStep(zoom: number): { minor: number; major: number } {
  // pixel-per-mm on screen = PX_PER_MM * zoom
  const pxPerMm = PX_PER_MM * zoom;
  // We want ~40–80 px between major ticks
  if (pxPerMm >= 16)   return { minor: 1,   major: 10  }; // ≥16× zoom: 1mm / 10mm
  if (pxPerMm >= 8)    return { minor: 2,   major: 10  }; // 8–16×:  2mm / 10mm
  if (pxPerMm >= 4)    return { minor: 5,   major: 50  }; // 4–8×:   5mm / 50mm
  if (pxPerMm >= 2)    return { minor: 10,  major: 50  }; // 2–4×:  10mm / 50mm
  if (pxPerMm >= 0.8)  return { minor: 20,  major: 100 }; // 0.8–2×: 20mm / 100mm
  if (pxPerMm >= 0.4)  return { minor: 50,  major: 500 }; // 0.4–0.8×: 50/500
  return                        { minor: 100, major: 500 };
}

function chooseInchStep(zoom: number): { minor: number; major: number } {
  const pxPerIn = PX_PER_INCH * zoom;
  if (pxPerIn >= 192) return { minor: 0.125, major: 1 };
  if (pxPerIn >= 96)  return { minor: 0.25,  major: 1 };
  if (pxPerIn >= 48)  return { minor: 0.5,   major: 1 };
  if (pxPerIn >= 24)  return { minor: 1,     major: 6 };
  if (pxPerIn >= 12)  return { minor: 2,     major: 12 };
  return                      { minor: 6,     major: 24 };
}

function formatLabel(val: number, unit: 'millimeters' | 'inches'): string {
  if (unit === 'inches') {
    // Show fractions when needed
    return val === Math.round(val) ? String(val) : val.toFixed(3).replace(/\.?0+$/, '');
  }
  return String(Math.round(val));
}

export function HorizontalRuler() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const zoom          = useCanvasStore((s) => s.zoom);
  const panX          = useCanvasStore((s) => s.panX);
  const artboardW     = useCanvasStore((s) => s.artboardW);
  const artboardH     = useCanvasStore((s) => s.artboardH);
  const documentUnit  = useCanvasStore((s) => s.documentUnit);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w   = canvas.width;
    const h   = canvas.height;
    const dpr = window.devicePixelRatio || 1;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#0a0f12';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(38,52,58,0.4)';
    ctx.fillRect(0, h - 1, w, 1);

    // Physical unit helpers
    const isInch = documentUnit === 'inches';
    const pxPerUnit = isInch ? PX_PER_INCH : PX_PER_MM;
    const { minor, major } = isInch ? chooseInchStep(zoom) : chooseMmStep(zoom);

    // Screen geometry
    const viewW    = w / dpr;
    const centerX  = viewW / 2 + panX;

    // Convert viewport extent to physical units
    const startPx  = -panX / zoom - (viewW / 2) / zoom + artboardW / 2;
    const endPx    = -panX / zoom + (viewW / 2) / zoom + artboardW / 2;
    const startUnit = startPx / pxPerUnit;
    const endUnit   = endPx   / pxPerUnit;

    ctx.font = `9px "Inter", system-ui, sans-serif`;
    ctx.textAlign = 'center';

    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const _minorPx = minor * pxPerUnit;
    const firstVal = Math.floor(startUnit / minor) * minor;

    for (let val = firstVal; val <= endUnit + minor; val += minor) {
      // canvas-space pixel position of this physical tick
      const canvasPx  = val * pxPerUnit;
      const screenX   = (canvasPx - artboardW / 2) * zoom + centerX;
      if (screenX < -20 || screenX > viewW + 20) continue;

      const isMajor = Math.abs(val % major) < minor * 0.001;
      const tickH   = isMajor ? 12 : 5;

      ctx.fillStyle = isMajor ? 'rgba(157,175,181,0.55)' : 'rgba(157,175,181,0.22)';
      ctx.fillRect(screenX * dpr, (h - tickH * dpr), 1, tickH * dpr);

      if (isMajor) {
        ctx.fillStyle = 'rgba(157,175,181,0.5)';
        ctx.fillText(formatLabel(val, documentUnit), screenX * dpr, (h - 14) * dpr);
      }
    }

    // Artboard boundary markers
    const abL = (centerX - (artboardW * zoom) / 2) * dpr;
    const abR = (centerX + (artboardW * zoom) / 2) * dpr;
    ctx.fillStyle = 'rgba(31,138,109,0.5)';
    if (abL > 0 && abL < w) ctx.fillRect(abL, 0, 1, h);
    if (abR > 0 && abR < w) ctx.fillRect(abR, 0, 1, h);

    // Unit label (top-left corner area)
    ctx.fillStyle = 'rgba(157,175,181,0.3)';
    ctx.textAlign = 'left';
    ctx.fillText(isInch ? 'in' : 'mm', 4 * dpr, 10 * dpr);
  }, [zoom, panX, artboardW, artboardH, documentUnit]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr    = window.devicePixelRatio || 1;
    const parent = canvas.parentElement;
    if (!parent) return;
    const ro = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const { width } = entry.contentRect;
      canvas.width  = width * dpr;
      canvas.height = RULER_SIZE * dpr;
      canvas.style.width  = `${width}px`;
      canvas.style.height = `${RULER_SIZE}px`;
      draw();
    });
    ro.observe(parent);
    return () => ro.disconnect();
  }, [draw]);

  useEffect(draw, [draw]);

  return (
    <canvas
      ref={canvasRef}
      style={{ display: 'block', width: '100%', height: RULER_SIZE, cursor: 'crosshair' }}
      title={`Horizontal ruler (${documentUnit === 'inches' ? 'inches' : 'millimeters'})`}
    />
  );
}

export function VerticalRuler() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const zoom          = useCanvasStore((s) => s.zoom);
  const panY          = useCanvasStore((s) => s.panY);
  const artboardW     = useCanvasStore((s) => s.artboardW);
  const artboardH     = useCanvasStore((s) => s.artboardH);
  const documentUnit  = useCanvasStore((s) => s.documentUnit);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w   = canvas.width;
    const h   = canvas.height;
    const dpr = window.devicePixelRatio || 1;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#0a0f12';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(38,52,58,0.4)';
    ctx.fillRect(w - 1, 0, 1, h);

    const isInch    = documentUnit === 'inches';
    const pxPerUnit = isInch ? PX_PER_INCH : PX_PER_MM;
    const { minor, major } = isInch ? chooseInchStep(zoom) : chooseMmStep(zoom);

    const viewH   = h / dpr;
    const centerY = viewH / 2 + panY;

    const startPx   = -panY / zoom - (viewH / 2) / zoom + artboardH / 2;
    const endPx     = -panY / zoom + (viewH / 2) / zoom + artboardH / 2;
    const startUnit = startPx / pxPerUnit;
    const endUnit   = endPx   / pxPerUnit;

    ctx.font = `9px "Inter", system-ui, sans-serif`;

    const firstVal = Math.floor(startUnit / minor) * minor;

    for (let val = firstVal; val <= endUnit + minor; val += minor) {
      const canvasPx = val * pxPerUnit;
      const screenY  = (canvasPx - artboardH / 2) * zoom + centerY;
      if (screenY < -20 || screenY > viewH + 20) continue;

      const isMajor = Math.abs(val % major) < minor * 0.001;
      const tickW   = isMajor ? 12 : 5;

      ctx.fillStyle = isMajor ? 'rgba(157,175,181,0.55)' : 'rgba(157,175,181,0.22)';
      ctx.fillRect((w - tickW * dpr), screenY * dpr, tickW * dpr, 1);

      if (isMajor) {
        ctx.save();
        ctx.fillStyle = 'rgba(157,175,181,0.5)';
        ctx.translate((w - 14) * dpr, screenY * dpr);
        ctx.rotate(-Math.PI / 2);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(formatLabel(val, documentUnit), 0, 0);
        ctx.restore();
      }
    }

    // Artboard boundaries
    const abT = (centerY - (artboardH * zoom) / 2) * dpr;
    const abB = (centerY + (artboardH * zoom) / 2) * dpr;
    ctx.fillStyle = 'rgba(31,138,109,0.5)';
    if (abT > 0 && abT < h) ctx.fillRect(0, abT, w, 1);
    if (abB > 0 && abB < h) ctx.fillRect(0, abB, w, 1);
  }, [zoom, panY, artboardW, artboardH, documentUnit]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr    = window.devicePixelRatio || 1;
    const parent = canvas.parentElement;
    if (!parent) return;
    const ro = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const { height } = entry.contentRect;
      canvas.width  = RULER_SIZE * dpr;
      canvas.height = height * dpr;
      canvas.style.width  = `${RULER_SIZE}px`;
      canvas.style.height = `${height}px`;
      draw();
    });
    ro.observe(parent);
    return () => ro.disconnect();
  }, [draw]);

  useEffect(draw, [draw]);

  return (
    <canvas
      ref={canvasRef}
      style={{ display: 'block', width: RULER_SIZE, height: '100%', cursor: 'crosshair' }}
      title={`Vertical ruler (${documentUnit === 'inches' ? 'inches' : 'millimeters'})`}
    />
  );
}

export function RulerCorner() {
  return (
    <div style={{
      width: RULER_SIZE,
      height: RULER_SIZE,
      background: '#0a0f12',
      borderRight: '1px solid rgba(38,52,58,0.4)',
      borderBottom: '1px solid rgba(38,52,58,0.4)',
      flexShrink: 0,
    }} />
  );
}

/**
 * Keeps the horizontal and vertical rulers aligned with the single shared
 * vector canvas.  The studio passes its canvas as the fourth grid child.
 */
export function Rulers({ children }: { children: ReactNode }) {
  return (
    <div className="ps-canvas-with-rulers">
      <RulerCorner />
      <HorizontalRuler />
      <VerticalRuler />
      <div style={{ position: 'relative', minWidth: 0, minHeight: 0 }}>
        {children}
      </div>
    </div>
  );
}
