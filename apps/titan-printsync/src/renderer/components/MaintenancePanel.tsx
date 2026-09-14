import { useEffect, useState } from 'react';

interface MaintenanceTask {
  id?: number;
  deviceId: string;
  component: string;
  taskType: string;
  title: string;
  intervalHours: number;
  nextDueAt: number;
  lastCompletedAt: number | null;
  status: string;
  createdAt: number;
  updatedAt: number;
}

interface MaintenanceHistoryEntry {
  id?: number;
  deviceId: string;
  component: string;
  taskType: string;
  title: string;
  completedAt: number;
  note: string;
}

const statusTone = (status: string): string => {
  if (status === 'overdue') return '#fc8181';
  if (status === 'due') return '#d69e2e';
  return 'var(--ps-emerald-light)';
};

const formatDate = (ts: number): string =>
  new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

const s = {
  card: {
    background: 'rgba(8,12,15,0.6)',
    border: '1px solid var(--ps-border)',
    borderRadius: 'var(--ps-radius)',
    padding: '8px 10px',
    fontFamily: 'var(--ps-mono)',
    fontSize: 10,
  },
  header: {
    display: 'flex', justifyContent: 'space-between' as const, alignItems: 'center' as const,
    padding: '8px 10px',
    borderBottom: '1px solid var(--ps-border)',
    background: 'rgba(8,12,15,0.6)',
    border: '1px solid var(--ps-border)',
    borderRadius: 'var(--ps-radius)',
  },
  dot: (on: boolean) => ({
    width: 8, height: 8, borderRadius: '50%',
    background: on ? 'var(--ps-emerald)' : 'var(--ps-text-dim)',
    boxShadow: on ? '0 0 8px var(--ps-emerald-glow)' : 'none',
  }),
  row: {
    display: 'flex', justifyContent: 'space-between' as const, alignItems: 'center' as const,
    marginTop: 4,
  },
  label: { color: 'var(--ps-text-dim)', fontSize: 9 },
  value: { fontWeight: 700, color: 'var(--ps-text-muted)', fontSize: 10 },
  empty: {
    color: 'var(--ps-text-dim)', fontStyle: 'italic', textAlign: 'center' as const,
    padding: '12px 0', fontSize: 10,
  },
  chip: (tone: string) => ({
    fontSize: 8, fontWeight: 700, letterSpacing: '0.04em',
    padding: '2px 6px', borderRadius: 'var(--ps-radius-sm)',
    border: `1px solid ${tone}`,
    color: tone,
    textTransform: 'uppercase' as const,
  }),
  doneBtn: {
    fontSize: 8, fontWeight: 700,
    padding: '2px 7px', borderRadius: 'var(--ps-radius-sm)',
    border: '1px solid var(--ps-emerald)',
    color: 'var(--ps-emerald-light)',
    background: 'rgba(52,211,153,0.08)',
    cursor: 'pointer',
    fontFamily: 'var(--ps-mono)',
  },
  timeout: {
    fontSize: 8, fontWeight: 700,
    padding: '2px 7px', borderRadius: 'var(--ps-radius-sm)',
    border: '1px solid var(--ps-border)',
    color: 'var(--ps-text-dim)',
    background: 'transparent',
    fontFamily: 'var(--ps-mono)',
  },
};

