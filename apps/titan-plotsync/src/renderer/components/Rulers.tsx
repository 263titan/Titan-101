import React, { useRef, useEffect, useCallback } from 'react';
import { useCanvasStore } from '../store/canvas-store.js';

const TICK_MAJOR = 100;
const TICK_MINOR = 10;
const RULER_SIZE = 24;

export function HorizontalRuler() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const zoom = useCanvasStore((s) => s.zoom);
  const panX = useCanvasStore((s) => s.panX);
  const panY = useCanvasStore((s) => s.panY);
  const artboardW = useCanvasStore((s) => s.artboardW);
  const artboardH = useCanvasStore((s) => s.artboardH);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    const dpr = window.devicePixelRatio || 1;

    ctx.clearRect(0, 0, w, h);

    // Background
    ctx.fillStyle = '#0a0f12';
    ctx.fillRect(0, 0, w, h);

    // Bottom border
    ctx.fillStyle = 'rgba(38,52,58,0.4)';
    ctx.fillRect(0, h - 1, w, 1);

    // Compute visible range in canvas coords
    const viewW = w / dpr;
    const centerX = viewW / 2 + panX;
    const artboardLeft = centerX - (artboardW * zoom) / 2;
    const artboardRight = centerX + (artboardW * zoom) / 2;

    const step = zoom >= 0.5 ? TICK_MINOR : zoom >= 0.2 ? 50 : TICK_MAJOR;
    const bigStep = zoom >= 0.5 ? TICK_MAJOR : zoom >= 0.2 ? 100 : 500;

    const startCanvasX = -panX / zoom + artboardW / 2 - (viewW / 2) / zoom;
    const endCanvasX = -panX / zoom + artboardW / 2 + (viewW / 2) / zoom;

    ctx.font = '9px "Inter", system-ui, sans-serif';
    ctx.textAlign = 'center';

    for (let val = Math.floor(startCanvasX / step) * step; val <= endCanvasX; val += step) {
      const screenX = (val - artboardW / 2) * zoom + centerX;
      if (screenX < -20 || screenX > viewW + 20) continue;

      const isBig = val % bigStep === 0;
      const tickH = isBig ? 12 : 5;

      ctx.fillStyle = isBig ? 'rgba(157,175,181,0.5)' : 'rgba(157,175,181,0.2)';
      ctx.fillRect(screenX * dpr, (h - tickH) * dpr, 1, tickH * dpr);

      if (isBig) {
        ctx.fillStyle = 'rgba(157,175,181,0.45)';
        ctx.fillText(String(Math.round(val)), screenX * dpr, (h - 14) * dpr);
      }
    }

    // Artboard bounds markers
    ctx.fillStyle = 'rgba(31,138,109,0.4)';
    const abL = artboardLeft * dpr;
    const abR = artboardRight * dpr;
    if (abL > 0 && abL < w) ctx.fillRect(abL, 0, 1, h * dpr);
    if (abR > 0 && abR < w) ctx.fillRect(abR, 0, 1, h * dpr);
  }, [zoom, panX, panY, artboardW, artboardH]);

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

export function VerticalRuler() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const zoom = useCanvasStore((s) => s.zoom);
  const panX = useCanvasStore((s) => s.panX);
  const panY = useCanvasStore((s) => s.panY);
  const artboardW = useCanvasStore((s) => s.artboardW);
  const artboardH = useCanvasStore((s) => s.artboardH);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    const dpr = window.devicePixelRatio || 1;

    ctx.clearRect(0, 0, w, h);

    // Background
    ctx.fillStyle = '#0a0f12';
    ctx.fillRect(0, 0, w, h);

    // Right border
    ctx.fillStyle = 'rgba(38,52,58,0.4)';
    ctx.fillRect(w - 1, 0, 1, h);

    // Compute visible range
    const viewH = h / dpr;
    const centerY = viewH / 2 + panY;
    const artboardTop = centerY - (artboardH * zoom) / 2;
    const artboardBottom = centerY + (artboardH * zoom) / 2;

    const step = zoom >= 0.5 ? TICK_MINOR : zoom >= 0.2 ? 50 : TICK_MAJOR;
    const bigStep = zoom >= 0.5 ? TICK_MAJOR : zoom >= 0.2 ? 100 : 500;

    const startCanvasY = -panY / zoom + artboardH / 2 - (viewH / 2) / zoom;
    const endCanvasY = -panY / zoom + artboardH / 2 + (viewH / 2) / zoom;

    ctx.font = '9px "Inter", system-ui, sans-serif';
    ctx.textAlign = 'right';

    for (let val = Math.floor(startCanvasY / step) * step; val <= endCanvasY; val += step) {
      const screenY = (val - artboardH / 2) * zoom + centerY;
      if (screenY < -20 || screenY > viewH + 20) continue;

      const isBig = val % bigStep === 0;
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
        ctx.fillText(String(Math.round(val)), 0, 0);
        ctx.restore();
      }
    }

    // Artboard bounds
    ctx.fillStyle = 'rgba(31,138,109,0.4)';
    const abT = artboardTop * dpr;
    const abB = artboardBottom * dpr;
    if (abT > 0 && abT < h) ctx.fillRect(0, abT, w, 1);
    if (abB > 0 && abB < h) ctx.fillRect(0, abB, w, 1);
  }, [zoom, panX, panY, artboardW, artboardH]);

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
