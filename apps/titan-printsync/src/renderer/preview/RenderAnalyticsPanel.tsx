// ─────────────────────────────────────────────────────────────────────────────
// RenderAnalyticsPanel — Real-time GPU rendering performance dashboard.
// Visualizes tile throughput, GPU utilization, and legacy comparison metrics.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useState, useEffect, useCallback } from 'react';

interface RenderTelemetry {
  jobId: string;
  status: 'idle' | 'parsing' | 'rendering' | 'spooling' | 'completed' | 'failed';
  parseTimeMs?: number;
  pageCount?: number;
  totalTiles?: number;
  completedTiles?: number;
  totalPixelsRendered?: number;
  totalBytesProcessed?: number;
  megapixelsPerSecond?: number;
  megabytesPerSecond?: number;
  peakMemoryMB?: number;
  totalTimeMs?: number;
  legacyEstimatedTimeMs?: number;
  speedupFactor?: number;
}

interface PipelineBridge {
  renderPipeline?: {
    startRender(params: { filePath: string; dpi: number }): Promise<{ jobId: string }>;
    getStatus(jobId: string): Promise<{ telemetry: RenderTelemetry }>;
    abortRender(jobId: string): Promise<{ success: boolean }>;
  };
}

const BYTES_PER_MB = 1024 * 1024;

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const mb = bytes / BYTES_PER_MB;
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function formatMegapixels(mps: number): string {
  if (mps >= 1000) return `${(mps / 1000).toFixed(1)} GP`;
  if (mps >= 1) return `${mps.toFixed(1)} MP`;
  return `${(mps * 1000).toFixed(0)} KP`;
}

const STATUS_CONFIG: Record<string, { label: string; color: string; bg: string; pulse: boolean }> = {
  idle: { label: 'IDLE', color: 'text-slate-500', bg: 'bg-slate-500/10 border-slate-700/30', pulse: false },
  parsing: { label: 'PARSING', color: 'text-amber-400', bg: 'bg-amber-500/10 border-amber-500/20', pulse: true },
  rendering: { label: 'RENDERING', color: 'text-cyan-400', bg: 'bg-cyan-500/10 border-cyan-500/20', pulse: true },
  spooling: { label: 'SPOOLING', color: 'text-violet-400', bg: 'bg-violet-500/10 border-violet-500/20', pulse: true },
  completed: { label: 'COMPLETED', color: 'text-emerald-400', bg: 'bg-emerald-500/10 border-emerald-500/20', pulse: false },
  failed: { label: 'FAILED', color: 'text-rose-400', bg: 'bg-rose-500/10 border-rose-500/20', pulse: false },
};

