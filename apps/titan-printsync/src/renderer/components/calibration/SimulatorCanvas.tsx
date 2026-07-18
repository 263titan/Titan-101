// ─────────────────────────────────────────────────────────────────────────────
// SimulatorCanvas — Canvas-based viewport with hidi/step/tune modes
// ─────────────────────────────────────────────────────────────────────────────

import { useRef, useEffect, useCallback } from 'react';
import { useCalibrationStore } from '../../store/calibration-store.js';

export function SimulatorCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef<number>(0);
  const simTimeRef = useRef(0);
  const lastTimeRef = useRef(0);
  const fpsCountRef = useRef(0);
  const fpsTimeRef = useRef(0);
  const fpsRef = useRef(60);

  const simMode = useCalibrationStore((s) => s.simMode);
  const filterMode = useCalibrationStore((s) => s.filterMode);
  const phase = useCalibrationStore((s) => s.phase);

  const stateRef = useRef({ simMode, filterMode, phase });
  stateRef.current = { simMode, filterMode, phase };

  // Read physics params directly from store snapshot in the animation loop
  const getStoreState = useCallback(() => useCalibrationStore.getState(), []);

  const animate = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const now = performance.now();
    const dt = lastTimeRef.current ? (now - lastTimeRef.current) / 1000 : 0.016;
    lastTimeRef.current = now;
    simTimeRef.current += dt;

    // FPS counter
    fpsCountRef.current++;
    if (now - fpsTimeRef.current > 1000) {
      fpsRef.current = Math.round((fpsCountRef.current * 1000) / (now - fpsTimeRef.current));
      fpsCountRef.current = 0;
      fpsTimeRef.current = now;
    }

    const w = canvas.width;
    const h = canvas.height;
    const t = simTimeRef.current;
    const s = getStoreState();

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#09090b';
    ctx.fillRect(0, 0, w, h);

    switch (stateRef.current.simMode) {
      case 'hidi':
        renderHidi(ctx, w, h, t, s);
        break;
      case 'step':
        renderStep(ctx, w, h, t, s);
        break;
      case 'tune':
        renderTune(ctx, w, h, t, s);
        break;
    }

    // HUD overlay
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.beginPath();
    ctx.roundRect(8, h - 60, 180, 52, 8);
    ctx.fill();
    ctx.font = '10px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#6b7280';
    ctx.fillText('FPS:', 16, h - 44);
    ctx.fillStyle = '#34d399';
    ctx.fillText(String(fpsRef.current), 40, h - 44);
    ctx.fillStyle = '#6b7280';
    ctx.fillText('REGISTER:', 16, h - 28);
    ctx.fillStyle = '#60a5fa';
    ctx.fillText(`0x2F1B (${stateRef.current.simMode.toUpperCase()})`, 76, h - 28);

    const delayNs = ((s.offset * 1e-6) / s.velocity) * 1e9;
    ctx.fillStyle = '#6b7280';
    ctx.fillText('DELAY:', 16, h - 14);
    ctx.fillStyle = '#fbbf24';
    ctx.fillText(`${delayNs.toFixed(1)} ns`, 54, h - 14);

    frameRef.current = requestAnimationFrame(animate);
  }, [getStoreState]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    if (!parent) return;

    const resize = () => {
      const rect = parent.getBoundingClientRect();
      canvas.width = rect.width;
      canvas.height = rect.height;
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(parent);

    frameRef.current = requestAnimationFrame(animate);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frameRef.current);
    };
  }, [animate]);

  return (
    <div className="relative w-full h-full bg-zinc-950 overflow-hidden rounded-xl border border-slate-800">
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full block" />
    </div>
  );
}

// ── HIDI-Align Render ────────────────────────────────────────────────────────

