import { useState, useCallback } from 'react';

interface ArcProfile {
  radiusMm: number;
  angleThresholdDeg: number;
}

interface OptimizeSummary {
  distanceMm: number;
  durationSec: number;
  nodesCount: number;
  pathCount: number;
  travelReductionPercent: number;
}

const DEFAULT_ARC_PROFILE: ArcProfile = {
  radiusMm: 1.0,
  angleThresholdDeg: 30.0,
};

export function TruePathPanel() {
  const [arcProfile, setArcProfile] = useState<ArcProfile>(DEFAULT_ARC_PROFILE);
  const [isOptimizing, setIsOptimizing] = useState(false);
  const [summary, setSummary] = useState<OptimizeSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleOptimize = useCallback(async () => {
    setIsOptimizing(true);
    setError(null);
    try {
      const result = await window.titanPrintsync?.truepath?.optimize({
        paths: [],
        bladeOffset: 0.25,
        arcRadius: arcProfile.radiusMm,
        angleThreshold: arcProfile.angleThresholdDeg,
      });
      if (result?.success && result.summary) {
        setSummary(result.summary);
      } else {
        setError(result?.error ?? 'Optimization returned no result');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsOptimizing(false);
    }
  }, [arcProfile]);

  const s = {
    label: { fontSize: 10, color: 'var(--ps-text-muted)', fontFamily: 'var(--ps-mono)' },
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
      background: disabled ? 'var(--ps-bg-input)' : 'var(--ps-emerald)',
      border: 'none',
      color: disabled ? 'var(--ps-text-dim)' : '#070b0d',
      fontSize: 11,
      fontWeight: 600,
      fontFamily: 'var(--ps-font)',
      borderRadius: 'var(--ps-radius-sm)',
      cursor: disabled ? 'not-allowed' : 'pointer',
      opacity: disabled ? 0.5 : 1,
    }),
    resultCard: {
      background: 'rgba(8,12,15,0.6)',
      border: '1px solid var(--ps-border)',
      borderRadius: 'var(--ps-radius)',
      padding: 8,
    },
    resultRow: { display: 'flex', justifyContent: 'space-between', padding: '2px 0', fontSize: 10, fontFamily: 'var(--ps-mono)' },
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--ps-text-dim)', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
        TruePath Cut Optimization
      </div>

      <div>
        <label style={s.label}>Arc Radius (mm)</label>
        <input
          type="number" min="0.1" max="5.0" step="0.1"
          value={arcProfile.radiusMm}
          onChange={(e) => setArcProfile((p) => ({ ...p, radiusMm: parseFloat(e.target.value) || 1.0 }))}
          style={s.input}
        />
      </div>

      <div>
        <label style={s.label}>Angle Threshold (deg)</label>
        <input
          type="number" min="5" max="120" step="5"
          value={arcProfile.angleThresholdDeg}
          onChange={(e) => setArcProfile((p) => ({ ...p, angleThresholdDeg: parseFloat(e.target.value) || 30.0 }))}
          style={s.input}
        />
      </div>

      <button onClick={handleOptimize} disabled={isOptimizing} style={s.btn(isOptimizing)} type="button">
        {isOptimizing ? 'Optimizing...' : 'Optimize Cut Paths'}
      </button>

      {error && (
        <div style={{ fontSize: 10, fontFamily: 'var(--ps-mono)', color: '#fc8181', background: 'rgba(229,62,62,0.08)', border: '1px solid rgba(229,62,62,0.2)', borderRadius: 'var(--ps-radius-sm)', padding: '4px 8px' }}>
          {error}
        </div>
      )}

      {summary && (
        <div style={s.resultCard}>
          <div style={{ fontSize: 9, fontWeight: 700, color: 'var(--ps-text-dim)', letterSpacing: '0.04em', textTransform: 'uppercase', marginBottom: 4 }}>
            Results
          </div>
          <div style={s.resultRow}>
            <span style={{ color: 'var(--ps-text-label)' }}>Distance</span>
            <span style={{ color: 'var(--ps-text)' }}>{summary.distanceMm.toFixed(1)} mm</span>
          </div>
          <div style={s.resultRow}>
            <span style={{ color: 'var(--ps-text-label)' }}>Duration</span>
            <span style={{ color: 'var(--ps-text)' }}>{summary.durationSec.toFixed(2)}s</span>
          </div>
          <div style={s.resultRow}>
            <span style={{ color: 'var(--ps-text-label)' }}>Paths</span>
            <span style={{ color: 'var(--ps-text)' }}>{summary.pathCount}</span>
          </div>
          <div style={s.resultRow}>
            <span style={{ color: 'var(--ps-text-label)' }}>Reduction</span>
            <span style={{ color: 'var(--ps-emerald-light)' }}>{summary.travelReductionPercent.toFixed(1)}%</span>
          </div>
        </div>
      )}

      <div style={{ fontSize: 9, color: 'var(--ps-text-dim)', borderTop: '1px solid var(--ps-border)', paddingTop: 6 }}>
        Smooths sharp corners (&gt;{arcProfile.angleThresholdDeg}°) with R={arcProfile.radiusMm}mm arcs.
      </div>
    </div>
  );
}
