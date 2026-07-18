import React, { useState, useCallback } from 'react';

interface InterpolationTelemetry {
  originalNodes: number;
  interpolatedNodes: number;
  deltaInjected: number;
}

export function ArcInterpolationPanel() {
  const [angleThreshold, setAngleThreshold] = useState(45);
  const [arcRadius, setArcRadius] = useState(0.35);
  const [isProcessing, setIsProcessing] = useState(false);
  const [telemetry, setTelemetry] = useState<InterpolationTelemetry | null>(null);
  const [error, setError] = useState<string | null>(null);

  const triggerInterpolationPass = useCallback(async () => {
    setIsProcessing(true);
    setError(null);

    const rawCornerPoints = [
      { x: 0, y: 0, command: 'MOVE_TO', angle: 0 },
      { x: 150, y: 0, command: 'CUT_TO', angle: 0 },
      { x: 150, y: 150, command: 'CUT_TO', angle: 1.5707 },
    ];

    try {
      const response = await window.titanPrintsync?.truepath?.interpolateArcs(
        rawCornerPoints,
        angleThreshold,
        arcRadius,
      );
      if (response?.success && response.summary) {
        setTelemetry(response.summary);
      } else {
        setError(response?.error ?? 'Interpolation returned no result');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsProcessing(false);
    }
  }, [angleThreshold, arcRadius]);

  return (
    <div className="space-y-3">
      <div className="flex justify-between items-center border-b border-slate-800/60 pb-2">
        <div>
          <span className="text-[10px] font-bold text-slate-300 uppercase tracking-wide block">
            Tangential Arc Interpolator
          </span>
          <span className="text-[9px] text-slate-500">
            Core Engine: truepath-engine (Rust Native)
          </span>
        </div>
      </div>

      <div className="space-y-2">
        <label className="flex flex-col gap-1">
          <span className="text-[10px] text-slate-400 font-mono font-bold">
            ARC RADIUS: {arcRadius}mm
          </span>
          <input
            type="number"
            step="0.05"
            min="0.1"
            max="2.0"
            value={arcRadius}
            onChange={(e) => setArcRadius(Number(e.target.value))}
            className="w-full bg-slate-800/80 border border-slate-700/50 rounded px-2 py-1 text-xs text-slate-200 font-mono focus:border-cyan-600 focus:outline-none"
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-[10px] text-slate-400 font-mono font-bold">
            ANGLE THRESHOLD: {angleThreshold}&deg;
          </span>
          <input
            type="number"
            step="5"
            min="10"
            max="120"
            value={angleThreshold}
            onChange={(e) => setAngleThreshold(Number(e.target.value))}
            className="w-full bg-slate-800/80 border border-slate-700/50 rounded px-2 py-1 text-xs text-slate-200 font-mono focus:border-cyan-600 focus:outline-none"
          />
        </label>
      </div>

      <button
        onClick={triggerInterpolationPass}
        disabled={isProcessing}
        className="w-full bg-cyan-950/40 hover:bg-cyan-900/40 border border-cyan-800/40 text-cyan-400 font-bold py-2 rounded text-xs transition-all tracking-wide disabled:bg-slate-800 disabled:text-slate-500"
      >
        {isProcessing ? 'SUBDIVIDING_VECTOR_GEOMETRY' : 'ENGAGE LOOK-AHEAD ANTITEAR'}
      </button>

      {error && (
        <div className="text-[10px] text-red-400 bg-red-950/40 border border-red-800/40 rounded p-2 font-mono">
          {error}
        </div>
      )}

      {telemetry && (
        <div className="bg-slate-800/40 p-2.5 rounded border border-slate-700/30 space-y-1.5 text-[11px] text-slate-400">
          <div className="flex justify-between">
            <span>Original Vector Nodes:</span>
            <span className="text-slate-300">{telemetry.originalNodes}</span>
          </div>
          <div className="flex justify-between">
            <span>Interpolated Nodes:</span>
            <span className="text-slate-300">{telemetry.interpolatedNodes}</span>
          </div>
          <div className="flex justify-between">
            <span>Injected Guard Nodes:</span>
            <span className="text-cyan-400">+{telemetry.deltaInjected} points</span>
          </div>
          <div className="text-[10px] text-emerald-400 leading-normal pt-1.5 border-t border-slate-800/60">
            Blade lifts and tangent adjustments generated. Sharp corner tearing
            risk eliminated.
          </div>
        </div>
      )}

      <div className="text-[9px] text-slate-500 border-t border-slate-800/60 pt-2">
        Interpolates smooth micro-arcs at vector corners exceeding {angleThreshold}&deg;
        with R={arcRadius}mm radius, preventing blade twist on heavy substrates.
      </div>
    </div>
  );
}