function renderHidi(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  s: ReturnType<typeof useCalibrationStore.getState>,
) {
  const cx = w / 2;
  const cy = h / 2;
  const lineCount = 18;
  const spacing = Math.min(36, w / (lineCount + 2));
  const lineH = h * 0.3;

  // Binarize mode background
  if (s.filterMode === 'otsu') {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);
  }

  // Baseline
  ctx.strokeStyle = s.filterMode === 'otsu' ? '#fff' : '#1e293b';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, cy - 2);
  ctx.lineTo(w, cy - 2);
  ctx.stroke();

  // Forward pass (L→R blue)
  ctx.save();
  ctx.lineWidth = 3;
  ctx.strokeStyle = s.filterMode === 'otsu' ? '#fff' : '#3b82f6';
  ctx.beginPath();
  for (let i = -lineCount / 2; i <= lineCount / 2; i++) {
    const x = cx + i * spacing;
    ctx.moveTo(x, cy - lineH);
    ctx.lineTo(x, cy - 8);
  }
  ctx.stroke();
  ctx.restore();

  // Reverse pass (R→L green) with offset
  ctx.save();
  ctx.lineWidth = 3;
  ctx.strokeStyle = s.filterMode === 'otsu' ? '#fff' : '#10b981';
  ctx.beginPath();
  for (let i = -lineCount / 2; i <= lineCount / 2; i++) {
    const x = cx + i * spacing + s.offset;
    ctx.moveTo(x, cy + 8);
    ctx.lineTo(x, cy + lineH);
  }
  ctx.stroke();
  ctx.restore();

  // Hough overlay
  if (s.filterMode === 'hough') {
    const scanX = cx + Math.sin(t * 2) * spacing * 3;
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(scanX, 8);
    ctx.lineTo(scanX, h - 8);
    ctx.stroke();

    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(scanX, cy, 4, 0, Math.PI * 2);
    ctx.fill();

    // Tracking boxes
    for (let i = -lineCount / 2; i <= lineCount / 2; i++) {
      const x1 = cx + i * spacing;
      const x2 = x1 + s.offset;
      ctx.fillStyle = 'rgba(59,130,246,0.08)';
      ctx.fillRect(x1 - 4, cy - lineH, 8, lineH - 8);
      ctx.fillStyle = 'rgba(16,185,129,0.08)';
      ctx.fillRect(x2 - 4, cy + 8, 8, lineH - 8);
    }

    ctx.font = '10px "JetBrains Mono", monospace';
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.textAlign = 'center';
    ctx.fillText(`HOUGH DELTA: ${s.offset.toFixed(2)} μm`, cx, cy - lineH - 8);
  }

  // Step 1 mechanical overlay
  if (s.phase === 1) {
    renderMechanicalOverlay(ctx, w, h, s.headTilt);
  }
}

function renderMechanicalOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  tilt: number,
) {
  const cx = w / 2;
  const cy = h / 2;

  ctx.fillStyle = 'rgba(0,0,0,0.82)';
  ctx.fillRect(0, 0, w, h);

  // Magnifying loupe
  ctx.strokeStyle = '#3b82f6';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, Math.min(100, w * 0.15), 0, Math.PI * 2);
  ctx.stroke();

  // Crosshair
  ctx.strokeStyle = 'rgba(59,130,246,0.4)';
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(cx - 140, cy);
  ctx.lineTo(cx + 140, cy);
  ctx.moveTo(cx, cy - 140);
  ctx.lineTo(cx, cy + 140);
  ctx.stroke();
  ctx.setLineDash([]);

  // Tilted head
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((tilt * Math.PI) / 180);
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(-50, -30, 100, 60, 6);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 8px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('TITAN-A1', 0, -15);
  ctx.restore();

  // Instructions
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 11px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`HEAD TILT: ${tilt.toFixed(2)}°`, cx, cy + Math.min(130, h * 0.2));
  ctx.font = '10px Inter, sans-serif';
  ctx.fillStyle = '#9ca3af';
  ctx.fillText('Adjust micro-screws to achieve < 3μm parallelism', cx, cy + Math.min(148, h * 0.22));

  // Screw buttons
  drawButton(ctx, cx - 140, cy + Math.min(70, h * 0.1), 'Screw A (−)', '#1e293b', '#3b82f6');
  drawButton(ctx, cx + 140, cy + Math.min(70, h * 0.1), 'Screw B (+)', '#1e293b', '#3b82f6');
}

function drawButton(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  label: string,
  bg: string,
  border: string,
) {
  ctx.fillStyle = bg;
  ctx.strokeStyle = border;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x - 45, y - 14, 90, 28, 5);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 9px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, x, y + 3);
}

// ── Step-Align Render ────────────────────────────────────────────────────────

