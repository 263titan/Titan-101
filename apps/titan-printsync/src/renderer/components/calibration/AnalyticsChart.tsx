// ─────────────────────────────────────────────────────────────────────────────
// AnalyticsChart — Observable Plot charts for calibration telemetry
// ─────────────────────────────────────────────────────────────────────────────

import { useEffect, useRef } from 'react';
import { useCalibrationStore } from '../../store/calibration-store.js';

export function AnalyticsChart() {
  const containerRef = useRef<HTMLDivElement>(null);
  const history = useCalibrationStore((s) => s.history);

  useEffect(() => {
    if (!containerRef.current || history.length < 2) return;

    // Dynamic import Observable Plot (CDN loaded)
    const Plot = (window as unknown as { Plot: unknown }).Plot as {
      plot: (opts: unknown) => HTMLElement;
      gridY: (opts: unknown) => unknown;
      lineY: (data: unknown, opts: unknown) => unknown;
      ruleY: (y: unknown, opts: unknown) => unknown;
      text: (data: unknown, opts: unknown) => unknown;
    } | undefined;
    if (!Plot) return;

    containerRef.current.innerHTML = '';

    try {
      const chart = Plot.plot({
        width: containerRef.current.clientWidth || 550,
        height: 180,
        style: {
          background: 'transparent',
          color: '#e2e8f0',
          fontSize: '10px',
        },
        x: { axis: null },
        y: { label: 'Registration (μm)', grid: true, domain: [0, 60] },
        marks: [
          Plot.gridY({ stroke: 'rgba(255,255,255,0.06)', strokeDasharray: '2,4' }),
          Plot.lineY(history, {
            x: 't',
            y: 'offset',
            stroke: '#ef4444',
            strokeWidth: 1.5,
            strokeDasharray: '3,3',
            curve: 'basis',
          }),
          Plot.lineY(history, {
            x: 't',
            y: 'delay',
            stroke: '#3b82f6',
            strokeWidth: 2.5,
            curve: 'basis',
          }),
          Plot.ruleY([3], { stroke: 'rgba(16,185,129,0.4)', strokeWidth: 1, strokeDasharray: '4,4' }),
          Plot.text(history, {
            filter: (d: { t: number }) => d.t === history[history.length - 1]?.t,
            x: 't',
            y: 'offset',
            text: () => 'Legacy Offset',
            textAnchor: 'end',
            dx: -8,
            dy: -10,
            fill: '#ef4444',
            fontSize: 9,
          }),
          Plot.text(history, {
            filter: (d: { t: number }) => d.t === history[history.length - 1]?.t,
            x: 't',
            y: 'delay',
            text: () => 'Titan Closed-Loop',
            textAnchor: 'end',
            dx: -8,
            dy: -10,
            fill: '#3b82f6',
            fontSize: 10,
            fontWeight: 'bold',
          }),
        ],
      });

      containerRef.current.appendChild(chart);
    } catch {
      // Plot rendering error — silent
    }
  }, [history]);

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm">
      <h3 className="font-bold text-xs text-slate-200 flex items-center gap-1.5 mb-3">
        <span className="material-icons text-sm text-blue-400">analytics</span>
        Telemetry Analytics
      </h3>
      <div
        ref={containerRef}
        className="bg-slate-800/50 rounded-lg border border-slate-700/50 p-2 min-h-[180px]"
      />
    </div>
  );
}
