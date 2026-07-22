import { useEffect, useState, useCallback } from 'react';

interface DaemonStats {
  activeJobs: number;
  queuedJobs: number;
  totalProcessed: number;
  totalFailed: number;
  allocatedMemoryBytes: number;
  maxMemoryBytes: number;
  memoryUtilizationPercent: number;
}

interface DaemonEvent {
  id: number;
  status: 'SUCCESS' | 'FAULT' | 'SUBMITTED' | 'STAGE';
  message: string;
  timestamp: string;
}

const formatBytes = (bytes: number): string => {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${units[i]}`;
};

const STAGE_LABELS: Record<string, string> = {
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

export function DaemonMonitorPanel() {
  const [stats, setStats] = useState<DaemonStats | null>(null);
  const [events, setEvents] = useState<DaemonEvent[]>([]);
  const [connected, setConnected] = useState(false);
  const [eventId, setEventId] = useState(0);

  const addEvent = useCallback((status: DaemonEvent['status'], message: string) => {
    setEventId((prev) => {
      const id = prev + 1;
      setEvents((prevEvents) => [
        { id, status, message, timestamp: new Date().toLocaleTimeString() },
        ...prevEvents,
      ].slice(0, 25));
      return id;
    });
  }, []);

  useEffect(() => {
    const api = window.titanPrintsync?.daemon;
    if (!api) return;
    setConnected(true);

    const unsubTelemetry = api.onTelemetryUpdate((data) => {
      const file = (data.payload.file as string)?.split('\\').pop()?.split('/').pop() ?? 'unknown';
      if (data.status === 'SUCCESS' || data.status === 'COMPLETED')
        addEvent('SUCCESS', `Ingested: ${file}`);
      else if (data.status === 'FAULT' || data.status === 'FAILED')
        addEvent('FAULT', `Pipeline fault: ${data.payload.error ?? 'unknown'}`);
      else if (data.status === 'QUARANTINED')
        addEvent('FAULT', `Quarantined: ${file}`);
      else
        addEvent('SUBMITTED', `${file} — ${data.status}`);
    });

    const unsubStage = api.onStageUpdate((data) => {
      const file = data.file.split('\\').pop()?.split('/').pop() ?? data.file;
      const label = STAGE_LABELS[data.stage] ?? data.stage.toUpperCase();
      addEvent('STAGE', `${label} — ${file}`);
    });

    api.getStats().then(setStats).catch(() => {});

    const interval = setInterval(() => {
      api.getStats().then(setStats).catch(() => {});
    }, 5000);

    return () => {
      unsubTelemetry();
      unsubStage();
      clearInterval(interval);
    };
  }, [addEvent]);

  const handleDispatch = async () => {
    const api = window.titanPrintsync?.daemon;
    if (!api) { addEvent('FAULT', 'Daemon bridge unavailable'); return; }
    try {
      const result = await api.submitFile('C:\\Production\\Jobs\\HighDensity_Mural.pdf');
      const r = result as unknown as { success: boolean; id?: string; error?: string };
      if (r.success) addEvent('SUBMITTED', `Test payload dispatched — id: ${r.id}`);
      else addEvent('FAULT', `Dispatch failed: ${r.error ?? 'unknown'}`);
    } catch {
      addEvent('FAULT', 'Dispatch failed: bridge error');
    }
  };

  const memPct = stats?.memoryUtilizationPercent ?? 0;
  const memColor = memPct > 90 ? '#fc8181' : memPct > 75 ? '#d69e2e' : 'var(--ps-emerald-light)';

  const s = {
    panel: {
      background: 'rgba(8,12,15,0.6)',
      border: '1px solid var(--ps-border)',
      borderRadius: 'var(--ps-radius)',
      fontSize: 11,
      fontFamily: 'var(--ps-mono)',
      overflow: 'hidden',
    },
    header: {
      display: 'flex', justifyContent: 'space-between' as const, alignItems: 'center' as const,
      padding: '8px 10px',
      borderBottom: '1px solid var(--ps-border)',
    },
    dot: (on: boolean) => ({
      width: 8, height: 8, borderRadius: '50%',
      background: on ? 'var(--ps-emerald)' : 'var(--ps-text-dim)',
      boxShadow: on ? '0 0 8px var(--ps-emerald-glow)' : 'none',
    }),
    statGrid: {
      display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1px',
      background: 'var(--ps-border)', borderBottom: '1px solid var(--ps-border)',
    },
    statCell: {
      background: 'var(--ps-bg)',
      padding: '6px 8px',
      textAlign: 'center' as const,
    },
    memBar: {
      padding: '8px 10px',
      borderBottom: '1px solid var(--ps-border)',
    },
    memTrack: {
      width: '100%', height: 6,
      background: 'rgba(38,52,58,0.4)',
      borderRadius: 3, overflow: 'hidden', marginTop: 4,
    },
    memFill: (pct: number) => ({
      height: '100%',
      borderRadius: 3,
      background: `linear-gradient(90deg, var(--ps-emerald), ${memColor})`,
      width: `${Math.min(pct, 100)}%`,
      transition: 'width 0.5s',
    }),
    btn: {
      width: '100%',
      padding: '6px 10px',
      background: 'var(--ps-bg-input)',
      border: '1px solid var(--ps-border)',
      color: 'var(--ps-text-muted)',
      fontSize: 10,
      fontWeight: 700,
      fontFamily: 'var(--ps-mono)',
      borderRadius: 'var(--ps-radius-sm)',
      cursor: 'pointer',
      letterSpacing: '0.04em',
    },
    eventFeed: {
      maxHeight: 120, overflowY: 'auto' as const,
      padding: '6px 10px',
    },
    eventText: (status: string) => ({
      display: 'flex', gap: 6, fontSize: 10, lineHeight: '1.5',
      padding: '2px 0',
      color: status === 'FAULT' ? '#fc8181'
        : status === 'SUCCESS' ? 'var(--ps-emerald-light)'
        : status === 'STAGE' ? 'var(--ps-text-muted)'
        : 'var(--ps-text-dim)',
    }),
  };

  return (
    <div style={s.panel}>
      <div style={s.header}>
        <div>
          <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--ps-text-dim)', letterSpacing: '0.04em' }}>DAEMON</div>
          <div style={{ fontSize: 9, color: 'var(--ps-text-dim)', marginTop: 1 }}>titan-daemon</div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <div style={s.dot(connected)} />
          <span style={{ fontSize: 9, fontWeight: 600, color: connected ? 'var(--ps-emerald-light)' : 'var(--ps-text-dim)' }}>
            {connected ? 'LIVE' : 'OFFLINE'}
          </span>
        </div>
      </div>

      {stats && (
        <>
          <div style={s.statGrid}>
            <div style={s.statCell}>
              <div style={{ fontSize: 9, color: 'var(--ps-text-dim)' }}>Active</div>
              <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--ps-emerald-light)' }}>{stats.activeJobs}</div>
            </div>
            <div style={s.statCell}>
              <div style={{ fontSize: 9, color: 'var(--ps-text-dim)' }}>Done</div>
              <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--ps-emerald-light)' }}>{stats.totalProcessed}</div>
            </div>
            <div style={s.statCell}>
              <div style={{ fontSize: 9, color: 'var(--ps-text-dim)' }}>Failed</div>
              <div style={{ fontSize: 13, fontWeight: 700, color: stats.totalFailed > 0 ? '#fc8181' : 'var(--ps-text-dim)' }}>
                {stats.totalFailed}
              </div>
            </div>
          </div>

          <div style={s.memBar}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9 }}>
              <span style={{ color: 'var(--ps-text-dim)' }}>Memory</span>
              <span style={{ color: memColor, fontWeight: 600 }}>
                {formatBytes(stats.allocatedMemoryBytes)} / {formatBytes(stats.maxMemoryBytes)}
              </span>
            </div>
            <div style={s.memTrack}>
              <div style={s.memFill(memPct)} />
            </div>
          </div>
        </>
      )}

      <div style={{ padding: '6px 10px', borderBottom: '1px solid var(--ps-border)' }}>
        <button onClick={handleDispatch} style={s.btn} type="button">
          DISPATCH TEST PAYLOAD
        </button>
      </div>

      <div style={s.eventFeed}>
        {events.length === 0 ? (
          <div style={{ color: 'var(--ps-text-dim)', fontStyle: 'italic', textAlign: 'center', padding: '12px 0', fontSize: 10 }}>
            Waiting for daemon events...
          </div>
        ) : (
          events.map((ev) => (
            <div key={ev.id} style={s.eventText(ev.status)}>
              <span style={{ color: 'var(--ps-text-dim)', flexShrink: 0 }}>{ev.timestamp}</span>
              <span>{ev.message}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
