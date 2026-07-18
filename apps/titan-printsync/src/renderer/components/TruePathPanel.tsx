import React, { useState, useCallback } from 'react';

interface ArcProfile {
  radiusMm: number;
  angleThresholdDeg: number;
}

interface OptimizeSummary {
  distanceMm: number;
  durationSec: number;
  nodesCount: number;
  pathCount: number;
  travelReductionPercent: number;
}

const DEFAULT_ARC_PROFILE: ArcProfile = {
  radiusMm: 1.0,
  angleThresholdDeg: 30.0,
};

export function TruePathPanel() {
  const [arcProfile, setArcProfile] = useState<ArcProfile>(DEFAULT_ARC_PROFILE);
  const [isOptimizing, setIsOptimizing] = useState(false);
  const [summary, setSummary] = useState<OptimizeSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleOptimize = useCallback(async () => {
    setIsOptimizing(true);
    setError(null);
    try {
      const result = await window.titanPrintsync?.truepath?.optimize({
        paths: [],
        bladeOffset: 0.25,
        arcRadius: arcProfile.radiusMm,
        angleThreshold: arcProfile.angleThresholdDeg,
      });
      if (result?.success && result.summary) {
        setSummary(result.summary);
      } else {
        setError(result?.error ?? 'Optimization returned no result');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsOptimizing(false);
    }
  }, [arcProfile]);

  return (
    <div className="space-y-3">
      <div className="text-[10px] uppercase font-bold tracking-wider text-slate-500">
        TruePath Cut Optimization
      </div>

      {/* Arc Profile Settings */}
      <div className="space-y-2">
        <label className="flex flex-col gap-1">
          <span className="text-[10px] text-slate-400 font-mono">
            Arc Radius (mm)
          </span>
          <input
            type="number"
            min="0.1"
            max="5.0"
            step="0.1"
            value={arcProfile.radiusMm}
            onChange={(e) =>
              setArcProfile((p) => ({
                ...p,
                radiusMm: parseFloat(e.target.value) || 1.0,
              }))
            }
            className="w-full bg-slate-800/80 border border-slate-700/50 rounded px-2 py-1 text-xs text-slate-200 font-mono focus:border-cyan-600 focus:outline-none"
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-[10px] text-slate-400 font-mono">
            Angle Threshold (deg)
          </span>
          <input
            type="number"
            min="5"
            max="120"
            step="5"
            value={arcProfile.angleThresholdDeg}
            onChange={(e) =>
              setArcProfile((p) => ({
                ...p,
                angleThresholdDeg: parseFloat(e.target.value) || 30.0,
              }))
            }
            className="w-full bg-slate-800/80 border border-slate-700/50 rounded px-2 py-1 text-xs text-slate-200 font-mono focus:border-cyan-600 focus:outline-none"
          />
        </label>
      </div>

      {/* Optimize Button */}
      <button
        onClick={handleOptimize}
        disabled={isOptimizing}
        className="w-full bg-cyan-700 hover:bg-cyan-600 disabled:bg-slate-700 disabled:text-slate-500 text-white text-xs font-semibold py-1.5 rounded transition-colors"
      >
        {isOptimizing ? 'Optimizing...' : 'Optimize Cut Paths'}
      </button>

      {/* Error */}
      {error && (
        <div className="text-[10px] text-red-400 bg-red-950/40 border border-red-800/40 rounded p-2 font-mono">
          {error}
        </div>
      )}

      {/* Summary */}
      {summary && (
        <div className="space-y-1 bg-slate-800/40 border border-slate-700/30 rounded p-2">
          <div className="text-[10px] uppercase font-bold tracking-wider text-slate-500">
            Optimization Results
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[10px] font-mono">
            <span className="text-slate-400">Distance</span>
            <span className="text-slate-200 text-right">
              {summary.distanceMm.toFixed(1)} mm
            </span>
            <span className="text-slate-400">Duration</span>
            <span className="text-slate-200 text-right">
              {summary.durationSec.toFixed(2)}s
            </span>
            <span className="text-slate-400">Nodes</span>
            <span className="text-slate-200 text-right">{summary.nodesCount}</span>
            <span className="text-slate-400">Paths</span>
            <span className="text-slate-200 text-right">{summary.pathCount}</span>
            <span className="text-slate-400">Travel Reduction</span>
            <span className="text-emerald-400 text-right">
              {summary.travelReductionPercent.toFixed(1)}%
            </span>
          </div>
        </div>
      )}

      {/* Tangential Arc Legend */}
      <div className="text-[10px] text-slate-500 border-t border-slate-800/60 pt-2">
        Tangential arcs interpolate smooth curves at sharp corners (&gt;
        {arcProfile.angleThresholdDeg}&deg;) with R={arcProfile.radiusMm}mm to
        eliminate blade tearing on canvas wraps.
      </div>
    </div>
  );
}
