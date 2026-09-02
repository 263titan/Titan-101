import { useState, useCallback, useRef } from 'react';
import { useWorkspaceStore } from '../state/useWorkspaceStore.js';
import { useCalibrationStore } from '../store/calibration-store.js';
import { useCanvasStore } from '../store/canvas-store.js';
import { CalibrationTool } from './calibration/CalibrationTool.js';
import { InfinitePrintCanvas } from './InfinitePrintCanvas.js';
import { useZebraOverlay } from '../shaders/useZebraOverlay.js';
import { HorizontalRuler, VerticalRuler, RulerCorner } from './Rulers.js';
import { SceneOverlay } from './SceneOverlay.js';
import type { IngestResult } from '../hooks/useArtworkIngest.js';

interface Point { x: number; y: number; }

interface DiagnosticLayer {
  id: string;
  label: string;
  visible: boolean;
}

interface Props {
  artwork: IngestResult | null;
  onProgress?: (progress: { loaded: number; total: number }) => void;
}

export function ProductionCanvas({ artwork, onProgress }: Props) {
  const { activeJob } = useWorkspaceStore();
  const calibrationActive = useCalibrationStore((s) => s.active);
  const sheetW = useCanvasStore((s) => s.mediaW);
  const sheetH = useCanvasStore((s) => s.mediaH);
  const resolutionDpi = useCanvasStore((s) => s.resolutionDpi);
  const sourceCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [layers, setLayers] = useState<DiagnosticLayer[]>([
    { id: 'crop-marks', label: 'Crop & Registration Marks', visible: true },
    { id: 'tile-seams', label: 'Tile Seam Boundaries', visible: true },
    { id: 'gamut-warnings', label: 'Out-of-Gamut Warnings', visible: true },
  ]);

  const gamutActive = layers.find((l) => l.id === 'gamut-warnings')?.visible ?? false;
  useZebraOverlay(sourceCanvasRef.current, overlayCanvasRef.current, gamutActive);

  const toggleLayer = useCallback((id: string) => {
    setLayers((prev) => prev.map((l) => (l.id === id ? { ...l, visible: !l.visible } : l)));
  }, []);

  const layerMap: Record<string, boolean> = {};
  for (const l of layers) layerMap[l.id] = l.visible;

  const overlay = useCallback((ctx: CanvasRenderingContext2D, m: (xMm: number, yMm: number) => Point) => {
    if (!activeJob) return;

    if (!artwork) {
      /* No artwork loaded — draw tiled job preview */
      const jw = activeJob.dimensions.widthMm ?? 400;
      const jh = activeJob.dimensions.heightMm ?? 600;
      const cols = Math.max(1, Math.floor(sheetW / (jw + 10)));
      const px = 10;
      const py = 40;

      for (let i = 0; i < Math.min(cols * 3, 6); i++) {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const x = px + col * (jw + px);
        const y = py + row * (jh + py);

        const tl = m(x, y);
        const br = m(x + jw, y + jh);
        const sw = br.x - tl.x;
        const sh = br.y - tl.y;

        ctx.fillStyle = 'rgba(0,173,128,0.08)';
        ctx.fillRect(tl.x, tl.y, sw, sh);
        ctx.strokeStyle = 'rgba(0,173,128,0.4)';
        ctx.lineWidth = 1;
        ctx.strokeRect(tl.x, tl.y, sw, sh);

        ctx.fillStyle = 'rgba(148,163,184,0.6)';
        ctx.font = '10px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(activeJob.filename, tl.x + sw / 2, tl.y + sh / 2 + 3);

        /* Crop & registration marks */
        if (layerMap['crop-marks']) {
          const mPx = 8;
          ctx.strokeStyle = 'rgba(250,204,21,0.6)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(tl.x - mPx, tl.y); ctx.lineTo(tl.x + mPx, tl.y);
          ctx.moveTo(tl.x, tl.y - mPx); ctx.lineTo(tl.x, tl.y + mPx);
          ctx.moveTo(br.x, tl.y - mPx); ctx.lineTo(br.x, tl.y + mPx);
          ctx.moveTo(br.x - mPx, tl.y); ctx.lineTo(br.x + mPx, tl.y);
          ctx.moveTo(br.x, br.y - mPx); ctx.lineTo(br.x, br.y + mPx);
          ctx.moveTo(br.x - mPx, br.y); ctx.lineTo(br.x + mPx, br.y);
          ctx.moveTo(tl.x - mPx, br.y); ctx.lineTo(tl.x + mPx, br.y);
          ctx.moveTo(tl.x, br.y - mPx); ctx.lineTo(tl.x, br.y + mPx);
          ctx.stroke();
        }

        /* Tile seams */
        if (layerMap['tile-seams'] && jw > 200) {
          const tCol = Math.ceil(jw / 800);
          const tW = jw / tCol;
          for (let t = 1; t < tCol; t++) {
            const sx = m(x + t * tW, y);
            const sy = m(x + t * tW, y + jh);
            ctx.setLineDash([4, 4]);
            ctx.strokeStyle = 'rgba(251,146,60,0.5)';
            ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(sx.x, sx.y); ctx.lineTo(sy.x, sy.y); ctx.stroke();
            ctx.setLineDash([]);
          }
        }
      }
    } else {
      /* Artwork loaded — draw diagnostics on the actual image bounds */
      const imgW = artwork.header.physicalWidthMm;
      const imgH = artwork.header.physicalHeightMm;
      const ox = 10;
      const oy = 40;
      const tl = m(ox, oy);
      const br = m(ox + imgW, oy + imgH);

      if (layerMap['crop-marks']) {
        const mPx = 8;
        ctx.strokeStyle = 'rgba(250,204,21,0.6)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(tl.x - mPx, tl.y); ctx.lineTo(tl.x + mPx, tl.y);
        ctx.moveTo(tl.x, tl.y - mPx); ctx.lineTo(tl.x, tl.y + mPx);
        ctx.moveTo(br.x, tl.y - mPx); ctx.lineTo(br.x, tl.y + mPx);
        ctx.moveTo(br.x - mPx, tl.y); ctx.lineTo(br.x + mPx, tl.y);
        ctx.moveTo(br.x, br.y - mPx); ctx.lineTo(br.x, br.y + mPx);
        ctx.moveTo(br.x - mPx, br.y); ctx.lineTo(br.x + mPx, br.y);
        ctx.moveTo(tl.x - mPx, br.y); ctx.lineTo(tl.x + mPx, br.y);
        ctx.moveTo(tl.x, br.y - mPx); ctx.lineTo(tl.x, br.y + mPx);
        ctx.stroke();
      }

      if (layerMap['tile-seams']) {
        const tCol = Math.ceil(imgW / 800);
        const tW = imgW / tCol;
        for (let t = 1; t < tCol; t++) {
          const sx = m(ox + t * tW, oy);
          const sy = m(ox + t * tW, oy + imgH);
          ctx.setLineDash([4, 4]);
          ctx.strokeStyle = 'rgba(251,146,60,0.5)';
          ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(sx.x, sx.y); ctx.lineTo(sy.x, sy.y); ctx.stroke();
          ctx.setLineDash([]);
        }
      }
    }
  }, [activeJob, artwork, layerMap, sheetW]);

  if (calibrationActive) {
    return <CalibrationTool />;
  }

  return (
    <div className="ps-canvas-with-rulers" style={{ width: '100%', height: '100%' }}>
      <RulerCorner />
      <HorizontalRuler />
      <VerticalRuler />
      <div className="ps-canvas-container" style={{ position: 'relative', overflow: 'hidden' }}>
        <InfinitePrintCanvas
          ref={sourceCanvasRef}
          media={{ widthMm: sheetW, heightMm: sheetH }}
          dpi={resolutionDpi}
          overlay={activeJob ? overlay : undefined}
          filePath={artwork?.filePath ?? null}
          artWidthMm={artwork?.header.physicalWidthMm}
          artHeightMm={artwork?.header.physicalHeightMm}
          onProgress={onProgress}
        />

        {/* Interactive scene overlay — artwork objects, selection, drag, resize */}
        <SceneOverlay />

        {/* WebGL2 zebra overlay */}
        <canvas
          ref={overlayCanvasRef}
          style={{
            position: 'absolute', inset: 0, width: '100%', height: '100%',
            pointerEvents: 'none', display: gamutActive ? 'block' : 'none',
          }}
        />



        {/* Layer toggles */}
        <div style={{ position: 'absolute', top: 12, right: 12, display: 'flex', flexDirection: 'column', gap: 4, zIndex: 20 }}>
          {layers.map((l) => (
            <button
              key={l.id}
              onClick={() => toggleLayer(l.id)}
              type="button"
              style={{
                background: l.visible ? 'rgba(0,173,128,0.15)' : 'rgba(15,23,30,0.8)',
                border: `1px solid ${l.visible ? 'rgba(0,173,128,0.3)' : 'rgba(56,70,90,0.4)'}`,
                color: l.visible ? 'var(--ps-emerald-light)' : 'var(--ps-text-dim)',
                fontSize: 10,
                fontFamily: 'var(--ps-mono)',
                padding: '4px 10px',
                borderRadius: 'var(--ps-radius-sm)',
                cursor: 'pointer',
                textAlign: 'left',
                whiteSpace: 'nowrap',
                transition: 'all 0.15s',
              }}
            >
              {l.visible ? '● ' : '○ '}{l.label}
            </button>
          ))}
        </div>

        {/* Artwork metadata info bar */}
        {artwork && activeJob && (
          <div style={{
            position: 'absolute', bottom: 12, left: 12, zIndex: 20,
            display: 'flex', alignItems: 'center', gap: 16,
            background: 'rgba(7,11,13,0.85)', backdropFilter: 'blur(8px)',
            border: '1px solid rgba(38,52,58,0.5)',
            borderRadius: 'var(--ps-radius)', padding: '8px 14px',
            fontFamily: 'var(--ps-font)', fontSize: 11,
            pointerEvents: 'none',
          }}>
            <span style={{ fontWeight: 700, color: 'var(--ps-emerald-light)' }}>{activeJob.filename}</span>
            <span style={{ color: 'var(--ps-text-dim)' }}>|</span>
            <span style={{ color: 'var(--ps-text-muted)' }}>
              {artwork.header.physicalWidthMm.toFixed(1)} × {artwork.header.physicalHeightMm.toFixed(1)} mm
            </span>
            {activeJob.colorSpace && (
              <>
                <span style={{ color: 'var(--ps-text-dim)' }}>|</span>
                <span style={{ color: 'var(--ps-text-muted)' }}>{activeJob.colorSpace}</span>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
