// ─────────────────────────────────────────────────────────────────────────────
// PlotSync Design Studio — True-Shape Nesting Optimizer
// NFP-based polygon nesting with grain direction and multi-iteration optimization.
// ─────────────────────────────────────────────────────────────────────────────

import React, { useCallback, useMemo, useState } from 'react';
import { useCanvasStore } from '../store/canvas-store.js';

interface Props {
  visible: boolean;
  onClose: () => void;
}

interface NestResult {
  placements: Array<{
    id: number;
    x_mm: number;
    y_mm: number;
    rotation_rad: number;
    vertices: Array<[number, number]>;
  }>;
  roll_width_mm: number;
  total_roll_length_mm: number;
  media_utilization_percent: number;
  shape_count: number;
  unplaced_ids: number[];
  optimization_time_ms: number;
  efficiency_score: number;
  nfp_queries: number;
}

function shapeToNestContour(
  shape: { x: number; y: number; width: number; height: number; rotation?: number; type: string },
): number[][] {
  const cx = shape.width / 2;
  const cy = shape.height / 2;

  let verts: number[][];
  switch (shape.type) {
    case 'ellipse': {
      const segs = 16;
      verts = [];
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        verts.push([cx + Math.cos(a) * cx, cy + Math.sin(a) * cy]);
      }
      break;
    }
    default:
      verts = [
        [0, 0],
        [shape.width, 0],
        [shape.width, shape.height],
        [0, shape.height],
      ];
  }

  // Apply rotation to local vertices
  if (shape.rotation) {
    const cos = Math.cos(shape.rotation);
    const sin = Math.sin(shape.rotation);
    verts = verts.map((v) => {
      const dx = (v[0] ?? 0) - cx;
      const dy = (v[1] ?? 0) - cy;
      return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos];
    });
  }

  return verts;
}

