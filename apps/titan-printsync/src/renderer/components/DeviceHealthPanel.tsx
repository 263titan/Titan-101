import { useEffect, useState } from 'react';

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

const formatHours = (h: number): string => {
  if (h >= 1000) return `${(h / 1000).toFixed(1)}k h`;
  return `${Math.round(h)} h`;
};

export function DeviceHealthPanel() {
  const [health, setHealth] = useState<Map<string, HealthEventPayload>>(new Map());
  const [rul, setRul] = useState<Map<string, RulEventPayload>>(new Map());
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
      setError(null);
      const payload = data.event?.payload as RulEventPayload | undefined;
      if (!payload?.deviceId) return;
      setRul((prev) => {
        const next = new Map(prev);
        next.set(payload.deviceId, payload);
        return next;
      });
    });

    api.subscribeDeviceHealth().then((res) => {
      setLive(Boolean(res.subscribed));
      if (res.error) setError(res.error);
    }).catch(() => setError('Device health subscription failed'));

    return () => {
      unsubHealth();
      unsubRul();
      void api.unsubscribeDeviceHealth();
    };
  }, []);

  const healthDevices = [...health.values()].sort((a, b) => b.healthIndex - a.healthIndex);
  const rulDevices = [...rul.values()].sort((a, b) => a.rulHours - b.rulHours);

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
  };

  return (
    <div style={s.panel}>
      <div style={s.header}>
        <div>
          <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--ps-text-dim)', letterSpacing: '0.04em' }}>DEVICE HEALTH</div>
          <div style={{ fontSize: 9, color: 'var(--ps-text-dim)', marginTop: 1 }}>print-head physics pipeline</div>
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
                <div style={s.familyChip}>{h.headFamily}</div>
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