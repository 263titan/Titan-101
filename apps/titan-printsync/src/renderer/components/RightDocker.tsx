import { useWorkspaceStore } from '../state/useWorkspaceStore.js';

export function RightDocker() {
  const { panels, activeJob, selectedSubstrateId, substrates, setSubstrate, togglePanel } =
    useWorkspaceStore();
  const panel = panels.find((p) => p.id === 'properties-manager');
  if (!panel?.isVisible) return null;

  return (
    <aside className="w-72 bg-slate-900/40 border-l border-slate-800 flex flex-col min-h-0 shrink-0">
      <div className="p-3 border-b border-slate-800/60 text-[10px] uppercase font-bold tracking-wider text-slate-500 flex justify-between items-center">
        Properties Manager
        <button
          onClick={() => togglePanel('properties-manager')}
          className="text-slate-600 hover:text-slate-300 transition-colors"
        >
          [x]
        </button>
      </div>
      <div className="p-4 flex flex-col gap-4 text-xs flex-1 overflow-y-auto">
        {/* Substrate selector */}
        <div className="flex flex-col gap-1.5">
          <label className="text-[11px] font-mono text-slate-500 uppercase font-bold">
            Substrate Media Preset
          </label>
          <select
            value={selectedSubstrateId}
            onChange={(e) => setSubstrate(e.target.value)}
            className="bg-slate-950 border border-slate-800 rounded p-2 text-xs font-medium text-slate-200 outline-none focus:border-cyan-500 transition-colors"
          >
            {substrates.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} {s.lutActive ? `(${s.mode ?? 'LUT Active'})` : ''}
              </option>
            ))}
          </select>
        </div>

        {/* Active job info */}
        {activeJob ? (
          <div className="flex flex-col gap-2">
            <div className="text-[11px] font-mono text-slate-500 uppercase font-bold">
              Active Asset
            </div>
            <div className="bg-slate-800/60 border border-slate-700/50 rounded p-3 space-y-1.5 font-mono text-[11px]">
              <div className="text-slate-200 font-semibold text-xs truncate">
                {activeJob.filename}
              </div>
              <div className="flex justify-between text-slate-400">
                <span>Dimensions</span>
                <span className="text-slate-200">
                  {activeJob.dimensions.widthMm} x {activeJob.dimensions.heightMm} mm
                </span>
              </div>
              <div className="flex justify-between text-slate-400">
                <span>Color Space</span>
                <span className="text-purple-400 font-bold">{activeJob.colorSpace}</span>
              </div>
              <div className="flex justify-between text-slate-400">
                <span>Status</span>
                <span className="text-cyan-400 font-bold uppercase">
                  {activeJob.status ?? 'queued'}
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="text-[11px] font-mono text-slate-600 italic mt-4 text-center">
            No active production asset selected.
          </div>
        )}

        {/* Printer config */}
        <div className="flex flex-col gap-1.5">
          <div className="text-[11px] font-mono text-slate-500 uppercase font-bold">
            Print Engine Config
          </div>
          <div className="bg-slate-800/40 border border-slate-700/30 rounded p-3 space-y-1 font-mono text-[11px]">
            <div className="flex justify-between text-slate-400">
              <span>Resolution</span>
              <span className="text-slate-200">1200 x 1200 DPI</span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>Printhead Pass</span>
              <span className="text-slate-200">Bi-Directional 8-Pass</span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>Drop Mode</span>
              <span className="text-slate-200">3-Level (S, M, L)</span>
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
}
