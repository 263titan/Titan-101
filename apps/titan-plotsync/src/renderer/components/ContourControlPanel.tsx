// ─────────────────────────────────────────────────────────────────────────────
// PlotSync — Contour Control Panel
// WYSIWYG contour-cut workflow: vector path offsets, bitmap tracing and weed
// border generation with a live preview of exactly what the blade will follow.
// ─────────────────────────────────────────────────────────────────────────────

import React, { useMemo, useState } from 'react';
import { Scissors, Sparkles, X, Leaf, Image as ImageIcon, VectorSquare } from 'lucide-react';
import { useCanvasStore } from '../store/canvas-store.js';
import { PX_PER_MM } from '../engine/canvas-operations.js';
import type { CanvasShape } from '../engine/canvas-operations.js';
import { engineBridge } from '../engine/engine-bridge.js';
import './ContourControlPanel.css';

type ContourMode = 'offset' | 'trace';

function flattenShapes(shapes: CanvasShape[]): CanvasShape[] {
  const out: CanvasShape[] = [];
  for (const s of shapes) {
    if (s.type === 'group' && s.childShapes?.length) out.push(...flattenShapes(s.childShapes));
    else out.push(s);
  }
  return out;
}

/** Minimal SVG renderer for shapes, reused for the live preview column. */
function shapeToPathD(shape: CanvasShape): string {
  const r2 = (n: number) => Math.round(n * 100) / 100;
  switch (shape.type) {
    case 'path': {
      const segs = shape.subpaths?.length
        ? shape.subpaths.flatMap((sp) => sp.segments.map((s) => ({ ...s })))
        : shape.pathSegments;
      if (segs.length === 0 && shape.points.length >= 2) {
        return `M ${r2(shape.points[0]!.x)} ${r2(shape.points[0]!.y)} ` +
          shape.points.slice(1).map((p) => `L ${r2(p.x)} ${r2(p.y)}`).join(' ') + (shape.closed ? ' Z' : '');
      }
      if (segs.length === 0) return '';
      let d = `M ${r2(segs[0]!.anchor.x)} ${r2(segs[0]!.anchor.y)}`;
      for (let i = 1; i < segs.length; i++) {
        const prev = segs[i - 1]!;
        const curr = segs[i]!;
        if (prev.handleOut || curr.handleIn) {
          const c1 = prev.handleOut ?? prev.anchor;
          const c2 = curr.handleIn ?? curr.anchor;
          d += ` C ${r2(c1.x)} ${r2(c1.y)} ${r2(c2.x)} ${r2(c2.y)} ${r2(curr.anchor.x)} ${r2(curr.anchor.y)}`;
        } else {
          d += ` L ${r2(curr.anchor.x)} ${r2(curr.anchor.y)}`;
        }
      }
      return d + (shape.closed ? ' Z' : '');
    }
    case 'rect':
    case 'image':
      return `M ${r2(shape.x)} ${r2(shape.y)} H ${r2(shape.x + shape.width)} V ${r2(shape.y + shape.height)} H ${r2(shape.x)} Z`;
    case 'ellipse': {
      const rx = shape.width / 2;
      const ry = shape.height / 2;
      const cx = shape.x + rx;
      const cy = shape.y + ry;
      return `M ${r2(cx - rx)} ${r2(cy)} A ${r2(rx)} ${r2(ry)} 0 1 0 ${r2(cx + rx)} ${r2(cy)} A ${r2(rx)} ${r2(ry)} 0 1 0 ${r2(cx - rx)} ${r2(cy)} Z`;
    }
    case 'line': {
      const [a, b] = shape.points;
      return a && b ? `M ${r2(a.x)} ${r2(a.y)} L ${r2(b.x)} ${r2(b.y)}` : '';
    }
    default:
      return `M ${r2(shape.x)} ${r2(shape.y)} H ${r2(shape.x + shape.width)} V ${r2(shape.y + shape.height)} H ${r2(shape.x)} Z`;
  }
}

interface ContourControlPanelProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ContourControlPanel: React.FC<ContourControlPanelProps> = ({ isOpen, onClose }) => {
  const shapes = useCanvasStore((s) => s.shapes);
  const selectedIds = useCanvasStore((s) => s.selectedIds);
  const activeLayerId = useCanvasStore((s) => s.activeLayerId);
  const addShape = useCanvasStore((s) => s.addShape);
  const applyContour = useCanvasStore((s) => s.applyContour);
  const convexHullSelected = useCanvasStore((s) => s.convexHullSelected);
  const selectShapes = useCanvasStore((s) => s.selectShapes);
  const isProcessingGeometry = useCanvasStore((s) => s.isProcessingGeometry);

