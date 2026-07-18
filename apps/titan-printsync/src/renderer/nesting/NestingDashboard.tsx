// ─────────────────────────────────────────────────────────────────────────────
// NestingDashboard — 2D Guillotine Bin Packing visualizer with direct-to-
// printer spooling. Renders nested layout matrix and spooler telemetry.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useState, useCallback } from 'react';

interface InputJob {
  id: number;
  width_mm: number;
  height_mm: number;
  allow_rotation: boolean;
  label?: string;
}

interface PlacedJob {
  id: number;
  x_mm: number;
  y_mm: number;
  width_mm: number;
  height_mm: number;
  rotated: boolean;
  label?: string;
}

interface NestingResult {
  placements: PlacedJob[];
  roll_width_mm: number;
  total_roll_length_mm: number;
  media_utilization_percent: number;
  job_count: number;
  optimization_time_ms: number;
  efficiency_score: number;
}

interface SpoolerStats {
  totalBytesSpooled: number;
  totalJobsSpooled: number;
  connectionErrors: number;
}

interface PrinterInfo {
  name: string;
  port: string;
  driver: string;
  status: number;
  isDefault: boolean;
}

interface NestingBridge {
  nesting?: {
    calculateNesting(jobsJson: string, rollWidth: number, spacing: number): Promise<NestingResult>;
    calculateNestingWithRotation(jobsJson: string, rollWidth: number, spacing: number): Promise<NestingResult>;
    listPrinters(): Promise<PrinterInfo[]>;
    spoolToPrinter(printerName: string, data: number[], jobName: string): Promise<{ success: boolean; bytesWritten: number }>;
    getSpoolerStats(): Promise<SpoolerStats>;
  };
}

const SCALE = 0.12; // mm to px (for 600mm roll display)
const PRESET_JOBS: InputJob[] = [
  { id: 101, width_mm: 610, height_mm: 914, allow_rotation: true, label: 'Banner - Trade Show' },
  { id: 102, width_mm: 305, height_mm: 305, allow_rotation: true, label: 'Poster - A1' },
  { id: 103, width_mm: 1219, height_mm: 610, allow_rotation: true, label: 'Vehicle Wrap Panel' },
  { id: 104, width_mm: 200, height_mm: 100, allow_rotation: true, label: 'Decal Set' },
  { id: 105, width_mm: 400, height_mm: 300, allow_rotation: true, label: 'Window Graphic' },
  { id: 106, width_mm: 914, height_mm: 610, allow_rotation: true, label: 'Backlit Film' },
  { id: 107, width_mm: 150, height_mm: 80, allow_rotation: true, label: 'Sticker Sheet' },
  { id: 108, width_mm: 500, height_mm: 250, allow_rotation: true, label: 'Floor Graphic' },
];

const JOB_COLORS = [
  'rgba(34,211,238,0.15)', 'rgba(168,85,247,0.15)', 'rgba(34,197,94,0.15)',
  'rgba(249,115,22,0.15)', 'rgba(236,72,153,0.15)', 'rgba(99,102,241,0.15)',
  'rgba(132,204,22,0.15)', 'rgba(248,113,113,0.15)',
];

const JOB_BORDER_COLORS = [
  'rgba(34,211,238,0.5)', 'rgba(168,85,247,0.5)', 'rgba(34,197,94,0.5)',
  'rgba(249,115,22,0.5)', 'rgba(236,72,153,0.5)', 'rgba(99,102,241,0.5)',
  'rgba(132,204,22,0.5)', 'rgba(248,113,113,0.5)',
];

function mmToPx(mm: number): number {
  return mm * SCALE;
}

