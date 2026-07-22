import { useState, useMemo } from 'react';
import { useQueueStore, type PrintJob, type JobStatus } from '../store/queue-store.js';

type SortDir = 'asc' | 'desc';
type SortKey = 'status' | 'jobName' | 'media' | 'inkTotal' | 'ripProgress' | 'printProgress' | 'etc';

const STATUS_ORDER: Record<string, number> = { queued: 0, preflight: 1, color: 2, screen: 3, spool: 4, printing: 5, completed: 6, failed: 7, cancelled: 8 };

const STATUS_LABEL: Record<string, string> = { queued: 'Queued', preflight: 'Preflight', color: 'Color', screen: 'Screen', spool: 'Spool', printing: 'Printing', completed: 'Complete', failed: 'Error', cancelled: 'Cancelled' };
const STATUS_COLOR: Record<string, string> = { queued: '#4a5568', preflight: '#fbbf24', color: '#fbbf24', screen: '#fbbf24', spool: '#fbbf24', printing: '#00AD80', completed: '#48bb78', failed: '#fc8181', cancelled: '#718096' };

function formatEtc(_sec: number): string {
  return '—';
}

export function JobSpoolerQueue() {
  const [sortKey, setSortKey] = useState<SortKey>('status');
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const jobs = useQueueStore((s) => s.jobs);

  const sorted = useMemo(() => {
    const rows = [...jobs];
    rows.sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case 'status':
          cmp = (STATUS_ORDER[a.status] ?? 0) - (STATUS_ORDER[b.status] ?? 0);
          break;
        case 'jobName':
          cmp = a.filename.localeCompare(b.filename);
          break;
        case 'ripProgress':
          cmp = a.progress - b.progress;
          break;
        case 'printProgress':
          cmp = (a.status === 'completed' ? 100 : 0) - (b.status === 'completed' ? 100 : 0);
          break;
        default:
          cmp = 0;
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return rows;
  }, [jobs, sortKey, sortDir]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const arrow = (key: SortKey) =>
    sortKey === key ? (sortDir === 'asc' ? ' ▲' : ' ▼') : '';

  const th: React.CSSProperties = {
    position: 'sticky', top: 0, zIndex: 2,
    padding: '5px 8px', fontSize: 10, fontFamily: 'var(--ps-mono)',
    color: 'var(--ps-text-label)', fontWeight: 700, textTransform: 'uppercase',
    letterSpacing: '0.04em', textAlign: 'left', whiteSpace: 'nowrap',
    background: 'var(--ps-bg-panel)', borderBottom: '1px solid var(--ps-border)',
    cursor: 'pointer', userSelect: 'none',
  };
  const td: React.CSSProperties = {
    padding: '4px 8px', fontSize: 11, fontFamily: 'var(--ps-mono)',
    color: 'var(--ps-text)', borderBottom: '1px solid rgba(38,52,58,0.25)',
    whiteSpace: 'nowrap',
  };
  const barOuter: React.CSSProperties = {
    width: 80, height: 6, background: 'rgba(15,23,30,0.6)',
    borderRadius: 3, overflow: 'hidden', display: 'inline-block', verticalAlign: 'middle',
  };

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <div style={{ padding: '5px 10px', fontSize: 10, fontFamily: 'var(--ps-mono)', color: 'var(--ps-text-label)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', borderBottom: '1px solid var(--ps-border)', background: 'rgba(0,0,0,0.15)' }}>
        Job Spooler Queue &nbsp;·&nbsp; {jobs.length} jobs
      </div>

      <div style={{ flex: 1, overflow: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
          <thead>
            <tr>
              <th style={{ ...th, width: 80 }} onClick={() => toggleSort('status')}>Status{arrow('status')}</th>
              <th style={{ ...th, width: 300 }} onClick={() => toggleSort('jobName')}>Job{arrow('jobName')}</th>
              <th style={{ ...th, width: 110 }} onClick={() => toggleSort('ripProgress')}>Progress{arrow('ripProgress')}</th>
            </tr>
          </thead>
          <tbody>
            {sorted.length === 0 && (
              <tr>
                <td colSpan={3} style={{ ...td, textAlign: 'center', color: 'var(--ps-text-dim)', padding: 20 }}>
                  No jobs in queue. Ingest artwork to begin.
                </td>
              </tr>
            )}
            {sorted.map((row) => (
              <tr key={row.id} style={{ background: row.status === 'failed' ? 'rgba(239,68,68,0.04)' : 'transparent' }}>
                <td style={td}>
                  <span style={{
                    display: 'inline-flex', alignItems: 'center', gap: 4,
                    padding: '1px 6px', borderRadius: 'var(--ps-radius-sm)',
                    background: `${STATUS_COLOR[row.status]}15`,
                    color: STATUS_COLOR[row.status],
                    fontSize: 10, fontWeight: 700,
                  }}>
                    <span style={{ width: 5, height: 5, borderRadius: '50%', display: 'inline-block', background: STATUS_COLOR[row.status] }} />
                    {STATUS_LABEL[row.status] ?? row.status}
                  </span>
                </td>
                <td style={td}>
                  <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                    <span style={{ color: 'var(--ps-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 11 }}>{row.filename}</span>
                    <span style={{ color: 'var(--ps-text-dim)', fontSize: 9 }}>{row.id}</span>
                  </div>
                </td>
                <td style={td}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <div style={barOuter}>
                      <div style={{ height: '100%', width: `${row.progress}%`, background: row.progress === 100 ? 'var(--ps-emerald)' : '#fbbf24', borderRadius: 3, transition: 'width 0.5s' }} />
                    </div>
                    <span style={{ fontSize: 10, color: row.progress === 100 ? 'var(--ps-emerald-light)' : 'var(--ps-text-dim)', width: 28, textAlign: 'right' }}>
                      {Math.round(row.progress)}%
                    </span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
