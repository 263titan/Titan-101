import { useWorkspaceStore } from '../state/useWorkspaceStore.js';
import { HotFolderPanel } from './HotFolderPanel.js';
import { TruePathPanel } from './TruePathPanel.js';
import { ArcInterpolationPanel } from './ArcInterpolationPanel.js';
import { InkCostAnalyticsPanel } from './InkCostAnalyticsPanel.js';
import { DaemonMonitorPanel } from './DaemonMonitorPanel.js';

const STATUS_STYLES: Record<string, string> = {
  printing: 'text-emerald-400',
  idle: 'text-slate-500',
  offline: 'text-red-500',
  error: 'text-red-400',
};

export function LeftDocker() {
  const { panels, devices, jobQueue, togglePanel } = useWorkspaceStore();
  const panel = panels.find((p) => p.id === 'media-pools');
  if (!panel?.isVisible) return null;

  return (
    <aside className="w-64 bg-slate-900/40 border-r border-slate-800 flex flex-col min-h-0 shrink-0">
      <div className="p-3 border-b border-slate-800/60 text-[10px] uppercase font-bold tracking-wider text-slate-500 flex justify-between items-center">
        Active Production Pools
        <button
          onClick={() => togglePanel('media-pools')}
          className="text-slate-600 hover:text-slate-300 transition-colors"
        >
          [x]
        </button>
      </div>
      <div className="flex-1 p-2 space-y-1 overflow-y-auto text-xs">
        {devices.map((device) => (
          <div
            key={device.id}
            className="p-2 bg-slate-800/60 border border-slate-700/50 rounded flex flex-col gap-1 cursor-pointer hover:border-slate-600 transition-colors"
          >
            <div className="flex justify-between font-semibold">
              <span className="text-slate-200 truncate">{device.name}</span>
              <span className={`font-mono text-[10px] ${STATUS_STYLES[device.status] ?? 'text-slate-500'}`}>
                {device.status.toUpperCase()}
              </span>
            </div>
            {device.queueDepth > 0 && (
              <span className="text-[10px] text-slate-500 font-mono">
                Queue: {device.queueDepth} Jobs Pending
              </span>
            )}
          </div>
        ))}
        {jobQueue.length > 0 && (
          <>
            <div className="pt-2 mt-2 border-t border-slate-800/60 text-[10px] uppercase font-bold tracking-wider text-slate-500">
              Job Queue ({jobQueue.length})
            </div>
            {jobQueue.map((job) => (
              <div
                key={job.jobId}
                className="p-2 bg-slate-800/40 border border-slate-700/30 rounded flex flex-col gap-0.5 cursor-pointer hover:border-cyan-800/50 transition-colors"
              >
                <span className="text-slate-300 font-medium truncate">{job.filename}</span>
                <span className="text-[10px] text-slate-500 font-mono">
                  {job.dimensions.widthMm} x {job.dimensions.heightMm} mm | {job.colorSpace}
                </span>
              </div>
            ))}
          </>
        )}
        <div className="pt-2 mt-2 border-t border-slate-800/60 text-[10px] uppercase font-bold tracking-wider text-slate-500">
          Hot Folder Ingestion
        </div>
        <HotFolderPanel />
        <div className="pt-2 mt-2 border-t border-slate-800/60 text-[10px] uppercase font-bold tracking-wider text-slate-500">
          Cut Path Optimization
        </div>
        <TruePathPanel />
        <div className="pt-2 mt-2 border-t border-slate-800/60 text-[10px] uppercase font-bold tracking-wider text-slate-500">
          Arc Interpolation
        </div>
        <ArcInterpolationPanel />
        <div className="pt-2 mt-2 border-t border-slate-800/60 text-[10px] uppercase font-bold tracking-wider text-slate-500">
          Ink Cost Analytics
        </div>
        <InkCostAnalyticsPanel />
        <div className="pt-2 mt-2 border-t border-slate-800/60 text-[10px] uppercase font-bold tracking-wider text-slate-500">
          Daemon Orchestrator
        </div>
        <DaemonMonitorPanel />
      </div>
    </aside>
  );
}
