import { useRef, useEffect, useCallback } from 'react';
import { useCanvasStore } from '../store/canvas-store.js';

const RULER_SIZE = 24;
const PPM = 3.779528;
const TARGET_TICK_PX = 80;

function dynamicTickStep(scalePxPerMm: number): { step: number; bigStep: number } {
  if (scalePxPerMm <= 0) return { step: 100, bigStep: 500 };
  const raw = TARGET_TICK_PX / scalePxPerMm;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / p;
  let step: number;
  if (f < 1.5) step = 1 * p;
  else if (f < 3.5) step = 2 * p;
  else if (f < 7.5) step = 5 * p;
  else step = 10 * p;
  let bigStep: number;
  if (f < 1.5) bigStep = 5 * p;
  else if (f < 3.5) bigStep = 10 * p;
  else if (f < 7.5) bigStep = 20 * p;
  else bigStep = 50 * p;
  return { step, bigStep };
}

function formatMmLabel(val: number): string {
  if (Math.abs(val) >= 1000) return `${(val / 1000).toFixed(1)}m`;
  if (Number.isInteger(val)) return String(val);
  return val.toFixed(1);
}

function HorizontalRuler() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const zoom = useCanvasStore((s) => s.zoom);
  const panX = useCanvasStore((s) => s.panX);
  const panY = useCanvasStore((s) => s.panY);
  const mediaW = useCanvasStore((s) => s.mediaW);
  const mediaH = useCanvasStore((s) => s.mediaH);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    const dpr = window.devicePixelRatio || 1;
    const scale = zoom * PPM;
    const viewW = w / dpr;

    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = '#0a0f12';
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(38,52,58,0.4)';
    ctx.fillRect(0, h - 1, w, 1);

    const zeroPx = viewW / 2;
    const startMm = -(zeroPx + panX) / scale - mediaW / 2;
    const endMm = (viewW - zeroPx - panX) / scale - mediaW / 2;

    const { step, bigStep } = dynamicTickStep(scale);

    ctx.font = '9px "Inter", system-ui, sans-serif';
    ctx.textAlign = 'center';

    for (let val = Math.floor(startMm / step) * step; val <= endMm; val += step) {
      const screenX = zeroPx + panX + (mediaW / 2 + val) * scale;
      if (screenX < -20 || screenX > viewW + 20) continue;

      const isBig = Math.abs(val % bigStep) < step * 0.1;
      const tickH = isBig ? 12 : 5;

      ctx.fillStyle = isBig ? 'rgba(157,175,181,0.5)' : 'rgba(157,175,181,0.2)';
      ctx.fillRect(screenX * dpr, (h - tickH) * dpr, 1, tickH * dpr);

      if (isBig) {
        ctx.fillStyle = 'rgba(157,175,181,0.45)';
        ctx.fillText(formatMmLabel(val), screenX * dpr, (h - 14) * dpr);
      }
    }

    const bedCenter = zeroPx + panX;
    const bedLeft = bedCenter - (mediaW / 2) * scale;
    const bedRight = bedCenter + (mediaW / 2) * scale;
    ctx.fillStyle = 'rgba(31,138,109,0.4)';
    if (bedLeft > 0 && bedLeft < w) ctx.fillRect(bedLeft * dpr, 0, 1, h * dpr);
    if (bedRight > 0 && bedRight < w) ctx.fillRect(bedRight * dpr, 0, 1, h * dpr);
  }, [zoom, panX, panY, mediaW, mediaH]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const parent = canvas.parentElement;
    if (!parent) return;
    const ro = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const { width } = entry.contentRect;
      canvas.width = width * dpr;
      canvas.height = RULER_SIZE * dpr;
      canvas.style.width = `${width}px`;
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
    />
  );
}

function VerticalRuler() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const zoom = useCanvasStore((s) => s.zoom);
  const panX = useCanvasStore((s) => s.panX);
  const panY = useCanvasStore((s) => s.panY);
  const mediaW = useCanvasStore((s) => s.mediaW);
  const mediaH = useCanvasStore((s) => s.mediaH);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    const dpr = window.devicePixelRatio || 1;
    const scale = zoom * PPM;
    const viewH = h / dpr;

    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = '#0a0f12';
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(38,52,58,0.4)';
    ctx.fillRect(w - 1, 0, 1, h);

    const zeroPy = viewH / 2;
    const startMm = -(zeroPy + panY) / scale - mediaH / 2;
    const endMm = (viewH - zeroPy - panY) / scale - mediaH / 2;

    const { step, bigStep } = dynamicTickStep(scale);

    ctx.font = '9px "Inter", system-ui, sans-serif';
    ctx.textAlign = 'right';

    for (let val = Math.floor(startMm / step) * step; val <= endMm; val += step) {
      const screenY = zeroPy + panY + (mediaH / 2 + val) * scale;
      if (screenY < -20 || screenY > viewH + 20) continue;

      const isBig = Math.abs(val % bigStep) < step * 0.1;
      const tickW = isBig ? 12 : 5;

      ctx.fillStyle = isBig ? 'rgba(157,175,181,0.5)' : 'rgba(157,175,181,0.2)';
      ctx.fillRect((w - tickW) * dpr, screenY * dpr, tickW * dpr, 1);

      if (isBig) {
        ctx.save();
        ctx.fillStyle = 'rgba(157,175,181,0.45)';
        ctx.translate((w - 14) * dpr, screenY * dpr);
        ctx.rotate(-Math.PI / 2);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(formatMmLabel(val), 0, 0);
        ctx.restore();
      }
    }

    const bedCenterY = zeroPy + panY;
    const bedTop = bedCenterY - (mediaH / 2) * scale;
    const bedBottom = bedCenterY + (mediaH / 2) * scale;
    ctx.fillStyle = 'rgba(31,138,109,0.4)';
    if (bedTop > 0 && bedTop < h) ctx.fillRect(0, bedTop * dpr, w, 1);
    if (bedBottom > 0 && bedBottom < h) ctx.fillRect(0, bedBottom * dpr, w, 1);
  }, [zoom, panX, panY, mediaW, mediaH]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const parent = canvas.parentElement;
    if (!parent) return;
    const ro = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const { height } = entry.contentRect;
      canvas.width = RULER_SIZE * dpr;
      canvas.height = height * dpr;
      canvas.style.width = `${RULER_SIZE}px`;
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
    />
  );
}

function RulerCorner() {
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

export { HorizontalRuler, VerticalRuler, RulerCorner };