export const NestingOptimizerDialog: React.FC<Props> = ({ visible, onClose }) => {
  const shapes = useCanvasStore((s) => s.shapes);

  const [rollWidth, setRollWidth] = useState(1200);
  const [spacing, setSpacing] = useState(3);
  const [iterations, setIterations] = useState(5);
  const [angleStep, setAngleStep] = useState(45);
  const [result, setResult] = useState<NestResult | null>(null);
  const [running, setRunning] = useState(false);

  const nestableShapes = useMemo(
    () => shapes.filter((s) => s.type !== 'text' && s.type !== 'group'),
    [shapes],
  );

  const runNesting = useCallback(async () => {
    if (nestableShapes.length === 0) return;
    setRunning(true);

    try {
      const nestShapes = nestableShapes.map((s, i) => ({
        id: i,
        contour: shapeToNestContour(s),
        allow_rotation: true,
        spacing_mm: spacing,
        grain_lock: null as number | null,
        priority: 0,
        label: s.id,
      }));

      // Try native engine bridge first, fall back to pure TS estimation
      let res: NestResult;
      try {
        const bridge = await import('titan-engine-bridge' as string);
        if (bridge.nest_true_shape) {
          res = JSON.parse(
            bridge.nest_true_shape(JSON.stringify(nestShapes), rollWidth, iterations, angleStep),
          );
        } else {
          res = fallbackNest(nestShapes, rollWidth, spacing);
        }
      } catch {
        res = fallbackNest(nestShapes, rollWidth, spacing);
      }

      setResult(res);
    } finally {
      setRunning(false);
    }
  }, [nestableShapes, rollWidth, spacing, iterations, angleStep]);

  const applyNesting = useCallback(() => {
    if (!result) return;
    const store = useCanvasStore.getState();

    for (const p of result.placements) {
      const origShape = nestableShapes[p.id];
      if (!origShape) continue;

      store.updateShape(origShape.id, {
        x: p.x_mm,
        y: p.y_mm,
        rotation: (origShape.rotation ?? 0) + p.rotation_rad,
      });
    }

    onClose();
  }, [result, nestableShapes, onClose]);

  if (!visible) return null;

  return (
    <div className="ps-modal-overlay" onClick={onClose}>
      <div className="ps-modal" style={{ width: 560 }} onClick={(e) => e.stopPropagation()}>
        <div className="ps-modal-header">
          <span>True-Shape Nesting Optimizer</span>
          <button className="ps-modal-close" onClick={onClose}>
            ×
          </button>
        </div>
        <div className="ps-modal-body">
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <label className="ps-export-label">
              Roll Width (mm)
              <input
                type="number"
                value={rollWidth}
                onChange={(e) => setRollWidth(Number(e.target.value))}
                min={100}
                step={100}
                style={{ width: '100%', marginTop: 4, padding: '4px 8px' }}
              />
            </label>
            <label className="ps-export-label">
              Spacing (mm)
              <input
                type="number"
                value={spacing}
                onChange={(e) => setSpacing(Number(e.target.value))}
                min={0}
                step={1}
                style={{ width: '100%', marginTop: 4, padding: '4px 8px' }}
              />
            </label>
            <label className="ps-export-label">
              Iterations
              <input
                type="number"
                value={iterations}
                onChange={(e) => setIterations(Number(e.target.value))}
                min={1}
                max={20}
                step={1}
                style={{ width: '100%', marginTop: 4, padding: '4px 8px' }}
              />
            </label>
            <label className="ps-export-label">
              Angle Step (°)
              <input
                type="number"
                value={angleStep}
                onChange={(e) => setAngleStep(Number(e.target.value))}
                min={5}
                max={90}
                step={5}
                style={{ width: '100%', marginTop: 4, padding: '4px 8px' }}
              />
            </label>
          </div>

          <div className="ps-export-info" style={{ marginTop: 12 }}>
            Shapes to nest: {nestableShapes.length}
          </div>

          {result && (
            <div style={{ marginTop: 16, padding: 12, background: '#1a1a2e', borderRadius: 8 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 12 }}>
                <div>
                  <span style={{ color: '#888' }}>Utilization:</span>{' '}
                  <span style={{ color: result.media_utilization_percent > 70 ? '#4ade80' : '#fbbf24', fontWeight: 700 }}>
                    {result.media_utilization_percent.toFixed(1)}%
                  </span>
                </div>
                <div>
                  <span style={{ color: '#888' }}>Roll Length:</span>{' '}
                  <span style={{ fontWeight: 700 }}>{result.total_roll_length_mm.toFixed(0)} mm</span>
                </div>
                <div>
                  <span style={{ color: '#888' }}>Placed:</span>{' '}
                  <span style={{ fontWeight: 700 }}>
                    {result.placements.length}/{result.shape_count}
                  </span>
                </div>
                <div>
                  <span style={{ color: '#888' }}>NFP Queries:</span>{' '}
                  <span style={{ fontWeight: 700 }}>{result.nfp_queries.toLocaleString()}</span>
                </div>
                <div>
                  <span style={{ color: '#888' }}>Time:</span>{' '}
                  <span style={{ fontWeight: 700 }}>{result.optimization_time_ms.toFixed(1)} ms</span>
                </div>
                <div>
                  <span style={{ color: '#888' }}>Score:</span>{' '}
                  <span style={{ fontWeight: 700 }}>{result.efficiency_score}</span>
                </div>
              </div>

              {result.unplaced_ids.length > 0 && (
                <div style={{ marginTop: 8, color: '#f87171', fontSize: 11 }}>
                  {result.unplaced_ids.length} shape(s) could not be placed
                </div>
              )}

              {/* Nesting visualization */}
              <div style={{ marginTop: 12, border: '1px solid #333', borderRadius: 4, overflow: 'hidden' }}>
                <svg
                  viewBox={`0 0 ${rollWidth} ${Math.max(result.total_roll_length_mm, 100)}`}
                  style={{ width: '100%', height: 200, background: '#0a0a1a' }}
                  preserveAspectRatio="xMidYMid meet"
                >
                  {/* Roll boundaries */}
                  <rect
                    x={0}
                    y={0}
                    width={rollWidth}
                    height={result.total_roll_length_mm}
                    fill="none"
                    stroke="#333"
                    strokeWidth={1}
                  />
                  {/* Placed shapes */}
                  {result.placements.map((p) => {
                    const pts = p.vertices.map(([x, y]) => `${x},${y}`).join(' ');
                    const hue = (p.id * 137.508) % 360;
                    return (
                      <polygon
                        key={p.id}
                        points={pts}
                        fill={`hsla(${hue}, 70%, 50%, 0.3)`}
                        stroke={`hsla(${hue}, 70%, 60%, 0.8)`}
                        strokeWidth={0.5}
                      />
                    );
                  })}
                </svg>
              </div>
            </div>
          )}
        </div>
        <div className="ps-modal-footer">
          <button className="ps-btn ps-btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="ps-btn ps-btn-ghost" onClick={runNesting} disabled={running || nestableShapes.length === 0}>
            {running ? 'Optimizing...' : 'Run Nesting'}
          </button>
          {result && result.placements.length > 0 && (
            <button className="ps-btn ps-btn-primary" onClick={applyNesting}>
              Apply Layout
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

/** Pure-TS fallback nesting when native engine is unavailable. */
function fallbackNest(
  shapes: Array<{ id: number; contour: number[][]; spacing_mm: number }>,
  rollWidth: number,
  spacing: number,
): NestResult {
  let curX = 0;
  let curY = 0;
  let maxH = 0;
  const placements: NestResult['placements'] = [];

  const contourXY = (contour: number[][]) => ({
    xs: contour.map((p) => p[0] ?? 0),
    ys: contour.map((p) => p[1] ?? 0),
  });

  const sorted = [...shapes].sort((a, b) => {
    const aC = contourXY(a.contour);
    const bC = contourXY(b.contour);
    const aW = Math.max(...aC.xs) - Math.min(...aC.xs);
    const aH = Math.max(...aC.ys) - Math.min(...aC.ys);
    const bW = Math.max(...bC.xs) - Math.min(...bC.xs);
    const bH = Math.max(...bC.ys) - Math.min(...bC.ys);
    return bW * bH - aW * aH;
  });

  for (const s of sorted) {
    const c = contourXY(s.contour);
    const w = Math.max(...c.xs) - Math.min(...c.xs);
    const h = Math.max(...c.ys) - Math.min(...c.ys);

    if (curX + w + spacing > rollWidth) {
      curX = 0;
      curY += maxH + spacing;
      maxH = 0;
    }

    const offsetX = curX - Math.min(...c.xs);
    const offsetY = curY - Math.min(...c.ys);

    placements.push({
      id: s.id,
      x_mm: curX,
      y_mm: curY,
      rotation_rad: 0,
      vertices: s.contour.map((p) => [(p[0] ?? 0) + offsetX, (p[1] ?? 0) + offsetY] as [number, number]),
    });

    curX += w + spacing;
    if (h > maxH) maxH = h;
  }

  const totalArea = shapes.reduce((sum, s) => {
    const c = contourXY(s.contour);
    const w = Math.max(...c.xs) - Math.min(...c.xs);
    const h = Math.max(...c.ys) - Math.min(...c.ys);
    return sum + w * h;
  }, 0);

  const rollLen = curY + maxH;
  const rollArea = rollWidth * rollLen;

  return {
    placements,
    roll_width_mm: rollWidth,
    total_roll_length_mm: rollLen,
    media_utilization_percent: rollArea > 0 ? Math.round((totalArea / rollArea) * 100) : 0,
    shape_count: shapes.length,
    unplaced_ids: [],
    optimization_time_ms: 0,
    efficiency_score: rollArea > 0 ? Math.round((totalArea / rollArea) * 100) : 0,
    nfp_queries: 0,
  };
}
