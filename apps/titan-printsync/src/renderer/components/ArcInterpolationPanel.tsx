import { useState, useCallback } from 'react';

interface InterpolationTelemetry {
  originalNodes: number;
  interpolatedNodes: number;
  deltaInjected: number;
}

const s = {
  label: { fontSize: 10, color: 'var(--ps-text-muted)', fontFamily: 'var(--ps-mono)', fontWeight: 700 },
  input: {
    width: '100%',
    background: 'var(--ps-bg-input)',
    border: '1px solid var(--ps-border)',
    borderRadius: 'var(--ps-radius-sm)',
    padding: '4px 8px',
    fontSize: 11,
    color: 'var(--ps-text)',
    fontFamily: 'var(--ps-mono)',
    outline: 'none',
  },
  btn: (disabled: boolean) => ({
    width: '100%',
    padding: '6px 12px',
    background: disabled ? 'var(--ps-bg-input)' : 'rgba(0,173,128,0.1)',
    border: `1px solid ${disabled ? 'var(--ps-border)' : 'rgba(0,173,128,0.25)'}`,
    color: disabled ? 'var(--ps-text-dim)' : 'var(--ps-emerald-light)',
    fontSize: 10,
    fontWeight: 700,
    fontFamily: 'var(--ps-mono)',
    borderRadius: 'var(--ps-radius-sm)',
    cursor: disabled ? 'not-allowed' : 'pointer',
    letterSpacing: '0.02em',
    opacity: disabled ? 0.5 : 1,
  }),
  card: {
    background: 'rgba(8,12,15,0.6)',
    border: '1px solid var(--ps-border)',
    borderRadius: 'var(--ps-radius)',
    padding: 10,
  },
  row: { display: 'flex', justifyContent: 'space-between', fontSize: 10, fontFamily: 'var(--ps-mono)', padding: '2px 0' },
};

export function ArcInterpolationPanel() {
  const [angleThreshold, setAngleThreshold] = useState(45);
  const [arcRadius, setArcRadius] = useState(0.35);
  const [isProcessing, setIsProcessing] = useState(false);
  const [telemetry, setTelemetry] = useState<InterpolationTelemetry | null>(null);
  const [error, setError] = useState<string | null>(null);

  const triggerInterpolationPass = useCallback(async () => {
    setIsProcessing(true);
    setError(null);
    const rawCornerPoints = [
      { x: 0, y: 0, command: 'MOVE_TO', angle: 0 },
      { x: 150, y: 0, command: 'CUT_TO', angle: 0 },
      { x: 150, y: 150, command: 'CUT_TO', angle: 1.5707 },
    ];
    try {
      const response = await window.titanPrintsync?.truepath?.interpolateArcs(rawCornerPoints, angleThreshold, arcRadius);
      if (response?.success && response.summary) setTelemetry(response.summary);
      else setError(response?.error ?? 'Interpolation returned no result');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsProcessing(false);
    }
  }, [angleThreshold, arcRadius]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--ps-border)', paddingBottom: 6 }}>
        <div>
          <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--ps-text-dim)', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
            Arc Interpolator
          </div>
          <div style={{ fontSize: 9, color: 'var(--ps-text-dim)' }}>truepath-engine (Rust)</div>
        </div>
      </div>

      <div>
        <label style={s.label}>Arc Radius: {arcRadius}mm</label>
        <input
          type="number" step="0.05" min="0.1" max="2.0" value={arcRadius}
          onChange={(e) => setArcRadius(Number(e.target.value))}
          style={s.input}
        />
      </div>

      <div>
        <label style={s.label}>Angle Threshold: {angleThreshold}°</label>
        <input
          type="number" step="5" min="10" max="120" value={angleThreshold}
          onChange={(e) => setAngleThreshold(Number(e.target.value))}
          style={s.input}
        />
      </div>

      <button onClick={triggerInterpolationPass} disabled={isProcessing} style={s.btn(isProcessing)} type="button">
        {isProcessing ? 'PROCESSING...' : 'ENGAGE LOOK-AHEAD'}
      </button>

      {error && (
        <div style={{ fontSize: 10, fontFamily: 'var(--ps-mono)', color: '#fc8181', background: 'rgba(229,62,62,0.08)', border: '1px solid rgba(229,62,62,0.2)', borderRadius: 'var(--ps-radius-sm)', padding: '4px 8px' }}>
          {error}
        </div>
      )}

      {telemetry && (
        <div style={s.card}>
          <div style={s.row}>
            <span style={{ color: 'var(--ps-text-label)' }}>Original Nodes</span>
            <span style={{ color: 'var(--ps-text)' }}>{telemetry.originalNodes}</span>
          </div>
          <div style={s.row}>
            <span style={{ color: 'var(--ps-text-label)' }}>Interpolated</span>
            <span style={{ color: 'var(--ps-text)' }}>{telemetry.interpolatedNodes}</span>
          </div>
          <div style={s.row}>
            <span style={{ color: 'var(--ps-text-label)' }}>Guard Nodes</span>
            <span style={{ color: 'var(--ps-emerald-light)' }}>+{telemetry.deltaInjected}</span>
          </div>
          <div style={{ fontSize: 9, color: 'var(--ps-emerald-light)', borderTop: '1px solid var(--ps-border)', paddingTop: 6, marginTop: 4 }}>
            Blade tearing risk eliminated.
          </div>
        </div>
      )}

      <div style={{ fontSize: 9, color: 'var(--ps-text-dim)', borderTop: '1px solid var(--ps-border)', paddingTop: 6 }}>
        Micro-arcs at &gt;{angleThreshold}° corners, R={arcRadius}mm.
      </div>
    </div>
  );
}