export function MaintenancePanel() {
  const [tasks, setTasks] = useState<MaintenanceTask[]>([]);
  const [history, setHistory] = useState<MaintenanceHistoryEntry[]>([]);
  const [deviceId, setDeviceId] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = () => {
    const api = window.titanPrintsync?.daemon;
    if (!api) return;
    api.getMaintenance()
      .then((res) => {
        if (res.error) { setError(res.error); return; }
        setError(null);
        setDeviceId(res.deviceId);
        setTasks(res.tasks as MaintenanceTask[] ?? []);
        setHistory(res.history as MaintenanceHistoryEntry[] ?? []);
      })
      .catch(() => setError('Maintenance service unavailable'));
  };

  useEffect(() => {
    const api = window.titanPrintsync?.daemon;
    if (!api) return;
    refresh();
    const unsub = api.onMaintenanceRecommendation(() => {
      setLive(true);
      refresh();
    });
    return () => unsub();
  }, []);

  const complete = async (task: MaintenanceTask) => {
    const api = window.titanPrintsync?.daemon;
    if (!api) return;
    setBusy(task.taskType);
    try {
      const res = await api.recordMaintenanceComplete({
        deviceId: task.deviceId,
        component: task.component,
        taskType: task.taskType,
        title: task.title,
        intervalHours: task.intervalHours,
        note: 'Completed from dashboard',
      });
      if (!res.success) setError(res.error ?? 'Failed to record completion');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
      refresh();
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={s.header}>
        <div>
          <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--ps-text-dim)', letterSpacing: '0.04em' }}>MAINTENANCE SCHEDULE</div>
          <div style={{ fontSize: 9, color: 'var(--ps-text-dim)', marginTop: 1 }}>RUL-driven service slots · history</div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <div style={s.dot(live)} />
          <span style={{ fontSize: 9, fontWeight: 600, color: live ? 'var(--ps-emerald-light)' : 'var(--ps-text-dim)' }}>
            {live ? 'LIVE' : 'STATIC'}
          </span>
        </div>
      </div>

      {error && <div style={{ ...s.card, borderColor: '#fc8181', color: '#fc8181', fontSize: 9 }}>{error}</div>}
      {deviceId && <div style={{ fontSize: 8, color: 'var(--ps-text-dim)' }}>{deviceId}</div>}

      <div style={{ ...s.card, fontSize: 9 }}>
        <div style={{ fontWeight: 700, color: 'var(--ps-text-dim)', letterSpacing: '0.04em' }}>UPCOMING</div>
        {tasks.length === 0 ? (
          <div style={s.empty}>No maintenance slots scheduled</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6 }}>
            {tasks.map((t) => (
              <div key={`${t.deviceId}-${t.component}-${t.taskType}`} style={{ borderLeft: `2px solid ${statusTone(t.status)}`, paddingLeft: 6 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontWeight: 700, color: 'var(--ps-text-muted)' }}>{t.title}</div>
                    <div style={{ fontSize: 8, color: 'var(--ps-text-dim)' }}>{t.component} · every {(t.intervalHours / 24).toFixed(0)}d</div>
                  </div>
                  <div style={s.chip(statusTone(t.status))}>{t.status}</div>
                </div>
                <div style={s.row}>
                  <span style={s.label}>Next due</span>
                  <span style={{ ...s.value, color: t.status === 'overdue' || t.status === 'due' ? '#fc8181' : 'var(--ps-text-muted)' }}>
                    {formatDate(t.nextDueAt)}
                  </span>
                </div>
                <div style={{ ...s.row, justifyContent: 'flex-end' }}>
                  <button
                    style={busy === t.taskType ? s.timeout : s.doneBtn}
                    onClick={() => void complete(t)}
                    disabled={busy === t.taskType}
                    type="button"
                  >
                    {busy === t.taskType ? 'RECORDING…' : 'MARK DONE'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div style={{ ...s.card, fontSize: 9 }}>
        <div style={{ fontWeight: 700, color: 'var(--ps-text-dim)', letterSpacing: '0.04em' }}>HISTORY</div>
        {history.length === 0 ? (
          <div style={s.empty}>No maintenance completed yet</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 6, maxHeight: 160, overflowY: 'auto' }}>
            {history.slice(0, 25).map((h) => (
              <div key={`${h.completedAt}-${h.taskType}`} style={{ ...s.row, justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--ps-text-muted)' }}>{h.title}</span>
                <span style={{ color: 'var(--ps-text-dim)' }}>{formatDate(h.completedAt)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}