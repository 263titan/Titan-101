import React, { useState, useCallback } from 'react';

interface ChannelCost {
  channelName: string;
  totalPicoliters: number;
  totalMilliliters: number;
  totalLitres: number;
  calculatedCost: number;
  percentOfTotal: number;
  kmEfficiency: number;
  dotGainFactor: number;
}

interface CostReport {
  jobId: string;
  totalCalculatedCost: number;
  channels: ChannelCost[];
  confidenceScore: number;
  totalPicoliters: number;
  totalMilliliters: number;
  estimatedPrintTimeSeconds: number;
}

const SUBSTRATE_OPTIONS = [
  { id: 'vinyl-gloss', label: 'Vinyl Gloss' },
  { id: 'vinyl-matte', label: 'Vinyl Matte' },
  { id: 'canvas-matte', label: 'Canvas Matte' },
  { id: 'paper-premium', label: 'Paper Premium' },
  { id: 'backlit-film', label: 'Backlit Film' },
  { id: 'corrugated', label: 'Corrugated Board' },
];

export function InkCostAnalyticsPanel() {
  const [substrateId, setSubstrateId] = useState('vinyl-gloss');
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [costReport, setCostReport] = useState<CostReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  const triggerFluidAnalyticsPass = useCallback(async () => {
    setIsEvaluating(true);
    setError(null);

    // Mock 2-bit dot maps from the C++ screening engine
    const layoutDotMatrix: Record<string, { small: number; medium: number; large: number }> = {
      Cyan: { small: 4500000, medium: 2100000, large: 850000 },
      Magenta: { small: 3800000, medium: 1900000, large: 920000 },
      Yellow: { small: 1200000, medium: 500000, large: 110000 },
      Black: { small: 950000, medium: 300000, large: 45000 },
      White: { small: 0, medium: 0, large: 0 },
    };

    try {
      const response = await window.titanPrintsync?.intel?.calculateInkCost({
        jobId: `TXT-${Date.now()}`,
        matrix: layoutDotMatrix,
        substrateId,
      });
      if (response?.success && response.report) {
        setCostReport(response.report);
      } else {
        setError(response?.error ?? 'No report returned');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsEvaluating(false);
    }
  }, [substrateId]);

  return (
    <div className="space-y-3">
      <div className="border-b border-slate-800/60 pb-2">
        <span className="text-[10px] font-bold text-slate-300 uppercase tracking-wide block">
          Production Intelligence
        </span>
        <span className="text-[9px] text-slate-500">
          Fluid Dynamics Module: InkEstimator
        </span>
      </div>

      {/* Substrate selector */}
      <label className="flex flex-col gap-1">
        <span className="text-[10px] text-slate-400 font-mono font-bold">SUBSTRATE</span>
        <select
          value={substrateId}
          onChange={(e) => setSubstrateId(e.target.value)}
          className="w-full bg-slate-800/80 border border-slate-700/50 rounded px-2 py-1 text-xs text-slate-200 font-mono focus:border-cyan-600 focus:outline-none"
        >
          {SUBSTRATE_OPTIONS.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.label}
            </option>
          ))}
        </select>
      </label>

      <button
        onClick={triggerFluidAnalyticsPass}
        disabled={isEvaluating}
        className="w-full bg-cyan-950/40 hover:bg-cyan-900/40 border border-cyan-800/40 text-cyan-400 font-bold py-2 rounded text-xs transition-all tracking-wide disabled:bg-slate-800 disabled:text-slate-500"
      >
        {isEvaluating ? 'SOLVING_FLUID_COHESION_EQUATIONS' : 'RUN FLUID CONSUMPTION PASS'}
      </button>

      {error && (
        <div className="text-[10px] text-red-400 bg-red-950/40 border border-red-800/40 rounded p-2 font-mono">
          {error}
        </div>
      )}

      {costReport && (
        <div className="space-y-2">
          <div className="bg-slate-800/40 p-2.5 rounded border border-slate-700/30 space-y-1 text-[11px] text-slate-400">
            {costReport.channels.map((chan) => (
              <div key={chan.channelName} className="flex justify-between">
                <span>Channel {chan.channelName}:</span>
                <span className="text-slate-200">
                  {chan.totalMilliliters.toFixed(4)} mL
                </span>
              </div>
            ))}
          </div>

          <div className="flex justify-between items-center text-xs font-bold pt-2 border-t border-slate-800/60">
            <span className="text-slate-400">TOTAL EST. INK COST:</span>
            <span className="text-emerald-400 text-sm">
              ${costReport.totalCalculatedCost.toFixed(2)}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[10px] font-mono">
            <span className="text-slate-500">Total Volume</span>
            <span className="text-slate-300 text-right">
              {costReport.totalMilliliters.toFixed(4)} mL
            </span>
            <span className="text-slate-500">Est. Print Time</span>
            <span className="text-slate-300 text-right">
              {Math.round(costReport.estimatedPrintTimeSeconds / 60)} min
            </span>
          </div>

          <div className="text-[9px] text-slate-600 text-right">
            Model Matrix Inference Accuracy:{' '}
            {(costReport.confidenceScore * 100).toFixed(1)}%
          </div>
        </div>
      )}
    </div>
  );
}
