// ─────────────────────────────────────────────────────────────────────────────
// CalibrationTool — Root calibration panel replacing ProductionCanvas
// Layout: SequencerBar → 3-column (Params+Nozzle | Canvas | Analytics+AI)
// ─────────────────────────────────────────────────────────────────────────────

import { useCalibrationStore, type ViewMode } from '../../store/calibration-store.js';
import { SequencerBar } from './SequencerBar.js';
import { SimulatorCanvas } from './SimulatorCanvas.js';
import { ParameterPanel } from './ParameterPanel.js';
import { NozzleGrid } from './NozzleGrid.js';
import { AnalyticsChart } from './AnalyticsChart.js';
import { AICopilot } from './AICopilot.js';
import { SpectralGamutView } from './SpectralGamutView.js';
import { InkOptimizerPanel } from './InkOptimizerPanel.js';

export function CalibrationTool() {
  const viewMode = useCalibrationStore((s) => s.viewMode);
  const setViewMode = useCalibrationStore((s) => s.setViewMode);
  const phase = useCalibrationStore((s) => s.phase);

  const nextPhase = useCalibrationStore((s) => s.nextPhase);
  const prevPhase = useCalibrationStore((s) => s.prevPhase);
  const setSimMode = useCalibrationStore((s) => s.setSimMode);

  const viewModes: Array<{ id: ViewMode; label: string; icon: string }> = [
    { id: 'calibration', label: 'Calibration', icon: 'tune' },
    { id: 'gamut', label: 'Spectral Gamut', icon: 'palette' },
    { id: 'ink', label: 'Ink Optimizer', icon: 'colorize' },
  ];

  const phaseModes: Array<{ phase: number; simMode: string; label: string }> = [
    { phase: 1, simMode: 'hidi', label: 'HiDi Align' },
    { phase: 2, simMode: 'step', label: 'Step Align' },
    { phase: 3, simMode: 'tune', label: 'Wave Tune' },
    { phase: 4, simMode: 'hidi', label: 'Verify' },
  ];

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-slate-950">
      {/* Sequencer Bar */}
      <SequencerBar />

      {/* View mode tabs + phase controls */}
      <div className="flex items-center gap-3 px-3 py-1.5 border-b border-slate-800 bg-slate-900/80">
        {/* View mode tabs */}
        <div className="flex gap-1">
          {viewModes.map((vm) => (
            <button
              key={vm.id}
              onClick={() => setViewMode(vm.id)}
              className={`px-2.5 py-1 text-[10px] font-bold rounded-md transition-all flex items-center gap-1 ${
                viewMode === vm.id
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-800 text-slate-500 hover:text-slate-300 hover:bg-slate-700'
              }`}
            >
              <span className="material-icons text-[12px]">{vm.icon}</span>
              {vm.label}
            </button>
          ))}
        </div>

        <div className="flex-1" />

        {/* Phase selector when in calibration mode */}
        {viewMode === 'calibration' && (
          <div className="flex gap-1">
            {phaseModes.map((pm) => (
              <button
                key={pm.phase}
                onClick={() => {
                  while (useCalibrationStore.getState().phase < pm.phase) nextPhase();
                  while (useCalibrationStore.getState().phase > pm.phase) prevPhase();
                  setSimMode(pm.simMode as 'hidi' | 'step' | 'tune');
                }}
                className={`px-2 py-0.5 text-[9px] font-bold rounded transition-all ${
                  phase === pm.phase
                    ? 'bg-blue-600/20 text-blue-400 border border-blue-500/30'
                    : 'bg-slate-800 text-slate-600 hover:text-slate-400'
                }`}
              >
                {pm.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Main content area */}
      {viewMode === 'calibration' ? (
        <div className="flex-1 flex min-h-0">
          {/* Left panel: Parameters + Nozzle Grid */}
          <div className="w-72 shrink-0 border-r border-slate-800 overflow-y-auto p-3 space-y-3">
            <ParameterPanel />
            <NozzleGrid />
          </div>

          {/* Center: Simulator Canvas */}
          <div className="flex-1 min-w-0 p-2">
            <SimulatorCanvas />
          </div>

          {/* Right panel: Analytics + AI */}
          <div className="w-80 shrink-0 border-l border-slate-800 overflow-y-auto p-3 space-y-3">
            <AnalyticsChart />
            <div className="h-80">
              <AICopilot />
            </div>
          </div>
        </div>
      ) : viewMode === 'gamut' ? (
        <div className="flex-1 p-3">
          <SpectralGamutView />
        </div>
      ) : (
        <div className="flex-1 p-3 overflow-y-auto">
          <InkOptimizerPanel />
        </div>
      )}
    </div>
  );
}