function formatMB(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const NestingDashboard: React.FC = () => {
  const [jobs, setJobs] = useState<InputJob[]>(PRESET_JOBS);
  const [nestingResult, setNestingResult] = useState<NestingResult | null>(null);
  const [printers, setPrinters] = useState<PrinterInfo[]>([]);
  const [selectedPrinter, setSelectedPrinter] = useState<string>('');
  const [spoolerStats, setSpoolerStats] = useState<SpoolerStats | null>(null);
  const [isNesting, setIsNesting] = useState(false);
  const [isSpooling, setIsSpooling] = useState(false);
  const [rollWidth, setRollWidth] = useState(1270); // 50 inches in mm
  const [spacing, setSpacing] = useState(5);
  const [allowRotation, setAllowRotation] = useState(true);

  const api = (window as { titanPrintsync?: NestingBridge }).titanPrintsync;

  const runNesting = useCallback(async () => {
    setIsNesting(true);
    try {
      const jobsJson = JSON.stringify(jobs);
      const result = allowRotation
        ? await api?.nesting?.calculateNestingWithRotation(jobsJson, rollWidth, spacing)
        : await api?.nesting?.calculateNesting(jobsJson, rollWidth, spacing);
      if (result) setNestingResult(result);
    } catch { /* silent */ }
    setIsNesting(false);
  }, [jobs, rollWidth, spacing, allowRotation, api]);

  const loadPrinters = useCallback(async () => {
    try {
      const result = await api?.nesting?.listPrinters();
      if (result) {
        setPrinters(result);
        const def = result.find((p) => p.isDefault);
        if (def) setSelectedPrinter(def.name);
      }
    } catch { /* silent */ }
  }, [api]);

  const spoolToHardware = useCallback(async () => {
    if (!nestingResult || !selectedPrinter) return;
    setIsSpooling(true);
    try {
      // Build a dummy raster buffer (in production: from render pipeline)
      const dummyBuffer = new Array(1024).fill(0);
      await api?.nesting?.spoolToPrinter(selectedPrinter, dummyBuffer, 'TitanRIP Nested Output');
      const stats = await api?.nesting?.getSpoolerStats();
      if (stats) setSpoolerStats(stats);
    } catch { /* silent */ }
    setIsSpooling(false);
  }, [nestingResult, selectedPrinter, api]);

  const addJob = useCallback(() => {
    const newId = Math.max(0, ...jobs.map((j) => j.id)) + 1;
    setJobs([...jobs, {
      id: newId,
      width_mm: 300,
      height_mm: 200,
      allow_rotation: true,
      label: `Job #${newId}`,
    }]);
  }, [jobs]);

  const removeJob = useCallback((id: number) => {
    setJobs(jobs.filter((j) => j.id !== id));
  }, [jobs]);

  const displayWidth = rollWidth * SCALE;
  const displayHeight = nestingResult
    ? Math.max(300, nestingResult.total_roll_length_mm * SCALE)
    : 300;

  return (
    <div className="flex flex-col h-full bg-[#0a0b12] text-slate-200 font-sans">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800/60">
        <div>
          <h2 className="text-sm font-bold text-slate-200 tracking-wide">Nesting & Spooling Controller</h2>
          <p className="text-[10px] font-mono text-slate-500 mt-0.5">
            Engine: titangeometry (Rust) → devicesync (WinSpool) · Guillotine Bin Packing
          </p>
        </div>
        <div className="flex items-center gap-2">
          {nestingResult && (
            <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
              {nestingResult.media_utilization_percent}% UTIL
            </span>
          )}
          {spoolerStats && (
            <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-cyan-500/10 border border-cyan-500/20 text-cyan-400">
              SPOOLED: {formatMB(spoolerStats.totalBytesSpooled)}
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-1 overflow-hidden">
        {/* Left Panel — Job List + Controls */}
        <div className="w-80 border-r border-slate-800/40 flex flex-col overflow-hidden">
          {/* Configuration */}
          <div className="p-3 border-b border-slate-800/40 space-y-2">
            <div className="flex items-center gap-2">
              <label className="text-[10px] font-mono text-slate-500 w-20">Roll Width</label>
              <input
                type="number"
                className="flex-1 bg-slate-900/50 border border-slate-800/50 rounded px-2 py-1 text-[11px] font-mono text-slate-300"
                value={rollWidth}
                onChange={(e) => setRollWidth(parseInt(e.target.value) || 1270)}
              />
              <span className="text-[10px] font-mono text-slate-600">mm</span>
            </div>
            <div className="flex items-center gap-2">
              <label className="text-[10px] font-mono text-slate-500 w-20">Spacing</label>
              <input
                type="number"
                className="flex-1 bg-slate-900/50 border border-slate-800/50 rounded px-2 py-1 text-[11px] font-mono text-slate-300"
                value={spacing}
                onChange={(e) => setSpacing(parseInt(e.target.value) || 5)}
              />
              <span className="text-[10px] font-mono text-slate-600">mm</span>
            </div>
            <div className="flex items-center gap-2">
              <label className="text-[10px] font-mono text-slate-500 w-20">Rotation</label>
              <button
                onClick={() => setAllowRotation(!allowRotation)}
                className={`px-2 py-0.5 rounded text-[10px] font-mono border transition-colors ${
                  allowRotation
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                    : 'bg-slate-900/50 border-slate-800/50 text-slate-500'
                }`}
              >
                {allowRotation ? 'ON' : 'OFF'}
              </button>
            </div>
          </div>

          {/* Job List */}
          <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] font-mono text-slate-500 uppercase tracking-widest">Jobs ({jobs.length})</span>
              <button onClick={addJob} className="text-[10px] font-mono text-cyan-400 hover:text-cyan-300">+ Add</button>
            </div>
            {jobs.map((job, idx) => (
              <div key={job.id} className="flex items-center gap-2 p-2 bg-slate-900/50 border border-slate-800/50 rounded-lg">
                <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: JOB_COLORS[idx % JOB_COLORS.length] }} />
                <div className="flex-1 min-w-0">
                  <div className="text-[11px] font-mono text-slate-200 truncate">{job.label}</div>
                  <div className="text-[10px] font-mono text-slate-500">{job.width_mm}×{job.height_mm}mm</div>
                </div>
                <button onClick={() => removeJob(job.id)} className="text-[10px] text-slate-600 hover:text-rose-400">×</button>
              </div>
            ))}
          </div>

          {/* Actions */}
          <div className="p-3 border-t border-slate-800/40 space-y-2">
            <button
              onClick={runNesting}
              disabled={isNesting || jobs.length === 0}
              className="w-full py-2 bg-cyan-950/40 text-cyan-400 border border-cyan-800/40 hover:bg-cyan-900/40 rounded-lg text-[11px] font-bold tracking-wide transition-all disabled:opacity-30"
            >
              {isNesting ? 'COMPUTING NEST...' : 'RUN NESTING OPTIMIZER'}
            </button>
            <button
              onClick={() => { loadPrinters(); }}
              className="w-full py-2 bg-slate-900/50 text-slate-400 border border-slate-800/50 hover:bg-slate-800/50 rounded-lg text-[11px] font-bold tracking-wide transition-all"
            >
              LOAD PRINTERS
            </button>
            {printers.length > 0 && (
              <select
                className="w-full bg-slate-900/50 border border-slate-800/50 rounded-lg px-2 py-1.5 text-[11px] font-mono text-slate-300"
                value={selectedPrinter}
                onChange={(e) => setSelectedPrinter(e.target.value)}
              >
                {printers.map((p) => (
                  <option key={p.name} value={p.name}>{p.name} ({p.port})</option>
                ))}
              </select>
            )}
            <button
              onClick={spoolToHardware}
              disabled={!nestingResult || !selectedPrinter || isSpooling}
              className="w-full py-2 bg-emerald-950/40 text-emerald-400 border border-emerald-800/40 hover:bg-emerald-900/40 rounded-lg text-[11px] font-bold tracking-wide transition-all disabled:opacity-20"
            >
              {isSpooling ? 'SPOOLING TO HARDWARE...' : 'STREAM DIRECT TO PRINTER'}
            </button>
          </div>
        </div>

        {/* Right Panel — Visual Layout + Telemetry */}
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* Stats Bar */}
          {nestingResult && (
            <div className="flex items-center gap-6 px-4 py-2 border-b border-slate-800/40 text-[11px] font-mono">
              <span className="text-slate-400">Jobs: <span className="text-slate-200 font-bold">{nestingResult.job_count}</span></span>
              <span className="text-slate-400">Roll: <span className="text-cyan-400 font-bold">{(nestingResult.total_roll_length_mm / 1000).toFixed(2)}m</span></span>
              <span className="text-slate-400">Utilization: <span className="text-emerald-400 font-bold">{nestingResult.media_utilization_percent}%</span></span>
              <span className="text-slate-400">Efficiency: <span className="text-purple-400 font-bold">{nestingResult.efficiency_score}/100</span></span>
              <span className="text-slate-400">Compute: <span className="text-amber-400 font-bold">{nestingResult.optimization_time_ms}ms</span></span>
            </div>
          )}

          {/* Visual Workspace Matrix */}
          <div className="flex-1 p-4 overflow-auto">
            <div className="relative border border-slate-800/50 bg-slate-900/20 rounded-xl overflow-hidden"
                 style={{ width: `${displayWidth}px`, minHeight: `${displayHeight}px` }}>
              {/* Roll width grid lines */}
              {[0, 305, 610, 915, 1220].filter((x) => x <= rollWidth).map((x) => (
                <div key={x} className="absolute top-0 bottom-0 border-l border-slate-800/20" style={{ left: `${mmToPx(x)}px` }}>
                  <span className="absolute -top-4 -translate-x-1/2 text-[8px] font-mono text-slate-700">{x}mm</span>
                </div>
              ))}

              {/* Placed jobs */}
              {nestingResult?.placements.map((placed, idx) => (
                <div
                  key={placed.id}
                  className="absolute flex flex-col items-center justify-center rounded border text-[9px] font-mono transition-all hover:z-10"
                  style={{
                    left: `${mmToPx(placed.x_mm)}px`,
                    top: `${mmToPx(placed.y_mm)}px`,
                    width: `${mmToPx(placed.width_mm)}px`,
                    height: `${mmToPx(placed.height_mm)}px`,
                    background: JOB_COLORS[idx % JOB_COLORS.length],
                    borderColor: JOB_BORDER_COLORS[idx % JOB_BORDER_COLORS.length],
                  }}
                >
                  <span className="text-slate-300 font-bold">#{placed.id}</span>
                  <span className="text-slate-500">{Math.round(placed.width_mm)}×{Math.round(placed.height_mm)}</span>
                  {placed.rotated && <span className="text-amber-500 text-[7px]">↻</span>}
                </div>
              ))}

              {(!nestingResult || nestingResult.placements.length === 0) && (
                <div className="absolute inset-0 flex items-center justify-center">
                  <span className="text-slate-700 text-xs italic">
                    Run the nesting optimizer to calculate the optimal layout matrix
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Spooler Stats */}
          {spoolerStats && (
            <div className="px-4 py-2 border-t border-slate-800/40 flex items-center gap-4 text-[10px] font-mono text-slate-500">
              <span>WinSpool: {formatMB(spoolerStats.totalBytesSpooled)} spooled</span>
              <span>Jobs: {spoolerStats.totalJobsSpooled}</span>
              {spoolerStats.connectionErrors > 0 && (
                <span className="text-rose-400">Errors: {spoolerStats.connectionErrors}</span>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