function renderStep(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  s: ReturnType<typeof useCalibrationStore.getState>,
) {
  const cy = h / 2;
  const speedFactor = (t / 4) % 1;

  // Platen surface
  ctx.fillStyle = '#111827';
  ctx.fillRect(40, 16, w - 80, h - 32);

  // Grid tracks
  ctx.strokeStyle = 'rgba(255,255,255,0.04)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 50; x < w - 50; x += 40) {
    ctx.moveTo(x, 16);
    ctx.lineTo(x, h - 16);
  }
  ctx.stroke();

  // Step-advance margin dots
  const tensionEffect = (s.tension / 60) * 3;
  for (let row = 0; row < 6; row++) {
    const baseY = 30 + row * 50 + speedFactor * 50;
    if (baseY < h - 20) {
      const drift = Math.sin(row * 0.5 + t) * tensionEffect;
      ctx.fillStyle = '#3b82f6';
      ctx.beginPath();
      ctx.arc(70 + drift, baseY, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(w - 70 + drift, baseY, 3, 0, Math.PI * 2);
      ctx.fill();

      // Camera targeting rings
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(70 + drift, baseY, 8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(w - 70 + drift, baseY, 8, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Vacuum tension zone
  ctx.fillStyle = 'rgba(16,185,129,0.1)';
  ctx.fillRect(100, cy - 25, w - 200, 50);
  ctx.strokeStyle = '#10b981';
  ctx.lineWidth = 1;
  ctx.strokeRect(100, cy - 25, w - 200, 50);

  ctx.fillStyle = '#fff';
  ctx.font = 'bold 10px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`VACUUM TENSION: ${s.tension}N (COMPENSATED)`, w / 2, cy + 3);

  // Label
  ctx.font = '10px "JetBrains Mono", monospace';
  ctx.fillStyle = '#6b7280';
  ctx.textAlign = 'left';
  ctx.fillText(`μ-Feed: ${(s.tension * 0.001).toFixed(3)} mm`, 50, h - 24);
}

// ── Tune Render (Piezo Waveform) ─────────────────────────────────────────────

function renderTune(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  s: ReturnType<typeof useCalibrationStore.getState>,
) {
  const cx = w / 2;
  const cy = h / 2;
  const slewPhase = Math.sin(t * 2) * 0.5 + 0.5;

  // Chamber walls
  ctx.fillStyle = '#1e293b';
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 2;

  ctx.beginPath();
  ctx.moveTo(cx - 70, cy - 50);
  ctx.lineTo(cx - 25, cy + 10);
  ctx.lineTo(cx - 12, cy + 50);
  ctx.lineTo(cx - 12, cy + 55);
  ctx.lineTo(cx - 70, cy + 55);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(cx + 70, cy - 50);
  ctx.lineTo(cx + 25, cy + 10);
  ctx.lineTo(cx + 12, cy + 50);
  ctx.lineTo(cx + 12, cy + 55);
  ctx.lineTo(cx + 70, cy + 55);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Piezo crystal
  const deflection = slewPhase * 14;
  ctx.fillStyle = '#3b82f6';
  ctx.strokeStyle = '#1d4ed8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - 60, cy - 70);
  ctx.quadraticCurveTo(cx, cy - 70 + deflection, cx + 60, cy - 70);
  ctx.lineTo(cx + 60, cy - 50);
  ctx.quadraticCurveTo(cx, cy - 50 + deflection, cx - 60, cy - 50);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#fff';
  ctx.font = 'bold 8px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('PIEZO CRYSTAL', cx, cy - 60);

  // Ink fluid
  ctx.fillStyle = 'rgba(59,130,246,0.3)';
  const fluidTop = cy + 10 + slewPhase * 15;
  ctx.fillRect(cx - 10, fluidTop, 20, cy + 50 - fluidTop);

  // Droplet
  const dropY = cy + 55 + slewPhase * 70;
  if (dropY < cy + 110) {
    ctx.fillStyle = 'rgba(59,130,246,0.85)';
    ctx.beginPath();
    ctx.arc(cx, dropY, 7 - slewPhase * 3, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = '#3b82f6';
    ctx.beginPath();
    ctx.arc(cx, dropY, 4, 0, Math.PI * 2);
    ctx.fill();

    if (s.gap > 2.0) {
      ctx.fillStyle = 'rgba(239,68,68,0.7)';
      ctx.beginPath();
      ctx.arc(cx, dropY - 20, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = 'bold 8px Inter, sans-serif';
      ctx.fillStyle = '#ef4444';
      ctx.textAlign = 'left';
      ctx.fillText('SATELLITE MIST', cx + 20, dropY - 18);
    }
  }

  // Waveform envelope
  const waveY = h - 80;
  const waveW = Math.min(300, w * 0.4);
  const waveH = 50;
  const waveX = cx - waveW / 2;

  ctx.strokeStyle = '#3b82f6';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(waveX, waveY + waveH);
  ctx.lineTo(waveX + waveW * 0.25, waveY);
  ctx.lineTo(waveX + waveW * 0.65, waveY);
  ctx.lineTo(waveX + waveW, waveY + waveH);
  ctx.stroke();

  ctx.font = '8px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#60a5fa';
  ctx.fillText('SLEW', waveX + waveW * 0.12, waveY - 6);
  ctx.fillStyle = '#34d399';
  ctx.fillText('HOLD', waveX + waveW * 0.45, waveY - 6);
  ctx.fillStyle = '#a78bfa';
  ctx.fillText('FALL', waveX + waveW * 0.82, waveY - 6);

  // Param labels
  ctx.textAlign = 'left';
  ctx.font = '9px "JetBrains Mono", monospace';
  ctx.fillStyle = '#6b7280';
  ctx.fillText(`GAP: ${s.gap.toFixed(1)}mm`, 16, 24);
}
