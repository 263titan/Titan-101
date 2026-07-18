import React, { useEffect, useState, useCallback } from 'react';

interface DaemonEvent {
  id: number;
  status: 'SUCCESS' | 'FAULT' | 'SUBMITTED' | 'STAGE';
  message: string;
  timestamp: string;
}

interface DaemonStats {
  activeJobs: number;
  queuedJobs: number;
  totalProcessed: number;
  totalFailed: number;
  allocatedMemoryBytes: number;
  maxMemoryBytes: number;
  memoryUtilizationPercent: number;
}

declare global {
  interface Window {
    titanBridge?: {
      onDaemonTelemetry?: (callback: (data: { status: string; payload: Record<string, unknown> }) => void) => () => void;
      onDaemonStageUpdate?: (callback: (data: { jobId: string; stage: string; file: string }) => void) => () => void;
      submitToDaemon?: (filePath: string) => Promise<{ success: boolean; id?: string; error?: string }>;
      getDaemonStats?: () => Promise<DaemonStats>;
    };
  }
}

const formatBytes = (bytes: number): string => {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${units[i]}`;
};

const stageToLabel = (stage: string): string => {
  const labels: Record<string, string> = {
    queued: 'QUEUED',
    ingesting: 'INGESTING',
    'authority-import': 'IMPORT GATE',
    'authority-geometry': 'GEOMETRY GATE',
    'memory-alloc': 'MEMORY',
    'engine-dispatch': 'DISPATCH',
    'engine-processing': 'PROCESSING',
    'result-pipeline': 'PIPELINE',
    completed: 'COMPLETED',
    failed: 'FAILED',
    quarantined: 'QUARANTINED',
  };
  return labels[stage] ?? stage.toUpperCase();
};

export const DaemonMonitorPanel: React.FC = () => {
  const [events, setEvents] = useState<DaemonEvent[]>([]);
  const [stats, setStats] = useState<DaemonStats | null>(null);
  const [connected, setConnected] = useState(false);
  const [eventIdCounter, setEventIdCounter] = useState(0);

  const addEvent = useCallback((status: DaemonEvent['status'], message: string) => {
    setEventIdCounter(prev => {
      const newId = prev + 1;
      setEvents(prevEvents => [
        { id: newId, status, message, timestamp: new Date().toLocaleTimeString() },
        ...prevEvents,
      ].slice(0, 25));
      return newId;
    });
  }, []);

  useEffect(() => {
    const bridge = window.titanBridge;
    if (!bridge?.onDaemonTelemetry) return;

    setConnected(true);

    const unsubTelemetry = bridge.onDaemonTelemetry((data) => {
      const file = (data.payload.file as string)?.split('\\').pop()?.split('/').pop() ?? 'unknown';
      if (data.status === 'SUCCESS' || data.status === 'COMPLETED') {
        addEvent('SUCCESS', `Ingested: ${file} — ${(data.payload.vectorsCount as number ?? 0)} vectors validated`);
      } else if (data.status === 'FAULT' || data.status === 'FAILED') {
        addEvent('FAULT', `Pipeline fault: ${data.payload.error ?? 'unknown error'}`);
      } else if (data.status === 'QUARANTINED') {
        addEvent('FAULT', `Quarantined: ${file} — ${data.payload.reason ?? 'authority gate'}`);
      } else {
        addEvent('SUBMITTED', `${file} — ${data.status}`);
      }
    });

    const unsubStage = bridge.onDaemonStageUpdate?.((data) => {
      const file = data.file.split('\\').pop()?.split('/').pop() ?? data.file;
      addEvent('STAGE', `${stageToLabel(data.stage)} — ${file}`);
    }) ?? (() => {});

    return () => {
      unsubTelemetry();
      unsubStage();
    };
  }, [addEvent]);

  useEffect(() => {
    const interval = setInterval(async () => {
      try {
        const s = await window.titanBridge?.getDaemonStats?.();
        if (s) setStats(s);
      } catch { /* bridge not available */ }
    }, 5000);
    return () => clearInterval(interval);
  }, []);

  const dispatchTest = async () => {
    const result = await window.titanBridge?.submitToDaemon?.('C:\\Production\\Jobs\\HighDensity_Mural.pdf');
    if (result?.success) {
      addEvent('SUBMITTED', `Test payload dispatched — id: ${result.id}`);
    } else {
      addEvent('FAULT', `Dispatch failed: ${result?.error ?? 'bridge unavailable'}`);
    }
  };

  const memPercent = stats?.memoryUtilizationPercent ?? 0;
  const memColor = memPercent > 90 ? 'text-rose-400' : memPercent > 75 ? 'text-amber-400' : 'text-emerald-400';

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl font-mono text-xs shadow-2xl">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
        <div>
          <span className="font-bold text-slate-300 uppercase tracking-wide block text-[11px]">
            TitanDaemon Orchestration
          </span>
          <span className="text-[10px] text-slate-500">
            services/titandaemon • Core Process
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <div className={`w-2 h-2 rounded-full ${connected ? 'bg-emerald-400 animate-pulse' : 'bg-slate-600'}`} />
          <span className={`text-[10px] ${connected ? 'text-emerald-400' : 'text-slate-500'}`}>
            {connected ? 'CONNECTED' : 'OFFLINE'}
          </span>
        </div>
      </div>

      {/* Stats Bar */}
      {stats && (
        <div className="grid grid-cols-3 gap-px bg-slate-800/40 border-b border-slate-800">
          <div className="bg-slate-900 px-3 py-2 text-center">
            <div className="text-[10px] text-slate-500 uppercase">Active</div>
            <div className="text-sm font-bold text-cyan-400">{stats.activeJobs}</div>
          </div>
          <div className="bg-slate-900 px-3 py-2 text-center">
            <div className="text-[10px] text-slate-500 uppercase">Processed</div>
            <div className="text-sm font-bold text-emerald-400">{stats.totalProcessed}</div>
          </div>
          <div className="bg-slate-900 px-3 py-2 text-center">
            <div className="text-[10px] text-slate-500 uppercase">Failed</div>
            <div className={`text-sm font-bold ${stats.totalFailed > 0 ? 'text-rose-400' : 'text-slate-500'}`}>
              {stats.totalFailed}
            </div>
          </div>
        </div>
      )}

      {/* Memory Bar */}
      {stats && (
        <div className="px-4 py-2 border-b border-slate-800">
          <div className="flex justify-between items-center mb-1">
            <span className="text-[10px] text-slate-500 uppercase">Memory Allocation</span>
            <span className={`text-[10px] font-bold ${memColor}`}>
              {formatBytes(stats.allocatedMemoryBytes)} / {formatBytes(stats.maxMemoryBytes)}
            </span>
          </div>
          <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                memPercent > 90 ? 'bg-rose-400' : memPercent > 75 ? 'bg-amber-400' : 'bg-cyan-500'
              }`}
              style={{ width: `${Math.min(memPercent, 100)}%` }}
            />
          </div>
        </div>
      )}

      {/* Dispatch Button */}
      <div className="px-4 py-3 border-b border-slate-800">
        <button
          onClick={dispatchTest}
          className="w-full bg-slate-950 border border-slate-800 hover:border-cyan-500/40
            text-slate-300 font-bold py-2 rounded text-[11px] transition-all
            tracking-wide active:scale-[0.98]"
        >
          DISPATCH PAYLOAD THROUGH AUTHORITIES
        </button>
      </div>

      {/* Event Feed */}
      <div className="h-40 overflow-y-auto px-4 py-2 space-y-1">
        {events.length === 0 ? (
          <div className="text-slate-600 italic text-[10px] py-4 text-center">
            Orchestrator core background thread idling...
          </div>
        ) : (
          events.map((evt) => (
            <div
              key={evt.id}
              className={`flex items-start gap-2 text-[10px] leading-tight ${
                evt.status === 'FAULT' ? 'text-rose-400'
                  : evt.status === 'SUCCESS' ? 'text-emerald-400'
                    : evt.status === 'STAGE' ? 'text-cyan-400'
                      : 'text-slate-400'
              }`}
            >
              <span className="text-slate-600 shrink-0 tabular-nums">{evt.timestamp}</span>
              <span>{evt.message}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
