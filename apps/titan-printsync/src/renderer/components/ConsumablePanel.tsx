import { useEffect, useState } from 'react';

interface ConsumableRow {
  name: string;
  kind: string;
  color: string;
  capacityMl: number;
  currentMl: number;
  percentRemaining: number;
  installedAt: number;
  replacedAt: number | null;
}

interface DepletionForecast {
  name: string;
  currentMl: number;
  percentRemaining: number;
  status: string;
  rateMlPerHour: number;
  hoursToDepletion: number;
  estimatedDepletionAt: number | null;
  confidence: number;
}

const statusTone = (status: string): string => {
  if (status === 'empty') return '#fc8181';
  if (status === 'low') return '#d69e2e';
  return 'var(--ps-emerald-light)';
};

const statusTrack = (status: string): string => {
  if (status === 'empty') return '#fc8181';
  if (status === 'low') return '#d69e2e';
  return 'var(--ps-emerald)';
};

const formatDate = (ts: number | null): string => {
  if (!ts) return '—';
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
};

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
  bar: {
    width: '100%', height: 6,
    background: 'rgba(38,52,58,0.4)',
    borderRadius: 3, overflow: 'hidden' as const, marginTop: 4,
  },
  barFill: (pct: number, color: string) => ({
    height: '100%',
    borderRadius: 3,
    background: `linear-gradient(90deg, ${color}, ${color})`,
    width: `${Math.min(Math.max(pct, 0), 100)}%`,
    transition: 'width 0.5s',
  }),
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
};

export function ConsumablePanel() {
  const [consumables, setConsumables] = useState<ConsumableRow[]>([]);
  const [forecasts, setForecasts] = useState<DepletionForecast[]>([]);
  const [deviceId, setDeviceId] = useState('');
  const [live, setLive] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = () => {
    const api = window.titanPrintsync?.daemon;
    if (!api) return;
    api.getConsumables()
      .then((res) => {
        if (res.error) { setError(res.error); return; }
        setError(null);
        setDeviceId(res.deviceId);
        setConsumables(res.consumables as ConsumableRow[] ?? []);
        setForecasts(res.forecasts as DepletionForecast[] ?? []);
      })
      .catch(() => setError('Consumable service unavailable'));
  };

  useEffect(() => {
    const api = window.titanPrintsync?.daemon;
    if (!api) return;
    refresh();
    const unsub = api.onConsumableState((data) => {
      if (data.error) { setError(data.error); return; }
      const payload = data.event?.payload as {
        deviceId: string;
        consumables: ConsumableRow[];
        forecasts: DepletionForecast[];
      } | undefined;
      if (!payload) return;
      setDeviceId(payload.deviceId);
      setConsumables(payload.consumables ?? []);
      setForecasts(payload.forecasts ?? []);
      setLive(true);
    });
    return () => unsub();
  }, []);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={s.header}>
        <div>
          <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--ps-text-dim)', letterSpacing: '0.04em' }}>CONSUMABLE LIFECYCLE</div>
          <div style={{ fontSize: 9, color: 'var(--ps-text-dim)', marginTop: 1 }}>levels · refills · depletion forecasts</div>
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

      {consumables.length === 0 ? (
        <div style={{ ...s.card, ...s.empty }}>No ink consumables reported yet</div>
      ) : (
        consumables.map((c) => {
          const forecast = forecasts.find((f) => f.name === c.name);
          return (
            <div key={`${c.name}-${deviceId}`} style={s.card}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontWeight: 700, color: 'var(--ps-text-muted)', fontSize: 11 }}>{c.name}</div>
                  <div style={{ fontSize: 8, color: 'var(--ps-text-dim)' }}>{c.color} cartridge</div>
                </div>
                <div style={s.chip(statusTone(c.percentRemaining <= 0 ? 'empty' : c.percentRemaining <= 20 ? 'low' : 'ok'))}>
                  {c.percentRemaining <= 0 ? 'empty' : c.percentRemaining <= 20 ? 'low' : 'ok'}
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 6 }}>
                <span style={s.label}>Remaining</span>
                <span style={{ fontSize: 14, fontWeight: 700, color: statusTone(c.percentRemaining <= 0 ? 'empty' : c.percentRemaining <= 20 ? 'low' : 'ok') }}>
                  {c.percentRemaining.toFixed(0)}%
                </span>
              </div>
              <div style={s.bar}>
                <div style={s.barFill(c.percentRemaining, statusTrack(c.percentRemaining <= 0 ? 'empty' : c.percentRemaining <= 20 ? 'low' : 'ok'))} />
              </div>

              {forecast && forecast.estimatedDepletionAt && (
                <div style={{ ...s.row, marginTop: 6 }}>
                  <span style={s.label}>Projected depletion</span>
                  <span style={{ ...s.value, color: forecast.hoursToDepletion < 24 * 7 ? '#fc8181' : 'var(--ps-text-muted)' }}>
                    {formatDate(forecast.estimatedDepletionAt)}
                  </span>
                </div>
              )}
              {forecast && (
                <div style={s.row}>
                  <span style={s.label}>Consumption rate</span>
                  <span style={s.value}>
                    {Math.abs(forecast.rateMlPerHour).toFixed(2)}%/h · confidence {(forecast.confidence * 100).toFixed(0)}%
                  </span>
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}