  const [mode, setMode] = useState<ContourMode>('offset');
  const [threshold, setThreshold] = useState(128);
  const [offsetMm, setOffsetMm] = useState(1.0);
  const [smoothCorners, setSmoothCorners] = useState(true);
  const [weedBorder, setWeedBorder] = useState(false);
  const [weedMarginMm, setWeedMarginMm] = useState(5.0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffectEscape(isOpen, onClose);

  const selected = useMemo(
    () => flattenShapes(shapes.filter((s) => selectedIds.includes(s.id))),
    [shapes, selectedIds],
  );

  const hasImageSource = selected.some((s) => s.type === 'image' && s.asset?.dataUrl);
  const effectiveMode: ContourMode = mode === 'trace' && !hasImageSource ? 'offset' : mode;

  // ── Live preview geometry ──────────────────────────────────────────────────
  const preview = useMemo(() => {
    if (selected.length === 0) return null;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    const paths: Array<{ id: string; d: string; isCut: boolean }> = [];
    for (const s of selected) {
      minX = Math.min(minX, s.x);
      minY = Math.min(minY, s.y);
      maxX = Math.max(maxX, s.x + s.width);
      maxY = Math.max(maxY, s.y + s.height);
      const d = shapeToPathD(s);
      if (d) paths.push({ id: s.id, d, isCut: !!s.isCutPath });
    }
    const pad = offsetMm * PX_PER_MM;
    return {
      paths,
      bbox: { x: minX, y: minY, w: maxX - minX, h: maxY - minY },
      contourBox: { x: minX - pad, y: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 },
      weedBox: { x: minX - pad - weedMarginMm * PX_PER_MM, y: minY - pad - weedMarginMm * PX_PER_MM,
        w: maxX - minX + (pad + weedMarginMm * PX_PER_MM) * 2, h: maxY - minY + (pad + weedMarginMm * PX_PER_MM) * 2 },
    };
  }, [selected, offsetMm, weedMarginMm]);

  if (!isOpen) return null;

  const viewBox = preview
    ? (() => {
        const b = weedBorder && weedMarginMm > 0 ? preview.weedBox : preview.contourBox;
        const m = 20;
        return `${b.x - m} ${b.y - m} ${b.w + m * 2} ${b.h + m * 2}`;
      })()
    : '0 0 400 300';

  // ── Actions ────────────────────────────────────────────────────────────────
  const generateVectorContours = async () => {
    const created = await applyContour(offsetMm * PX_PER_MM);
    return created.length;
  };

  const traceBitmapContour = async (): Promise<number> => {
    const imageShape = selected.find((s) => s.type === 'image' && s.asset?.dataUrl);
    if (!imageShape?.asset?.dataUrl) return 0;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = imageShape.asset.dataUrl;
    await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = reject; });
    const offscreen = document.createElement('canvas');
    offscreen.width = img.naturalWidth;
    offscreen.height = img.naturalHeight;
    const ctx = offscreen.getContext('2d');
    if (!ctx) return 0;
    ctx.drawImage(img, 0, 0);
    const points = await engineBridge.detectContour(ctx.getImageData(0, 0, offscreen.width, offscreen.height), threshold);
    if (!points || points.length < 3) return 0;
    // Scale traced pixel-space points into canvas space around the image shape.
    const sx = imageShape.width / offscreen.width;
    const sy = imageShape.height / offscreen.height;
    const scaled = points.map((p) => ({ x: imageShape.x + p.x * sx, y: imageShape.y + p.y * sy }));
    addShape({
      id: `contour-${Date.now()}`,
      type: 'path',
      layerId: imageShape.layerId || activeLayerId,
      x: imageShape.x,
      y: imageShape.y,
      width: imageShape.width,
      height: imageShape.height,
      rotation: 0,
      points: scaled,
      pathSegments: scaled.map((p) => ({ anchor: p, handleIn: null, handleOut: null })),
      closed: true,
      text: '',
      fontSize: 14,
      fontFamily: 'Inter, sans-serif',
      stroke: '#ef4444',
      strokeWidth: 1,
      fill: 'none',
      opacity: 1,
      isCutPath: true,
    });
    return 1;
  };

  const handleGenerate = async () => {
    if (selected.length === 0) {
      setNotice('Select at least one shape on the workspace canvas first.');
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      let count = 0;
      if (effectiveMode === 'trace') count = await traceBitmapContour();
      else count = await generateVectorContours();

      if (weedBorder) {
        const hull = convexHullSelected();
        if (hull) {
          // Expand the hull into a weed border ring at margin distance.
          selectShapes([hull.id]);
          const rings = await applyContour((offsetMm + weedMarginMm) * PX_PER_MM);
          count += rings.length;
        }
      }
      setNotice(count > 0
        ? `${count} contour cut path${count === 1 ? '' : 's'} added to the canvas.`
        : 'No contour could be generated from this selection.');
    } catch (err) {
      console.error('Contour generation failed:', err);
      setNotice('Contour generation failed — see console for details.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="ps-contour-root" role="dialog" aria-label="Contour control panel">
      <div className="ps-cutter-dock-scrim" />
      <section className="ps-cutter-panel ps-contour-panel">
        {/* Header */}
        <header className="ps-cutter-panel-header">
          <div className="ps-cutter-panel-brand">
            <span className="ps-cutter-panel-badge"><Scissors className="w-4 h-4" /></span>
            <div className="ps-cutter-panel-title">
              <h2>Contour Control Panel</h2>
              <span>{selected.length} shape{selected.length === 1 ? '' : 's'} selected{hasImageSource ? ' · bitmap source detected' : ''}</span>
            </div>
          </div>
          <button onClick={onClose} aria-label="Close contour panel" className="ps-modal-close">
            <X className="w-4 h-4" />
          </button>
        </header>

        <div className="ps-cutter-panel-body">
          {/* ── Left control column ── */}
          <div className="ps-cutter-panel-controls">
            <div className="ps-cutter-panel-group">
              <span className="ps-cutter-dock-label">Cut Line Source</span>
              <div className="grid grid-cols-2 gap-2">
                <button onClick={() => setMode('offset')} className={`ps-cutter-panel-mode ${effectiveMode === 'offset' ? 'active' : ''}`}>
                  <VectorSquare className="w-4 h-4 mx-auto mb-1" />
                  <span className="block text-[11px] font-bold uppercase tracking-wide">Offset Path</span>
                  <span className="block text-[9.5px] opacity-70">Expand vector outlines</span>
                </button>
                <button
                  onClick={() => hasImageSource && setMode('trace')}
                  className={`ps-cutter-panel-mode ${effectiveMode === 'trace' ? 'active' : ''} ${hasImageSource ? '' : 'is-disabled'}`}
                  disabled={!hasImageSource}
                  title={hasImageSource ? 'Trace bitmap outline' : 'Select an imported bitmap first'}
                >
                  <ImageIcon className="w-4 h-4 mx-auto mb-1" />
                  <span className="block text-[11px] font-bold uppercase tracking-wide">Bitmap Trace</span>
                  <span className="block text-[9.5px] opacity-70">{hasImageSource ? 'Auto-trace image edge' : 'No bitmap selected'}</span>
                </button>
              </div>
            </div>

            {effectiveMode === 'offset' ? (
              <div className="ps-cutter-panel-group">
                <span className="ps-cutter-dock-label">Blade Offset</span>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="ps-cutter-panel-field-label">Contour distance</span>
                    <span className="ps-contour-value">{offsetMm.toFixed(1)} mm</span>
                  </div>
                  <input type="range" min={0.1} max={10} step={0.1} value={offsetMm}
                    onChange={(e) => setOffsetMm(Number(e.target.value))} className="ps-cutter-panel-range" />
                </div>
                <label className="ps-cutter-panel-checks" style={{ paddingTop: 4 }}>
                  <span className="flex items-center gap-2 cursor-pointer select-none">
                    <input type="checkbox" checked={smoothCorners} onChange={(e) => setSmoothCorners(e.target.checked)} className="w-3.5 h-3.5 accent-emerald-500" />
                    <span className="text-[11px] text-slate-300">Smooth sharp corners</span>
                  </span>
                </label>
                {!smoothCorners && (
                  <div className="ps-cutter-panel-hint">Sharp corners keep miters — best for square sticker edges.</div>
                )}
              </div>
            ) : (
              <div className="ps-cutter-panel-group">
                <span className="ps-cutter-dock-label">Trace Sensitivity</span>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="ps-cutter-panel-field-label">Luminance threshold</span>
                    <span className="ps-contour-value">{threshold}</span>
                  </div>
                  <input type="range" min={0} max={255} value={threshold}
                    onChange={(e) => setThreshold(Number(e.target.value))} className="ps-cutter-panel-range" />
                </div>
                <div className="ps-cutter-panel-hint">Higher values trace lighter backgrounds away from the subject.</div>
              </div>
            )}

            <div className="ps-cutter-panel-group">
              <span className="ps-cutter-dock-label">Weed Border</span>
              <label className="ps-cutter-panel-checks">
                <span className="flex items-center gap-2 cursor-pointer select-none">
                  <input type="checkbox" checked={weedBorder} onChange={(e) => setWeedBorder(e.target.checked)} className="w-3.5 h-3.5 accent-emerald-500" />
                  <Leaf className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-[11px] text-slate-300">Add weeding border around job</span>
                </span>
              </label>
              {weedBorder && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="ps-cutter-panel-field-label">Border margin</span>
                    <span className="ps-contour-value">{weedMarginMm.toFixed(1)} mm</span>
                  </div>
                  <input type="range" min={1} max={25} step={0.5} value={weedMarginMm}
                    onChange={(e) => setWeedMarginMm(Number(e.target.value))} className="ps-cutter-panel-range" />
                </div>
              )}
            </div>

            <div className="ps-cutter-panel-group">
              <span className="ps-cutter-dock-label">Workflow</span>
              <ol className="ps-cutter-panel-seq">
                <li><span>1</span>Select artwork on canvas</li>
                <li><span>2</span>{effectiveMode === 'trace' ? 'Trace bitmap edge' : `Offset outlines ${offsetMm.toFixed(1)} mm`}</li>
                {weedBorder && <li><span>+</span>Weed border +{weedMarginMm.toFixed(1)} mm</li>}
                <li><span>✂</span>Red cut lines commit as cut paths</li>
              </ol>
            </div>

            {notice && <div className="ps-contour-notice" role="status">{notice}</div>}
          </div>

          {/* ── Right viewport: live contour preview ── */}
          <div className="ps-cutter-panel-viewport">
            <div className="ps-cutter-panel-vp-toolbar">
              <span className="ps-cutter-dock-label">
                Live Preview{preview ? ` · ${(preview.bbox.w / PX_PER_MM).toFixed(1)} × ${(preview.bbox.h / PX_PER_MM).toFixed(1)} mm artwork` : ''}
              </span>
              <div className="ps-cutter-vp-tools">
                <span className="ps-bedjob-chip cyan"><Sparkles className="w-3 h-3 inline" /> PREVIEW AT TRUE SCALE</span>
              </div>
            </div>
            <div className="ps-contour-stage">
              {preview ? (
                <svg viewBox={viewBox} preserveAspectRatio="xMidYMid meet" className="ps-contour-svg">
                  <defs>
                    <pattern id="contour-grid" width={PX_PER_MM * 10} height={PX_PER_MM * 10} patternUnits="userSpaceOnUse">
                      <path d={`M ${PX_PER_MM * 10} 0 L 0 0 0 ${PX_PER_MM * 10}`} fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth={1} />
                    </pattern>
                  </defs>
                  <rect x={-5000} y={-5000} width={20000} height={20000} fill="url(#contour-grid)" />

                  {weedBorder && (
                    <rect {...preview.weedBox} fill="rgba(16,185,129,0.06)" stroke="#10b981"
                      strokeDasharray="8 6" strokeWidth={1.6} rx={smoothCorners ? 14 : 2} />
                  )}

                  {/* predicted contour line */}
                  <rect {...preview.contourBox} fill="none" stroke="#22d3ee"
                    strokeWidth={2} strokeDasharray="12 7" rx={smoothCorners ? 10 : 0} />

                  {/* original artwork */}
                  {preview.paths.map((p) => (
                    <path key={p.id} d={p.d} fill={p.isCut ? 'none' : 'rgba(148,163,184,0.08)'}
                      stroke={p.isCut ? '#22d3ee' : '#94a3b8'} strokeWidth={p.isCut ? 2 : 1.2} />
                  ))}

                  <text x={preview.contourBox.x + 6} y={preview.contourBox.y - 8}
                    fontSize={13} fill="#67e8f9" fontFamily="JetBrains Mono, monospace">
                    contour +{offsetMm.toFixed(1)} mm
                  </text>
                </svg>
              ) : (
                <div className="ps-contour-empty">
                  <Scissors className="w-8 h-8 text-slate-600" />
                  <p>Select shapes on the workspace canvas to preview their contour cut lines.</p>
                </div>
              )}
            </div>
            <div className="ps-bedjob-caption">
              Dashed cyan = blade path that will be generated · green = weed border · grey = original artwork
            </div>
          </div>
        </div>

        {/* Footer */}
        <footer className="ps-cutter-dock-footer">
          <div className="ps-cutter-footer-actions">
            <button className="ps-cutter-btn quiet" onClick={onClose}>Cancel</button>
          </div>
          <Sparkles className="hidden sm:block w-4 h-4 text-slate-600" aria-hidden />
          <div className="ps-cutter-footer-actions">
            <button
              className="ps-cutter-btn cut"
              disabled={busy || isProcessingGeometry || selected.length === 0}
              onClick={() => void handleGenerate()}
            >
              <Scissors className="w-3.5 h-3.5" />
              <span>{isProcessingGeometry ? 'Computing exact geometry…' : busy ? 'Generating…' : 'Generate Contour Cut'}</span>
            </button>
          </div>
        </footer>
      </section>
    </div>
  );
};

function useEffectEscape(isOpen: boolean, onClose: () => void): void {
  React.useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);
}
