// ─────────────────────────────────────────────────────────────────────────────
// SpectralGamutView — 2D CIELab a*b* gamut boundary visualization
// ─────────────────────────────────────────────────────────────────────────────

import { useEffect, useRef, useCallback } from 'react';
import { useCalibrationStore } from '../../store/calibration-store.js';

export function SpectralGamutView() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gamutComputing = useCalibrationStore((s) => s.gamutComputing);
  const setGamutComputing = useCalibrationStore((s) => s.setGamutComputing);
  const gamutBoundary = useCalibrationStore((s) => s.gamutBoundary);
  const setGamutBoundary = useCalibrationStore((s) => s.setGamutBoundary);

  const computeGamut = useCallback(async () => {
    setGamutComputing(true);
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const api = (window as any).titanPrintsync;
      if (!api?.colorvision?.estimateSpectral) {
        // Generate synthetic gamut for demo
        const points = generateSyntheticGamut();
        setGamutBoundary(points);
        return;
      }

      const points: Array<{ a: number; b: number; L: number }> = [];
      // Sample 2000 random recipes for gamut boundary
      for (let i = 0; i < 2000; i++) {
        const c = Math.random() * 100;
        const m = Math.random() * 100;
        const y = Math.random() * 100;
        const k = Math.random() * 50;
        try {
          const result = await api.colorvision.estimateSpectral(
            null,
            new Uint8Array([c, m, y, k, 0, 0, 0]),
            'coated_white',
          );
          if (result.spectralReflectance?.length > 0) {
            const lab = await api.colorvision.spectralToLab(result.spectralReflectance);
            if (lab) {
              points.push({ a: lab.a, b: lab.b, L: lab.l });
            }
          }
        } catch { /* skip failed samples */ }
      }
      setGamutBoundary(points);
    } finally {
      setGamutComputing(false);
    }
  }, [setGamutBoundary, setGamutComputing]);

  // Draw gamut
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rect = canvas.parentElement?.getBoundingClientRect();
    if (!rect) return;
    canvas.width = rect.width;
    canvas.height = rect.height;

    const w = canvas.width;
    const h = canvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const scale = Math.min(w, h) / 200; // ±100 range → pixel scale

    // Background
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, w, h);

    // Grid
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 0.5;
    for (let v = -100; v <= 100; v += 20) {
      ctx.beginPath();
      ctx.moveTo(cx + v * scale, 0);
      ctx.lineTo(cx + v * scale, h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, cy + v * scale);
      ctx.lineTo(w, cy + v * scale);
      ctx.stroke();
    }

    // Axes
    ctx.strokeStyle = 'rgba(255,255,255,0.15)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, cy);
    ctx.lineTo(w, cy);
    ctx.moveTo(cx, 0);
    ctx.lineTo(cx, h);
    ctx.stroke();

    // Axis labels
    ctx.font = '9px "JetBrains Mono", monospace';
    ctx.fillStyle = '#6b7280';
    ctx.textAlign = 'center';
    ctx.fillText('a*', cx, h - 4);
    ctx.save();
    ctx.translate(10, cy);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText('b*', 0, 0);
    ctx.restore();

    // Gamut points
    if (gamutBoundary.length > 0) {
      // Draw convex hull
      const hull = computeConvexHull(gamutBoundary);
      ctx.fillStyle = 'rgba(59,130,246,0.08)';
      ctx.strokeStyle = 'rgba(59,130,246,0.4)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      hull.forEach((p, i) => {
        const px = cx + p.a * scale;
        const py = cy - p.b * scale;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Draw all points
      gamutBoundary.forEach((p) => {
        const px = cx + p.a * scale;
        const py = cy - p.b * scale;
        ctx.fillStyle = 'rgba(96,165,250,0.3)';
        ctx.beginPath();
        ctx.arc(px, py, 1.5, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    // Origin label
    ctx.fillStyle = '#475569';
    ctx.font = '8px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('0,0', cx + 8, cy - 6);
  }, [gamutBoundary]);

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm h-full flex flex-col">
      <div className="flex items-center justify-between mb-3">
        <h3 className="font-bold text-xs text-slate-200 flex items-center gap-1.5">
          <span className="material-icons text-sm text-blue-400">palette</span>
          Spectral Gamut View
        </h3>
        <button
          onClick={computeGamut}
          disabled={gamutComputing}
          className="text-[10px] px-2.5 py-1 bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white rounded font-bold transition-all"
        >
          {gamutComputing ? 'Computing...' : 'Recompute'}
        </button>
      </div>
      <div className="flex-1 relative min-h-0">
        <canvas ref={canvasRef} className="absolute inset-0 w-full h-full rounded-lg" />
      </div>
      <div className="text-[9px] text-slate-600 mt-2 text-center">
        CIELab a*b* chromaticity projection · {gamutBoundary.length} samples
      </div>
    </div>
  );
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function generateSyntheticGamut(): Array<{ a: number; b: number; L: number }> {
  const pts: Array<{ a: number; b: number; L: number }> = [];
  for (let i = 0; i < 3000; i++) {
    const angle = Math.random() * Math.PI * 2;
    const radius = Math.random() * 80;
    const L = 20 + Math.random() * 70;
    pts.push({
      a: Math.cos(angle) * radius * (0.5 + Math.random() * 0.5),
      b: Math.sin(angle) * radius * (0.5 + Math.random() * 0.5),
      L,
    });
  }
  return pts;
}

interface Point2D {
  a: number;
  b: number;
  L: number;
}

function computeConvexHull(points: Point2D[]): Point2D[] {
  if (points.length < 3) return points;

  const sorted = [...points].sort((a, b) => a.a - b.a || a.b - b.b);
  const cross = (O: Point2D, A: Point2D, B: Point2D) =>
    (A.a - O.a) * (B.b - O.b) - (A.b - O.b) * (B.a - O.a);

  const lower: Point2D[] = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }

  const upper: Point2D[] = [];
  for (const p of sorted.reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }

  return lower.slice(0, -1).concat(upper.slice(0, -1));
}
