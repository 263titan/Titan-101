// ─────────────────────────────────────────────────────────────────────────────
// ParameterPanel — Slider controls for calibration parameters
// ─────────────────────────────────────────────────────────────────────────────

import { useCalibrationStore } from '../../store/calibration-store.js';

interface SliderDef {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  unit: string;
  decimals: number;
}

const SLIDERS: SliderDef[] = [
  { key: 'velocity', label: 'Carriage Speed', min: 0.5, max: 2.0, step: 0.05, unit: 'm/s', decimals: 2 },
  { key: 'offset', label: 'Mechanical Offset', min: -50, max: 50, step: 0.5, unit: 'μm', decimals: 1 },
  { key: 'gap', label: 'Platen Gap', min: 0.8, max: 3.5, step: 0.1, unit: 'mm', decimals: 2 },
  { key: 'tension', label: 'Media Tension', min: 5, max: 60, step: 1, unit: 'N', decimals: 0 },
];

export function ParameterPanel() {
  const updateParam = useCalibrationStore((s) => s.updateParam);
  const velocity = useCalibrationStore((s) => s.velocity);
  const offset = useCalibrationStore((s) => s.offset);
  const gap = useCalibrationStore((s) => s.gap);
  const tension = useCalibrationStore((s) => s.tension);

  const values: Record<string, number> = { velocity, offset, gap, tension };

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm">
      <h3 className="font-bold text-xs border-b border-slate-800 pb-2 mb-3 flex items-center gap-1.5 text-slate-200">
        <span className="material-icons text-sm text-blue-400">tune</span>
        Manual System Overrides
      </h3>

      <div className="space-y-3">
        {SLIDERS.map((s) => (
          <div key={s.key}>
            <div className="flex justify-between items-center mb-1">
              <span className="text-[10px] font-medium text-slate-400">
                {s.label} ({s.unit})
              </span>
              <span className="text-[10px] font-mono font-bold text-blue-400">
                {values[s.key]?.toFixed(s.decimals)}
              </span>
            </div>
            <input
              type="range"
              min={s.min}
              max={s.max}
              step={s.step}
              value={values[s.key] ?? 0}
              onChange={(e) => updateParam(s.key, parseFloat(e.target.value))}
              className="w-full h-1 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-blue-500"
            />
          </div>
        ))}
      </div>
    </div>
  );
}
