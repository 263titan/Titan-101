import React, { useMemo, useState } from 'react';
import { Crosshair, Trash2 } from 'lucide-react';
import {
  CUTTER_DRIVER_REGISTRY,
  generateArmsMarkLayout,
  getArmsMarkSpec,
  listArmsMarkStyles,
  resolveArmsMarkSpec,
  type ArmsBounds,
  type ArmsMarkLayout,
  type ArmsMarkPrimitive,
  type ArmsMarkStyle,
} from '@titan/motion-hal';
import { useCanvasStore } from '../store/canvas-store.js';
import type { CanvasShape, Point2D } from '../engine/canvas-operations.js';

const PX_PER_MM = 96 / 25.4;
const REG_MARKS_KEY = 'titan-plotsync.regmarks.v1';

interface PersistedRegMarkSettings {
  vendor?: string;
  style: ArmsMarkStyle;
  cornerMarginMm: number;
  matrixMode: boolean;
  includeInCutFile: boolean;
  sensorOffsetMm: number;
  /** Mark centres in artwork mm space, keyed by scan order. */
  marks: Array<{ corner: string; x: number; y: number }>;
}

export interface RegistrationMarksResult {
  style: ArmsMarkStyle;
  markCount: number;
}

function readCutterSettings(): Record<string, unknown> {
  try {
    return JSON.parse(window.localStorage.getItem('titan-plotsync.cutter-settings.v1') ?? '{}') as Record<string, unknown>;
  } catch {
    return {};
  }
}

function computeArtworkBoundsPx(shapes: CanvasShape[]): ArmsBounds | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const visit = (list: CanvasShape[]) => {
    for (const shape of list) {
      if (shape.type === 'group' || shape.isRegistrationMark) {
        if (shape.type === 'group') visit(shape.childShapes ?? []);
        continue;
      }
      if (shape.type === 'image' || shape.type === 'text') continue; // bounds come from cuttable vectors
      minX = Math.min(minX, shape.x);
      minY = Math.min(minY, shape.y);
      maxX = Math.max(maxX, shape.x + shape.width);
      maxY = Math.max(maxY, shape.y + shape.height);
    }
  };
  visit(shapes);
  if (!Number.isFinite(minX) || maxX <= minX || maxY <= minY) return null;
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/** Convert one HAL mark primitive (mm, y-down canvas space origin at bounds.x/y) into px-space points. */
function primitiveToPolylines(prim: ArmsMarkPrimitive, segmentsPerCircle = 16): Point2D[][] {
  const twoPi = Math.PI * 2;
  if (prim.kind === 'circle') {
    const pts: Point2D[] = [];
    for (let i = 0; i <= segmentsPerCircle; i++) {
      const angle = (i / segmentsPerCircle) * twoPi;
      pts.push({ x: prim.cx + Math.cos(angle) * prim.r, y: prim.cy + Math.sin(angle) * prim.r });
    }
    return [pts];
  }
  if (prim.kind === 'square') {
    return [[
      { x: prim.x, y: prim.y },
      { x: prim.x + prim.w, y: prim.y },
      { x: prim.x + prim.w, y: prim.y + prim.h },
      { x: prim.x, y: prim.y + prim.h },
      { x: prim.x, y: prim.y },
    ]];
  }
  return [[{ x: prim.x1, y: prim.y1 }, { x: prim.x2, y: prim.y2 }]];
}

function layoutToShapes(layout: ArmsMarkLayout, boundsPx: ArmsBounds, layerId: string): CanvasShape[] {
  // The HAL geometry is generated in pure mm around a mm-space copy of the
  // bounds; translate back into canvas px by offset + scale.
  const stamp = Date.now();
  const shapes: CanvasShape[] = [];
  let index = 0;

  for (const mark of layout.marks) {
    for (const prim of mark.primitives) {
      const polylines = primitiveToPolylines(prim).map((line) =>
        line.map((p) => ({
          x: boundsPx.x + p.x * PX_PER_MM,
          y: boundsPx.y + p.y * PX_PER_MM,
        })),
      );

      const xs = polylines.flat().map((p) => p.x);
      const ys = polylines.flat().map((p) => p.y);
      const x = Math.min(...xs);
      const y = Math.min(...ys);
      const width = Math.max(...xs) - x;
      const height = Math.max(...ys) - y;
      const filled = (prim.kind !== 'segment' && prim.filled);

      shapes.push({
        id: `regmark-${stamp}-${index++}`,
        type: prim.kind === 'segment' ? 'line' : 'path',
        layerId,
        x,
        y,
        width,
        height,
        rotation: 0,
        points: polylines[0] ?? [],
        pathSegments: polylines[0]?.map((p) => ({ anchor: p, handleIn: null, handleOut: null })) ?? [],
        subpaths:
          polylines.length > 1
            ? polylines.slice(1).map((line) => ({
                closed: prim.kind !== 'segment',
                segments: line.map((p) => ({ anchor: p, handleIn: null, handleOut: null })),
              }))
            : undefined,
        closed: prim.kind !== 'segment',
        text: '',
        fontSize: 14,
        fontFamily: 'Inter, sans-serif',
        stroke: '#f59e0b',
        fill: filled ? '#111827' : 'none',
        strokeWidth: 0.75,
        opacity: 1,
        isRegistrationMark: true,
      });
    }
  }
  return shapes;
}

