import { useEffect, useMemo, useState } from 'react';
import { DeviceTrendChart, type TrendPoint } from './DeviceTrendChart.js';

interface PiezoState {
  healthIndex: number;
  fatigueExponent: number;
  pulseRatio: number;
}

interface ThermalState {
  accumulator: number;
  maxRateCPerMin: number;
  stressIndex: number;
}

interface VoltageState {
  offsetV: number;
  driveVoltageV: number;
  updatedVelocityMS: number;
}

interface HealthEventPayload {
  deviceId: string;
  brand: string;
  model: string;
  headFamily: string;
  healthIndex: number;
  piezoFatigue: PiezoState | null;
  thermalShock: ThermalState;
  voltage: VoltageState;
  dropoutRatio: number;
  missingNozzles: number;
  cloggedNozzles: number;
  totalNozzles: number;
  operatingHours: number;
  sampledAt: number;
}

interface RulEventPayload {
  deviceId: string;
  component: string;
  headFamily?: string;
  rulHours: number;
  optimisticHours: number;
  pessimisticHours: number;
  confidence: number;
  failureProbability30d: number;
  slopePerHour: number;
  trend: string;
  calculatedAt: number;
}

interface AlertEntry {
  deviceId: string;
  severity: 'info' | 'warning' | 'critical';
  category: string;
  code: string;
  message: string;
  payload: unknown;
  occurredAt: number;
  acknowledgedAt?: number | null;
}

type TrendRange = '24h' | '7d' | '30d';

const RANGE_MS: Record<TrendRange, number> = {
  '24h': 24 * 3600000,
  '7d': 7 * 24 * 3600000,
  '30d': 30 * 24 * 3600000,
};

const healthTone = (h: number): string => {
  if (h >= 85) return 'var(--ps-emerald-light)';
  if (h >= 70) return '#d69e2e';
  return '#fc8181';
};

const healthTrack = (h: number): string => {
  if (h >= 85) return 'var(--ps-emerald)';
  if (h >= 70) return '#d69e2e';
  return '#fc8181';
};

const severityTone = (s: string): string => {
  if (s === 'critical') return '#fc8181';
  if (s === 'warning') return '#d69e2e';
  return 'var(--ps-emerald-light)';
};

const formatHours = (h: number): string => {
  if (h >= 1000) return `${(h / 1000).toFixed(1)}k h`;
  return `${Math.round(h)} h`;
};

const formatWhen = (ts: number): string => {
  const d = new Date(ts);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) +
    ' ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
};

