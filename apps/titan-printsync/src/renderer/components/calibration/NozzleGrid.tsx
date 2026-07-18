// ─────────────────────────────────────────────────────────────────────────────
// NozzleGrid — 10×10 interactive nozzle masking plate
// ─────────────────────────────────────────────────────────────────────────────

import { useCalibrationStore } from '../../store/calibration-store.js';

const STATUS_COLORS: Record<string, string> = {
  healthy: 'bg-emerald-500 hover:bg-emerald-400',
  clogged: 'bg-red-500 animate-pulse',
  deflected: 'bg-amber-500 hover:bg-amber-400',
};

export function NozzleGrid() {
  const nozzles = useCalibrationStore((s) => s.nozzles);
  const toggleNozzle = useCalibrationStore((s) => s.toggleNozzle);
  const resetNozzles = useCalibrationStore((s) => s.resetNozzles);
  const clogRow = useCalibrationStore((s) => s.clogRow);
  const randomizeNozzles = useCalibrationStore((s) => s.randomizeNozzles);

  const healthyCount = nozzles.filter((n) => n.status === 'healthy').length;
  const clogCount = nozzles.filter((n) => n.status === 'clogged').length;
  const deflCount = nozzles.filter((n) => n.status === 'deflected').length;

  let passMode = '4-Pass (Standard)';
  let passColor = 'text-blue-400';
  if (clogCount > 15) {
    passMode = '8-Pass (Heavy Masking)';
    passColor = 'text-red-400';
  } else if (clogCount > 0 || deflCount > 0) {
    passMode = '6-Pass (Masking +30%)';
    passColor = 'text-amber-400';
  }

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm">
      <div className="flex items-center justify-between mb-3 pb-3 border-b border-slate-800">
        <div>
          <h3 className="font-bold text-xs text-slate-200 flex items-center gap-1.5">
            <span className="material-icons text-sm text-emerald-400">grid_on</span>
            Adaptive Masking Recovery Grid
          </h3>
          <p className="text-[10px] text-slate-500 mt-0.5">
            Toggle nozzle states. Clogged nozzles boost adjacent fire rates.
          </p>
        </div>
        <div className="flex gap-1.5">
          <button
            onClick={resetNozzles}
            className="text-[10px] bg-slate-800 hover:bg-slate-700 px-2 py-1 rounded font-bold border border-slate-700 transition-all"
          >
            Restore
          </button>
          <button
            onClick={() => clogRow(4)}
            className="text-[10px] bg-red-900/30 text-red-400 hover:bg-red-900/50 px-2 py-1 rounded font-bold transition-all"
          >
            Clog Row
          </button>
          <button
            onClick={randomizeNozzles}
            className="text-[10px] bg-slate-800 hover:bg-slate-700 px-2 py-1 rounded font-bold border border-slate-700 transition-all"
          >
            Random
          </button>
        </div>
      </div>

      <div className="grid grid-cols-10 gap-1 max-w-xs mx-auto">
        {nozzles.map((n) => (
          <button
            key={n.id}
            onClick={() => toggleNozzle(n.id)}
            className={`w-full aspect-square rounded-sm border border-black/20 transition-all hover:scale-110 hover:z-10 ${STATUS_COLORS[n.status]}`}
            title={`Nozzle #${n.id}: ${n.status}`}
          />
        ))}
      </div>

      <div className="flex items-center justify-center gap-4 mt-3 text-[10px] text-slate-500">
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-sm bg-emerald-500" /> Healthy
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-sm bg-red-500" /> Clogged
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-sm bg-amber-500" /> Deflected
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2 mt-3">
        <div className="bg-slate-800/50 rounded-lg p-2 border border-slate-700/50">
          <div className="text-[9px] uppercase text-slate-500 font-bold">Active Masking</div>
          <div className="font-mono text-sm font-bold text-amber-400">
            {clogCount + deflCount} Nozzles
          </div>
        </div>
        <div className="bg-slate-800/50 rounded-lg p-2 border border-slate-700/50">
          <div className="text-[9px] uppercase text-slate-500 font-bold">Interleaved</div>
          <div className={`font-mono text-sm font-bold ${passColor}`}>{passMode}</div>
        </div>
      </div>
    </div>
  );
}
