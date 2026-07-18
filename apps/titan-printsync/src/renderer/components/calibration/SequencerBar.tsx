// ─────────────────────────────────────────────────────────────────────────────
// SequencerBar — 4-step calibration wizard progress indicator
// ─────────────────────────────────────────────────────────────────────────────

import { useCalibrationStore, type CalibrationPhase } from '../../store/calibration-store.js';

const STEPS: Array<{ num: CalibrationPhase; label: string; sublabel: string }> = [
  { num: 1, label: 'Geometry', sublabel: 'Physical Head Tilt' },
  { num: 2, label: 'Timing', sublabel: 'hidi-align Sweeps' },
  { num: 3, label: 'Feed', sublabel: 'step-align Feed' },
  { num: 4, label: 'Validation', sublabel: 'Verification Target' },
];

const PHASE_STATUS_TEXT: Record<CalibrationPhase, string> = {
  1: 'Step 1: Mechanical Head Alignment',
  2: 'Step 2: hidi-align Sweeps Active',
  3: 'Step 3: step-align Media Progression',
  4: 'Step 4: Validation Verification',
};

const PHASE_STATUS_COLORS: Record<CalibrationPhase, string> = {
  1: 'bg-blue-900/30 text-blue-400 border-blue-500',
  2: 'bg-amber-900/30 text-amber-400 border-amber-500',
  3: 'bg-purple-900/30 text-purple-400 border-purple-500',
  4: 'bg-emerald-900/30 text-emerald-400 border-emerald-500',
};

export function SequencerBar() {
  const phase = useCalibrationStore((s) => s.phase);
  const setPhase = useCalibrationStore((s) => s.setPhase);

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm">
      <div className="flex items-center justify-between mb-3 pb-3 border-b border-slate-800">
        <div>
          <h2 className="font-bold text-xs uppercase tracking-wider text-blue-400 flex items-center gap-1.5">
            <span className="material-icons text-sm">checklist</span>
            Unbreakable Calibration Sequence
          </h2>
          <p className="text-[10px] text-slate-500 mt-0.5">
            Physical and electronic calibrations execute in dependency order.
          </p>
        </div>
        <span
          className={`text-[10px] px-2.5 py-1 rounded-full font-bold border ${PHASE_STATUS_COLORS[phase]}`}
        >
          {PHASE_STATUS_TEXT[phase]}
        </span>
      </div>

      <div className="grid grid-cols-4 gap-3">
        {STEPS.map((step) => {
          const isActive = step.num === phase;
          const isComplete = step.num < phase;
          return (
            <button
              key={step.num}
              onClick={() => setPhase(step.num)}
              className={`border-l-4 pl-3 py-1.5 text-left rounded-r-lg transition-all ${
                isActive
                  ? 'border-blue-500 bg-blue-900/20 opacity-100'
                  : isComplete
                    ? 'border-emerald-500 opacity-100'
                    : 'border-slate-700 opacity-50 hover:opacity-75'
              }`}
            >
              <div
                className={`text-[9px] uppercase font-bold tracking-wider ${
                  isActive
                    ? 'text-blue-400'
                    : isComplete
                      ? 'text-emerald-400'
                      : 'text-slate-500'
                }`}
              >
                Step {step.num} · {step.label}
              </div>
              <div className="text-[11px] font-bold text-slate-200 mt-0.5">
                {step.sublabel}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
