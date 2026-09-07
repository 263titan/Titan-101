// ─────────────────────────────────────────────────────────────────────────────
// PlotSync Design Studio — True-Shape Nesting Optimizer
// NFP-based polygon nesting with grain direction and multi-iteration optimization.
// ─────────────────────────────────────────────────────────────────────────────

import React, { useCallback, useMemo, useState } from 'react';
import { useCanvasStore } from '../store/canvas-store.js';
import { engineBridge } from '../engine/engine-bridge.js';
import {
  STANDARD_ROLL_WIDTHS_MM,
  computeRollEfficiency,
} from '@titan/motion-hal';
import type { NestableShape, RollEfficiencyReport } from '@titan/motion-hal';

const PX_PER_MM = 96 / 25.4;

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
  media_utilization_percent: number | null;
  shape_count: number;
  unplaced_ids: number[];
  optimization_time_ms: number;
  efficiency_score: number | null;
  nfp_queries: number;
  approximate?: boolean;
}

function shapeToNestContour(
  shape: { x: number; y: number; width: number; height: number; rotation?: number; type: string; points?: Array<{ x: number; y: number }>; pathSegments?: Array<{ anchor: { x: number; y: number } }> },
): Array<{ x: number; y: number }> {
  const cx = shape.width / 2;
  const cy = shape.height / 2;

  let verts: Array<{ x: number; y: number }>;
  switch (shape.type) {
    case 'path': {
      const source = shape.pathSegments?.map((segment) => segment.anchor) ?? shape.points ?? [];
      if (source.length >= 3) {
        const minX = Math.min(...source.map((point) => point.x));
        const minY = Math.min(...source.map((point) => point.y));
        verts = source.map((point) => ({ x: point.x - minX, y: point.y - minY }));
        break;
      }
      verts = [{ x: 0, y: 0 }, { x: shape.width, y: 0 }, { x: shape.width, y: shape.height }, { x: 0, y: shape.height }];
      break;
    }
    case 'ellipse': {
      const segs = 16;
      verts = [];
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        verts.push({ x: cx + Math.cos(a) * cx, y: cy + Math.sin(a) * cy });
      }
      break;
    }
    default:
      verts = [
        { x: 0, y: 0 },
        { x: shape.width, y: 0 },
        { x: shape.width, y: shape.height },
        { x: 0, y: shape.height },
      ];
  }

  // Apply rotation to local vertices
  if (shape.rotation) {
    const cos = Math.cos(shape.rotation);
    const sin = Math.sin(shape.rotation);
    verts = verts.map((v) => {
      const dx = v.x - cx;
      const dy = v.y - cy;
      return { x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos };
    });
  }

  // Canvas geometry is stored in CSS pixels; the nest engine contract is mm.
  return verts.map((v) => ({ x: v.x / PX_PER_MM, y: v.y / PX_PER_MM }));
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
    () => shapes.filter((s) => s.type !== 'text' && s.type !== 'group' && s.type !== 'image'),
    [shapes],
  );

  // Material-efficiency report: bounding boxes of the nestable shapes in mm.
  const efficiencyReport: RollEfficiencyReport | null = useMemo(() => {
    if (nestableShapes.length === 0) return null;
    const nestables: NestableShape[] = nestableShapes.map((s, index) => {
      const contour = shapeToNestContour(s);
      const xs = contour.map((p) => p.x);
      const ys = contour.map((p) => p.y);
      return {
        id: s.id || `shape-${index}`,
        widthMm: Math.max(...xs) - Math.min(...xs),
        heightMm: Math.max(...ys) - Math.min(...ys),
      };
    });
    return computeRollEfficiency(nestables, {
      rollWidthMm: rollWidth,
      marginMm: spacing,
      allowRotation: true,
    });
  }, [nestableShapes, rollWidth, spacing]);

  const runNesting = useCallback(async () => {
    if (nestableShapes.length === 0) return;
    setRunning(true);

    try {
      const nestShapes = nestableShapes.map((s) => shapeToNestContour(s));

      // Use the engine bridge through the proper API
      // The production nest engine uses an unbounded roll length; only width,
      // spacing, angle step, and iteration count are authoritative inputs.
      const result = await engineBridge.nestShapes(nestShapes, rollWidth, 0, {
        iterations,
        angleStep,
        spacing,
      });

      setResult({
        placements: result.positions.map((p: { x: number; y: number; rotation: number; id: number; vertices: number[][] }) => ({
          id: p.id,
          x_mm: p.x,
          y_mm: p.y,
          rotation_rad: p.rotation,
          vertices: (p.vertices || []) as [number, number][],
        })),
        roll_width_mm: result.rollWidth,
        total_roll_length_mm: result.rollLength,
        media_utilization_percent: result.efficiency,
        shape_count: result.shapeCount,
        unplaced_ids: result.unplacedIds,
        optimization_time_ms: result.optimizationTimeMs,
        efficiency_score: result.efficiencyScore,
        nfp_queries: result.nfpQueries,
        approximate: (result as { approximate?: boolean }).approximate === true,
      });
    } catch (error) {
      console.error('Nesting failed:', error);
      // Use fallback on error
      const fallbackShapes = nestableShapes.map((s, i) => ({
        id: i,
        contour: shapeToNestContour(s),
        allow_rotation: true,
        spacing_mm: spacing,
        grain_lock: null as number | null,
        priority: 0,
        label: s.id,
      }));
      const res = fallbackNest(fallbackShapes, rollWidth, spacing);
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
        x: p.x_mm * PX_PER_MM,
        y: p.y_mm * PX_PER_MM,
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

          {efficiencyReport && (
            <div style={{ marginTop: 12, padding: 12, background: '#1a1a2e', borderRadius: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span style={{ color: '#22d3ee', fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Roll Material Efficiency
                </span>
                <span
                  style={{
                    fontSize: 10,
                    padding: '2px 8px',
                    borderRadius: 4,
                    fontWeight: 700,
                    background: efficiencyReport.fitsOnRoll ? 'rgba(74,222,128,0.15)' : 'rgba(248,113,113,0.15)',
                    color: efficiencyReport.fitsOnRoll ? '#4ade80' : '#f87171',
                  }}
                >
                  {efficiencyReport.fitsOnRoll ? 'Fits roll width' : `${efficiencyReport.unplacedIds.length} exceed width`}
                </span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, textAlign: 'center' }}>
                <div>
                  <div style={{ color: '#888', fontSize: 10, textTransform: 'uppercase' }}>Yield</div>
                  <div style={{ color: '#4ade80', fontWeight: 700, fontSize: 16 }}>{efficiencyReport.utilizationPercent}%</div>
                </div>
                <div>
                  <div style={{ color: '#888', fontSize: 10, textTransform: 'uppercase' }}>Media Length</div>
                  <div style={{ color: '#22d3ee', fontWeight: 700, fontSize: 16 }}>
                    {(efficiencyReport.rollLengthUsedMm / 1000).toFixed(2)}m
                  </div>
                </div>
                <div>
                  <div style={{ color: '#888', fontSize: 10, textTransform: 'uppercase' }}>Waste</div>
                  <div style={{ color: '#fbbf24', fontWeight: 700, fontSize: 16 }}>
                    {(efficiencyReport.wasteAreaMm2 / 1_000_000).toFixed(3)}m²
                  </div>
                </div>
              </div>
              <label className="ps-export-label" style={{ marginTop: 8 }}>
                Standard stock width
                <select
                  value={STANDARD_ROLL_WIDTHS_MM.some((r) => r.widthMm === rollWidth) ? rollWidth : ''}
                  onChange={(e) => {
                    const picked = STANDARD_ROLL_WIDTHS_MM.find((r) => r.widthMm === Number(e.target.value));
                    if (picked) setRollWidth(picked.widthMm);
                  }}
                  style={{ width: '100%', marginTop: 4, padding: '4px 8px' }}
                >
                  <option value="" disabled>
                    Custom ({rollWidth}mm)
                  </option>
                  {STANDARD_ROLL_WIDTHS_MM.map((r) => (
                    <option key={r.widthMm} value={r.widthMm}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}

          {result && (
            <div style={{ marginTop: 16, padding: 12, background: '#1a1a2e', borderRadius: 8 }}>
              {result.approximate && (
                <div style={{ marginBottom: 8, padding: '5px 9px', fontSize: 10.5, fontWeight: 700, color: '#fcd34d', background: 'rgba(69,46,3,0.5)', border: '1px solid rgba(245,158,11,0.45)', borderRadius: 6 }}>
                  ⚠ Approximate JS stack — native Rust engine bridge offline. Utilization metrics unavailable.
                </div>
              )}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 12 }}>
                <div>
                  <span style={{ color: '#888' }}>Utilization:</span>{' '}
                  <span style={{ color: result.media_utilization_percent != null ? (result.media_utilization_percent > 70 ? '#4ade80' : '#fbbf24') : '#64748b', fontWeight: 700 }}>
                    {result.media_utilization_percent != null ? `${result.media_utilization_percent.toFixed(1)}%` : 'n/a'}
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
                  <span style={{ fontWeight: 700 }}>{result.efficiency_score != null ? result.efficiency_score : 'n/a'}</span>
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
  shapes: Array<{ id: number; contour: Array<{ x: number; y: number }>; spacing_mm: number }>,
  rollWidth: number,
  spacing: number,
): NestResult {
  let curX = 0;
  let curY = 0;
  let maxH = 0;
  const placements: NestResult['placements'] = [];

  const contourXY = (contour: Array<{ x: number; y: number }>) => ({
    xs: contour.map((p) => p.x),
    ys: contour.map((p) => p.y),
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
      vertices: s.contour.map((p) => [p.x + offsetX, p.y + offsetY] as [number, number]),
    });

    curX += w + spacing;
    if (h > maxH) maxH = h;
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const _totalArea = shapes.reduce((sum, s) => {
    const c = contourXY(s.contour);
    const w = Math.max(...c.xs) - Math.min(...c.xs);
    const h = Math.max(...c.ys) - Math.min(...c.ys);
    return sum + w * h;
  }, 0);

  const rollLen = curY + maxH;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const _rollArea = rollWidth * rollLen;

  return {
    placements,
    roll_width_mm: rollWidth,
    total_roll_length_mm: rollLen,
    media_utilization_percent: null,
    shape_count: shapes.length,
    unplaced_ids: [],
    optimization_time_ms: 0,
    efficiency_score: null,
    nfp_queries: 0,
    approximate: true,
  };
}
