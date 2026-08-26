import React, { useEffect, useState } from 'react';
import { Activity, X } from 'lucide-react';

export const DiagnosticsOverlay: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [stats, setStats] = useState<{ bufferMemoryMB?: number; leaksDetected?: boolean }>({});
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [benchResults, setBenchResults] = useState<any>(null);
  const [isRunningBench, setIsRunningBench] = useState(false);

  const refreshStats = async () => {
    if (window.titanPlotsync?.memory) {
      const memStats = await window.titanPlotsync.memory.getBufferStats();
      const leakCheck = await window.titanPlotsync.memory.detectLeaks();
      const rawBufferMB = memStats?.stats?.bufferMemoryMB;
      setStats({
        bufferMemoryMB: typeof rawBufferMB === 'number' ? rawBufferMB : 0,
        leaksDetected: leakCheck?.leakInfo?.hasLeaks === true,
      });
    }
  };

  useEffect(() => {
    refreshStats();
    const interval = setInterval(refreshStats, 2000);
    return () => clearInterval(interval);
  }, []);

  const runBenchmark = async () => {
    if (window.titanPlotsync?.benchmark) {
      setIsRunningBench(true);
      await window.titanPlotsync.benchmark.run('compute_bounding_box', 100);
      const res = await window.titanPlotsync.benchmark.getResults();
      setBenchResults(res);
      setIsRunningBench(false);
    }
  };

  return (
    <div className="fixed top-12 right-6 w-80 bg-slate-950/90 border border-slate-800 backdrop-blur-md rounded-lg shadow-2xl p-4 text-slate-200 z-50 text-xs font-mono">
      <div className="flex items-center justify-between pb-2 border-b border-slate-800 mb-3">
        <div className="flex items-center gap-2 text-cyan-400 font-bold">
          <Activity className="w-4 h-4" />
          <span>System Diagnostics</span>
        </div>
        <button onClick={onClose} className="p-1 text-slate-500 hover:text-slate-300">
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="space-y-3">
        <div className="bg-slate-900/80 p-2.5 rounded border border-slate-800 space-y-1">
          <div className="flex justify-between text-slate-400">
            <span>Allocated Buffer:</span>
            <span className="text-slate-200 font-bold">{stats.bufferMemoryMB ?? 0} MB</span>
          </div>
          <div className="flex justify-between text-slate-400">
            <span>Leak Detector:</span>
            <span className={stats.leaksDetected ? 'text-rose-400 font-bold' : 'text-emerald-400'}>
              {stats.leaksDetected ? 'LEAK DETECTED' : 'CLEAR'}
            </span>
          </div>
        </div>

        <div className="bg-slate-900/80 p-2.5 rounded border border-slate-800 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-slate-400">Engine Benchmark:</span>
            <button
              onClick={runBenchmark}
              disabled={isRunningBench}
              className="px-2.5 py-1 bg-cyan-500/20 text-cyan-400 hover:bg-cyan-500/30 border border-cyan-500/30 rounded font-semibold text-[10px]"
            >
              {isRunningBench ? 'Benchmarking...' : 'Run Test'}
            </button>
          </div>
          {benchResults && (
            <div className="pt-2 border-t border-slate-800 text-[10px] space-y-0.5 text-slate-300">
              <p>Nesting Engine: <span className="text-emerald-400">{benchResults.nestingTimeMs}ms</span></p>
              <p>Path Offsetter: <span className="text-emerald-400">{benchResults.offsetTimeMs}ms</span></p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