export function DeviceHealthPanel() {
  const [health, setHealth] = useState<Map<string, HealthEventPayload>>(new Map());
  const [rul, setRul] = useState<Map<string, RulEventPayload>>(new Map());
  const [alerts, setAlerts] = useState<AlertEntry[]>([]);
  const [history, setHistory] = useState<Array<Record<string, unknown>>>([]);
  const [range, setRange] = useState<TrendRange>('24h');
  const [live, setLive] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const api = window.titanPrintsync?.daemon;
    if (!api) { setError('Daemon bridge unavailable'); return; }

    const unsubHealth = api.onDeviceHealthEvent((data) => {
      if (data.error) { setError(data.error); return; }
      setError(null);
      const payload = data.event?.payload as HealthEventPayload | undefined;
      if (!payload?.deviceId) return;
      setHealth((prev) => {
        const next = new Map(prev);
        next.set(payload.deviceId, payload);
        return next;
      });
    });

    const unsubRul = api.onDeviceRulForecast((data) => {
      if (data.error) { setError(data.error); return; }
      const payload = data.event?.payload as RulEventPayload | undefined;
      if (!payload?.deviceId) return;
      setRul((prev) => {
        const next = new Map(prev);
        next.set(payload.deviceId, payload);
        return next;
      });
    });

    const unsubAlerts = api.onDeviceAlert((data) => {
      if (data.error) { setError(data.error); return; }
      setError(null);
      const payload = data.event?.payload as AlertEntry | undefined;
      if (!payload?.occurredAt) return;
      setAlerts((prev) => [payload, ...prev].slice(0, 50));
    });

    api.subscribeDeviceHealth().then((res) => {
      setLive(Boolean(res.subscribed));
      if (res.error) setError(res.error);
    }).catch(() => setError('Device health subscription failed'));

    return () => {
      unsubHealth();
      unsubRul();
      unsubAlerts();
      void api.unsubscribeDeviceHealth();
    };
  }, []);

  useEffect(() => {
    const api = window.titanPrintsync?.daemon;
    if (!api) return;
    api.getDeviceHealthHistory({ sinceMs: Date.now() - RANGE_MS[range], limit: 5000 })
      .then((res) => {
        if (res.error) { setError(res.error); return; }
        setHistory(res.observations ?? []);
      })
      .catch(() => setError('Failed to load health history'));
  }, [range]);

  useEffect(() => {
    const api = window.titanPrintsync?.daemon;
    if (!api) return;
    api.getDeviceAlerts({ sinceMs: Date.now() - 7 * 86400000, limit: 50 })
      .then((res) => {
        if (!res.error) setAlerts(res.alerts as AlertEntry[] ?? []);
      })
      .catch(() => { /* silent — live feed still arrives */ });
  }, []);

  const healthDevices = [...health.values()].sort((a, b) => b.healthIndex - a.healthIndex);
  const rulDevices = [...rul.values()].sort((a, b) => a.rulHours - b.rulHours);
  const primaryDevice = healthDevices[0]?.deviceId ?? rulDevices[0]?.deviceId ?? '';

  const trendPoints: TrendPoint[] = useMemo(() => {
    if (!primaryDevice || history.length === 0) return [];
    return history
      .filter((o) => o.deviceId === primaryDevice)
      .map((o) => ({ x: Number(o.sampledAt), y: Number(o.healthIndex) }))
      .sort((a, b) => a.x - b.x);
  }, [history, primaryDevice]);

  const rulPoints: TrendPoint[] = useMemo(() => {
    if (!primaryDevice) return [];
    return [...rul.values()]
      .filter((f) => f.deviceId === primaryDevice)
      .map((f) => ({ x: f.calculatedAt, y: Math.min(100, (f.rulHours / 8760) * 100) }))
      .sort((a, b) => a.x - b.x);
  }, [rul, primaryDevice]);

  const s = {
    panel: {
      display: 'flex', flexDirection: 'column' as const, gap: 8,
    },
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
      width: '100%', height: 5,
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
    familyChip: {
      fontSize: 8, fontWeight: 700, letterSpacing: '0.04em',
      padding: '2px 6px', borderRadius: 'var(--ps-radius-sm)',
      border: '1px solid var(--ps-border)',
      color: 'var(--ps-text-dim)',
      textTransform: 'uppercase' as const,
    },
    rangeBtn: (active: boolean) => ({
      fontSize: 8, fontWeight: 700,
      padding: '2px 7px', borderRadius: 'var(--ps-radius-sm)',
      border: `1px solid ${active ? 'var(--ps-emerald)' : 'var(--ps-border)'}`,
      color: active ? 'var(--ps-emerald-light)' : 'var(--ps-text-dim)',
      background: active ? 'rgba(52,211,153,0.08)' : 'transparent',
      cursor: 'pointer',
      fontFamily: 'var(--ps-mono)',
    }),
  };

  return (
    <div style={s.panel}>
      <div style={s.header}>
        <div>
          <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--ps-text-dim)', letterSpacing: '0.04em' }}>DEVICE HEALTH</div>
          <div style={{ fontSize: 9, color: 'var(--ps-text-dim)', marginTop: 1 }}>print-head physics · nozzles · alerts</div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <div style={s.dot(live)} />
          <span style={{ fontSize: 9, fontWeight: 600, color: live ? 'var(--ps-emerald-light)' : 'var(--ps-text-dim)' }}>
            {live ? 'LIVE' : 'OFFLINE'}
          </span>
        </div>
      </div>

      {error && (
        <div style={{ ...s.card, borderColor: '#fc8181', color: '#fc8181', fontSize: 9 }}>
          {error}
        </div>
      )}

      {/* ── Alerts feed (#12) ──────────────────────────────────────────── */}
      <div style={s.card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 9, fontWeight: 700, color: 'var(--ps-text-dim)', letterSpacing: '0.04em' }}>ALERTS</span>
          <span style={{ fontSize: 8, color: 'var(--ps-text-dim)' }}>{alerts.length} in 7d</span>
        </div>
        {alerts.length === 0 ? (
          <div style={s.empty}>No alerts in window</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 6, maxHeight: 180, overflowY: 'auto' }}>
            {alerts.slice(0, 20).map((a) => (
              <div key={`${a.code}-${a.occurredAt}`} style={{ borderLeft: `2px solid ${severityTone(a.severity)}`, paddingLeft: 6, fontSize: 9 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ fontWeight: 700, color: severityTone(a.severity) }}>{a.severity.toUpperCase()}</span>
                  <span style={{ color: 'var(--ps-text-dim)' }}>{formatWhen(a.occurredAt)}</span>
                </div>
                <div style={{ color: 'var(--ps-text-muted)', marginTop: 1 }}>{a.message}</div>
                <div style={{ color: 'var(--ps-text-dim)', fontSize: 8, marginTop: 1 }}>
                  {a.deviceId} · {a.code}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── Trend charts (#12) ─────────────────────────────────────────── */}
      {primaryDevice && (
        <div style={s.card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 9, fontWeight: 700, color: 'var(--ps-text-dim)', letterSpacing: '0.04em' }}>TRENDS</span>
            <div style={{ display: 'flex', gap: 3 }}>
              {(['24h', '7d', '30d'] as TrendRange[]).map((r) => (
                <button key={r} style={s.rangeBtn(range === r)} onClick={() => setRange(r)} type="button">
                  {r}
                </button>
              ))}
            </div>
          </div>
          <div style={{ marginTop: 6 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 8, color: 'var(--ps-text-dim)' }}>
              <span>H(t) composite</span>
              <span>{trendPoints.length} samples</span>
            </div>
            <DeviceTrendChart data={trendPoints} color="var(--ps-emerald)" />
          </div>
          {rulPoints.length > 0 && (
            <div style={{ marginTop: 6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 8, color: 'var(--ps-text-dim)' }}>
                <span>RUL (normalized)</span>
                <span>{rulPoints.length} forecast points</span>
              </div>
              <DeviceTrendChart data={rulPoints} color="#d69e2e" />
            </div>
          )}
        </div>
      )}

      {healthDevices.length === 0 && rulDevices.length === 0 ? (
        <div style={{ ...s.card, ...s.empty }}>
          Waiting for sensor telemetry…
        </div>
      ) : (
        <>
          {healthDevices.map((h) => (
            <div key={`h-${h.deviceId}`} style={s.card}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontWeight: 700, color: 'var(--ps-text-muted)', fontSize: 11 }}>
                    {h.brand} {h.model}
                  </div>
                  <div style={{ fontSize: 8, color: 'var(--ps-text-dim)' }}>{h.deviceId}</div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  {h.dropoutRatio > 0.25 && (
                    <span style={{ fontSize: 8, fontWeight: 700, color: '#fc8181' }}>NOZZLE</span>
                  )}
                  <div style={s.familyChip}>{h.headFamily}</div>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 6 }}>
                <span style={s.label}>H(t) composite</span>
                <span style={{ fontSize: 16, fontWeight: 700, color: healthTone(h.healthIndex) }}>
                  {h.healthIndex.toFixed(1)}
                </span>
              </div>
              <div style={s.bar}>
                <div style={s.barFill(h.healthIndex, healthTrack(h.healthIndex))} />
              </div>

              <div style={s.row}>
                <span style={s.label}>Piezo fatigue</span>
                <span style={s.value}>
                  {h.piezoFatigue ? `${(h.piezoFatigue.healthIndex).toFixed(0)}%` : '—'}
                </span>
              </div>
              <div style={s.row}>
                <span style={s.label}>Nozzle dropout (#10)</span>
                <span style={{ ...s.value, color: h.dropoutRatio > 0.25 ? '#fc8181' : 'var(--ps-text-muted)' }}>
                  {(h.dropoutRatio * 100).toFixed(1)}% · {h.missingNozzles}/{h.totalNozzles} missing
                </span>
              </div>
              <div style={s.row}>
                <span style={s.label}>Thermal shock ΣdT</span>
                <span style={s.value}>
                  {h.thermalShock.accumulator.toFixed(1)} °C / {h.thermalShock.maxRateCPerMin.toFixed(1)} °C/min
                </span>
              </div>
              <div style={s.row}>
                <span style={s.label}>Drive ΔV</span>
                <span style={s.value}>
                  +{h.voltage.offsetV.toFixed(1)} V → {h.voltage.driveVoltageV.toFixed(1)} V
                </span>
              </div>
              <div style={s.row}>
                <span style={s.label}>Velocity</span>
                <span style={s.value}>{h.voltage.updatedVelocityMS.toFixed(2)} m/s</span>
              </div>
              <div style={s.row}>
                <span style={s.label}>Operating hours</span>
                <span style={s.value}>{Math.round(h.operatingHours).toLocaleString()} h</span>
              </div>
            </div>
          ))}

          {rulDevices.map((f) => (
            <div key={`f-${f.deviceId}`} style={s.card}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontWeight: 700, color: 'var(--ps-text-muted)', fontSize: 11 }}>
                    {f.deviceId} <span style={{ fontSize: 8, color: 'var(--ps-text-dim)' }}>— {f.component}</span>
                  </div>
                </div>
                <div style={s.familyChip}>{f.headFamily ?? f.trend}</div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 6 }}>
                <span style={s.label}>Estimated RUL</span>
                <span style={{ fontSize: 16, fontWeight: 700, color: healthTone(f.rulHours > 1000 ? 90 : f.rulHours > 400 ? 75 : 40) }}>
                  {formatHours(f.rulHours)}
                </span>
              </div>
              <div style={s.row}>
                <span style={s.label}>Range</span>
                <span style={s.value}>{formatHours(f.pessimisticHours)} – {formatHours(f.optimisticHours)}</span>
              </div>
              <div style={{ marginTop: 6 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9 }}>
                  <span style={{ color: 'var(--ps-text-dim)' }}>Confidence</span>
                  <span style={{ color: 'var(--ps-emerald-light)', fontWeight: 600 }}>{(f.confidence * 100).toFixed(0)}%</span>
                </div>
                <div style={s.bar}>
                  <div style={s.barFill(f.confidence * 100, 'var(--ps-emerald)')} />
                </div>
              </div>
              <div style={s.row}>
                <span style={s.label}>Failure risk (30d)</span>
                <span style={{ ...s.value, color: f.failureProbability30d > 10 ? '#fc8181' : 'var(--ps-emerald-light)' }}>
                  {f.failureProbability30d.toFixed(1)}%
                </span>
              </div>
              <div style={s.row}>
                <span style={s.label}>Degradation slope</span>
                <span style={s.value}>{f.slopePerHour >= 0 ? 'stable' : 'degrading'} ({f.slopePerHour.toFixed(4)}/h)</span>
              </div>
            </div>
          ))}
        </>
      )}
    </div>
  );
}