export const RegistrationMarksDialog: React.FC<{
  visible?: boolean;
  onClose: () => void;
  onNotify?: (message: string) => void;
}> = ({ visible, onClose, onNotify }) => {
  const shapes = useCanvasStore((s) => s.shapes);
  const activeLayerId = useCanvasStore((s) => s.activeLayerId);
  const layers = useCanvasStore((s) => s.layers);
  const addShapes = useCanvasStore((s) => s.addShapes);
  const pushUndo = useCanvasStore((s) => s.pushUndo);
  const removeShapes = useCanvasStore((s) => s.removeShapes);
  const selectShapes = useCanvasStore((s) => s.selectShapes);

  const cutter = useMemo(readCutterSettings, []);
  const brand = typeof cutter.vendor === 'string' ? cutter.vendor : undefined;
  const opticalEye = cutter.registrationMethod === 'optical';
  const resolvedSpec = useMemo(() => resolveArmsMarkSpec(brand, opticalEye), [brand, opticalEye]);

  const [styleOverride, setStyleOverride] = useState<ArmsMarkStyle>(resolvedSpec.style);
  const spec = useMemo(() => getArmsMarkSpec(styleOverride), [styleOverride]);

  const [cornerMarginMm, setCornerMarginMm] = useState(spec.cornerMarginMm);
  const [matrixMode, setMatrixMode] = useState(false);
  const [includeInCutFile, setIncludeInCutFile] = useState(false);

  const existingMarkIds = useMemo(
    () => shapes.filter((s) => s.isRegistrationMark).map((s) => s.id),
    [shapes],
  );
  const boundsPx = useMemo(() => computeArtworkBoundsPx(shapes), [shapes]);
  const boundsMm = useMemo(() => {
    if (!boundsPx) return null;
    return {
      x: boundsPx.x / PX_PER_MM,
      y: boundsPx.y / PX_PER_MM,
      width: boundsPx.width / PX_PER_MM,
      height: boundsPx.height / PX_PER_MM,
    };
  }, [boundsPx]);

  if (!visible) return null;

  const preview = boundsMm
    ? generateArmsMarkLayout(boundsMm, spec, { cornerMarginMm, matrixMode })
    : null;

  const persistMeta = (layout: ArmsMarkLayout) => {
    const payload: PersistedRegMarkSettings = {
      vendor: brand,
      style: spec.style,
      cornerMarginMm,
      matrixMode,
      includeInCutFile,
      sensorOffsetMm: spec.sensorOffsetMm,
      marks: layout.marks.map((mark) => ({ corner: mark.corner, x: mark.centre.x, y: mark.centre.y })),
    };
    window.localStorage.setItem(REG_MARKS_KEY, JSON.stringify(payload));
  };

  const handleGenerate = () => {
    if (!boundsMm || !preview) {
      onNotify?.('Add cuttable vector artwork before generating registration marks.');
      return;
    }
    pushUndo();
    if (existingMarkIds.length > 0) removeShapes(existingMarkIds);
    const layer = layers.some((l) => l.id === activeLayerId) ? activeLayerId : layers[0]?.id || 'layer-1';
    const created = layoutToShapes(preview, boundsPx!, layer);
    addShapes(created);
    selectShapes(created.map((shape) => shape.id));
    persistMeta(preview);
    onNotify?.(`Generated ${created.length} registration-mark elements · ${spec.label}`);
    onClose();
  };

  const handleRemove = () => {
    if (existingMarkIds.length === 0) return;
    pushUndo();
    removeShapes(existingMarkIds);
    window.localStorage.removeItem(REG_MARKS_KEY);
    onNotify?.('Removed existing registration marks.');
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50">
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 w-[26rem] shadow-2xl text-slate-200">
        <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-4">
          <div className="flex items-center gap-2 font-semibold">
            <Crosshair className="w-4 h-4 text-amber-400" />
            <span>ARMS Registration Marks</span>
          </div>
          {existingMarkIds.length > 0 && (
            <button
              onClick={handleRemove}
              title="Remove existing marks"
              className="flex items-center gap-1 px-2 py-1 bg-slate-800 hover:bg-slate-700 rounded text-xs text-slate-300 transition"
            >
              <Trash2 className="w-3.5 h-3.5" /> Remove
            </button>
          )}
        </div>

        <div className="space-y-4 text-xs">
          <div>
            <label className="block mb-1.5 font-medium text-slate-300">Mark system</label>
            <select
              value={styleOverride}
              onChange={(e) => {
                setStyleOverride(e.target.value as ArmsMarkStyle);
                setCornerMarginMm(getArmsMarkSpec(e.target.value as ArmsMarkStyle).cornerMarginMm);
              }}
              className="w-full bg-slate-800 border border-slate-700 rounded px-2.5 py-1.5 text-slate-200"
            >
              {listArmsMarkStyles().map(({ style, spec: s }) => (
                <option key={style} value={style}>{s.label}</option>
              ))}
            </select>
            <p className="mt-1 text-[11px] text-slate-500">
              Detected: {CUTTER_DRIVER_REGISTRY[brand ?? '']?.brand ?? brand ?? 'no cutter selected'} · {resolvedSpec.label}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block mb-1.5 font-medium text-slate-300">Corner margin (mm)</label>
              <input
                type="number"
                min={2}
                max={100}
                value={cornerMarginMm}
                onChange={(e) => setCornerMarginMm(Math.max(2, Number(e.target.value) || 0))}
                className="w-full bg-slate-800 border border-slate-700 rounded px-2.5 py-1 text-slate-200 font-mono"
              />
            </div>
            <div>
              <label className="block mb-1.5 font-medium text-slate-300">Footprint</label>
              <div className="px-2.5 py-1 bg-slate-800/60 border border-slate-800 rounded font-mono text-cyan-400">
                {spec.sizeMm}mm {spec.kind}
              </div>
            </div>
          </div>

          {spec.matrixSpacingMm !== null && (
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input type="checkbox" checked={matrixMode} onChange={(e) => setMatrixMode(e.target.checked)} className="accent-amber-400" />
              <span className="text-slate-300">
                Matrix mode <span className="text-slate-500">(intermediate marks every {spec.matrixSpacingMm}mm)</span>
              </span>
            </label>
          )}

          <label className="flex items-center gap-2 cursor-pointer select-none">
            <input type="checkbox" checked={includeInCutFile} onChange={(e) => setIncludeInCutFile(e.target.checked)} className="accent-amber-400" />
            <span className="text-slate-300">
              Cut the marks too <span className="text-slate-500">(manual alignment workflows)</span>
            </span>
          </label>

          <div className="rounded-lg bg-slate-800/50 border border-slate-800 px-3 py-2 text-[11px] leading-relaxed text-slate-400">
            {preview ? (
              <>
                Artwork span <span className="font-mono text-slate-200">{boundsMm!.width.toFixed(0)}×{boundsMm!.height.toFixed(0)}mm</span> ·{' '}
                <span className="font-mono text-amber-400">{preview.marks.length}</span> marks · sensor offset ≈{' '}
                <span className="font-mono">{spec.sensorOffsetMm}mm</span> bound to spooling calibration.
              </>
            ) : (
              'No cuttable vector bounds detected — draw or import artwork first.'
            )}
          </div>
        </div>

        <div className="flex justify-end gap-2 mt-6 pt-3 border-t border-slate-800">
          <button
            onClick={onClose}
            className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded font-medium text-xs transition"
          >
            Cancel
          </button>
          <button
            onClick={handleGenerate}
            disabled={!preview}
            className="px-4 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold rounded text-xs transition disabled:opacity-50"
          >
            Generate Marks
          </button>
        </div>
      </div>
    </div>
  );
};
