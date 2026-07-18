import { useWorkspaceStore } from '../state/useWorkspaceStore.js';
import { useCalibrationStore } from '../store/calibration-store.js';
import { CalibrationTool } from './calibration/CalibrationTool.js';

const CHANNEL_COLORS = [
  { label: 'C', bg: 'bg-cyan-950', text: 'text-cyan-400', border: 'border-cyan-800/40' },
  { label: 'M', bg: 'bg-pink-950', text: 'text-pink-400', border: 'border-pink-800/40' },
  { label: 'Y', bg: 'bg-yellow-950/40', text: 'text-yellow-500', border: 'border-yellow-800/30' },
  { label: 'K', bg: 'bg-slate-950', text: 'text-slate-400', border: 'border-slate-800' },
  { label: 'W', bg: 'bg-white/5', text: 'text-slate-200', border: 'border-white/10' },
];

export function ProductionCanvas() {
  const { activeJob } = useWorkspaceStore();
  const calibrationActive = useCalibrationStore((s) => s.active);

  if (calibrationActive) {
    return <CalibrationTool />;
  }

  return (
    <main className="flex-1 bg-slate-950 flex flex-col relative min-h-0 overflow-hidden">
      <div className="absolute inset-0 bg-[radial-gradient(#1e293b_1px,transparent_1px)] [background-size:16px_16px] opacity-30 pointer-events-none" />
      <div className="flex-1 relative flex items-center justify-center p-6 overflow-auto">
        <div className="flex-1 border border-slate-900 bg-slate-900/10 rounded-xl relative flex flex-col items-center justify-center p-6 border-dashed min-h-[300px]">
          {activeJob ? (
            <div className="bg-slate-900/90 border border-slate-800 p-6 rounded-xl shadow-2xl max-w-md w-full font-mono text-xs flex flex-col gap-3 relative z-10">
              <div className="text-cyan-400 font-bold border-b border-slate-800 pb-2 flex justify-between">
                <span>SYSTEM_ASSET_MOUNTED</span>
                <span>{activeJob.jobId}</span>
              </div>
              <p className="text-slate-200 font-sans font-medium text-sm truncate">
                {activeJob.filename}
              </p>
              <div className="space-y-1 text-slate-400 text-[11px]">
                <div className="flex justify-between">
                  <span>Physical Width:</span>
                  <span className="text-slate-200">{activeJob.dimensions.widthMm} mm</span>
                </div>
                <div className="flex justify-between">
                  <span>Physical Height:</span>
                  <span className="text-slate-200">{activeJob.dimensions.heightMm} mm</span>
                </div>
                <div className="flex justify-between">
                  <span>Target Engine Workspace:</span>
                  <span className="text-purple-400 font-bold">{activeJob.colorSpace}</span>
                </div>
              </div>
              <div className="mt-2 pt-3 border-t border-slate-800/60">
                <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider block mb-2">
                  GPU Inferred Channel Density Profiles
                </span>
                <div className="grid grid-cols-5 gap-1.5 font-sans font-bold text-[10px] text-center">
                  {CHANNEL_COLORS.map((ch, i) => (
                    <div
                      key={ch.label}
                      className={`${ch.bg} ${ch.text} border ${ch.border} p-1.5 rounded`}
                    >
                      {ch.label}
                      <div className="text-[11px] font-mono mt-0.5">
                        {activeJob.hexCoverage?.[i] ?? activeJob.inkCoverageEstimate?.[i]?.toFixed(0) ?? '0'}%
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <span className="text-xs font-mono text-slate-600 italic">
              No production sheet assets loaded onto the master canvas.
            </span>
          )}
        </div>
      </div>
    </main>
  );
}