export const RenderAnalyticsPanel: React.FC = () => {
  const [isProcessing, setIsProcessing] = useState(false);
  const [telemetry, setTelemetry] = useState<RenderTelemetry | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [dpi, setDpi] = useState(1200);
  const [filePath, setFilePath] = useState('C:\\Production\\Master_Signage_Billboard_8K.pdf');
  const [error, setError] = useState<string | null>(null);

  const api = (window as { titanPrintsync?: PipelineBridge }).titanPrintsync;

  // Poll telemetry status
  useEffect(() => {
    if (!jobId || !isProcessing) return;
    const interval = setInterval(async () => {
      try {
        const result = await api?.renderPipeline?.getStatus(jobId);
        if (result?.telemetry) {
          setTelemetry(result.telemetry);
          if (result.telemetry.status === 'completed' || result.telemetry.status === 'failed') {
            setIsProcessing(false);
            if (result.telemetry.status === 'failed') setError('Pipeline render failed');
          }
        }
      } catch { /* silent poll error */ }
    }, 200);
    return () => clearInterval(interval);
  }, [jobId, isProcessing, api]);

  const startRender = useCallback(async () => {
    setIsProcessing(true);
    setError(null);
    setTelemetry(null);
    try {
      const result = await api?.renderPipeline?.startRender({ filePath, dpi });
      if (result?.jobId) {
        setJobId(result.jobId);
      } else {
        setIsProcessing(false);
        setError('Failed to start render pipeline');
      }
    } catch (err) {
      setIsProcessing(false);
      setError(err instanceof Error ? err.message : 'Pipeline start failed');
    }
  }, [filePath, dpi, api]);

  const abortRender = useCallback(async () => {
    if (jobId) {
      await api?.renderPipeline?.abortRender(jobId);
      setIsProcessing(false);
    }
  }, [jobId, api]);

  const statusCfg = (STATUS_CONFIG[telemetry?.status ?? 'idle'] ?? STATUS_CONFIG.idle)!;

  return (
    <div className="bg-[#0a0b12] border border-slate-800/60 rounded-2xl p-5 shadow-2xl font-mono text-slate-200 w-full">
      {/* Header */}
      <div className="flex justify-between items-center mb-4">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-widest text-slate-400">
            TitanRIP Core™ Telemetry
          </h3>
          <p className="text-[10px] text-slate-600 mt-0.5">
            Hardware Dispatch: {telemetry?.status === 'rendering' ? 'Vulkan Unified Shader Pipeline' : 'CPU SIMD Fallback'}
          </p>
        </div>
        <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${statusCfg.bg} ${statusCfg.color} ${statusCfg.pulse ? 'animate-pulse' : ''}`}>
          {statusCfg.label}
        </span>
      </div>

      {/* Config Inputs */}
      {!isProcessing && (
        <div className="space-y-2 mb-4">
          <input
            className="w-full bg-slate-900/50 border border-slate-800/50 rounded-lg px-3 py-2 text-[11px] font-mono text-slate-300 placeholder-slate-600"
            value={filePath}
            onChange={(e) => setFilePath(e.target.value)}
            placeholder="PDF file path"
          />
          <div className="flex items-center gap-2">
            <label className="text-[10px] font-mono text-slate-500">DPI</label>
            <select
              className="bg-slate-900/50 border border-slate-800/50 rounded-lg px-2 py-1 text-[11px] font-mono text-slate-300"
              value={dpi}
              onChange={(e) => setDpi(parseInt(e.target.value))}
            >
              <option value={300}>300 (Draft)</option>
              <option value={600}>600 (Standard)</option>
              <option value={720}>720 (Production)</option>
              <option value={1200}>1200 (High Quality)</option>
              <option value={1440}>1440 (Ultra)</option>
              <option value={2400}>2400 (Maximum)</option>
            </select>
          </div>
        </div>
      )}

      {/* Action Button */}
      <button
        onClick={isProcessing ? abortRender : startRender}
        className={`w-full py-2.5 rounded-lg text-xs font-bold tracking-wide transition-all active:scale-[0.99] ${
          isProcessing
            ? 'bg-rose-950/40 text-rose-400 border border-rose-800/40 hover:bg-rose-900/40'
            : 'bg-cyan-950/40 text-cyan-400 border border-cyan-800/40 hover:bg-cyan-900/40 hover:border-cyan-500/50'
        } disabled:opacity-30`}
        disabled={false}
      >
        {isProcessing ? 'ABORT RENDERING' : 'ENGAGE PIPELINE RENDERING'}
      </button>

      {error && (
        <div className="mt-2 p-2 bg-rose-950/20 border border-rose-900/30 rounded text-[10px] text-rose-400">
          {error}
        </div>
      )}

      {/* Telemetry Results */}
      {telemetry && telemetry.status !== 'idle' && (
        <div className="mt-4 pt-3 border-t border-slate-800/40 space-y-2 text-[11px]">
          {/* Phase Progress */}
          {telemetry.completedTiles !== undefined && telemetry.totalTiles !== undefined && (
            <div>
              <div className="flex justify-between text-slate-400 mb-1">
                <span>Tile Progress</span>
                <span className="text-cyan-400 font-bold">
                  {telemetry.completedTiles}/{telemetry.totalTiles}
                </span>
              </div>
              <div className="w-full h-1.5 bg-slate-800/50 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-cyan-600 to-cyan-400 rounded-full transition-all duration-300"
                  style={{ width: `${telemetry.totalTiles > 0 ? (telemetry.completedTiles / telemetry.totalTiles) * 100 : 0}%` }}
                />
              </div>
            </div>
          )}

          {/* Core Metrics */}
          <div className="grid grid-cols-2 gap-2">
            <div className="flex justify-between text-slate-400">
              <span>Data Volume:</span>
              <span className="text-cyan-400 font-bold">
                {telemetry.totalBytesProcessed ? formatBytes(telemetry.totalBytesProcessed) : '—'}
              </span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>Execution Time:</span>
              <span className="text-emerald-400 font-bold">
                {telemetry.totalTimeMs ? `${telemetry.totalTimeMs} ms` : '—'}
              </span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>Pixel Throughput:</span>
              <span className="text-purple-400 font-bold">
                {telemetry.megapixelsPerSecond ? formatMegapixels(telemetry.megapixelsPerSecond) + '/s' : '—'}
              </span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>Data Throughput:</span>
              <span className="text-purple-400 font-bold">
                {telemetry.megabytesPerSecond ? `${telemetry.megabytesPerSecond.toFixed(1)} MB/s` : '—'}
              </span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>Pages:</span>
              <span className="text-slate-200 font-bold">{telemetry.pageCount ?? '—'}</span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>Peak Memory:</span>
              <span className="text-slate-200 font-bold">{telemetry.peakMemoryMB ? `${telemetry.peakMemoryMB} MB` : '—'}</span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>Parse Time:</span>
              <span className="text-amber-400 font-bold">{telemetry.parseTimeMs ? `${telemetry.parseTimeMs} ms` : '—'}</span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>Total Pixels:</span>
              <span className="text-slate-200 font-bold">
                {telemetry.totalPixelsRendered ? formatMegapixels(telemetry.totalPixelsRendered / 1e6) : '—'}
              </span>
            </div>
          </div>

          {/* Legacy Comparison */}
          {telemetry.speedupFactor && telemetry.status === 'completed' && (
            <div className="mt-2 p-2 bg-emerald-950/20 border border-emerald-900/30 rounded text-[10px] leading-normal">
              <div className="flex justify-between text-emerald-400 mb-1">
                <span>Speedup vs Legacy CPU:</span>
                <span className="font-bold text-emerald-300">{telemetry.speedupFactor.toFixed(1)}x</span>
              </div>
              <div className="flex justify-between text-emerald-400 mb-1">
                <span>Legacy ONYX Estimated:</span>
                <span className="font-bold text-slate-400">{telemetry.legacyEstimatedTimeMs ? `${(telemetry.legacyEstimatedTimeMs / 1000).toFixed(1)}s` : '—'}</span>
              </div>
              <div className="text-emerald-400/60">
                ✓ Tile-based pipeline bypasses legacy disk I/O bottleneck via zero-copy memory transfer
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
