import { useState, useCallback } from 'react';

interface ChannelCost {
  channelName: string;
  totalPicoliters: number;
  totalMilliliters: number;
  totalLitres: number;
  calculatedCost: number;
  percentOfTotal: number;
  kmEfficiency: number;
  dotGainFactor: number;
}

interface CostReport {
  jobId: string;
  totalCalculatedCost: number;
  channels: ChannelCost[];
  confidenceScore: number;
  totalPicoliters: number;
  totalMilliliters: number;
  estimatedPrintTimeSeconds: number;
}

const SUBSTRATE_OPTIONS = [
  { id: 'vinyl-gloss', label: 'Vinyl Gloss' },
  { id: 'vinyl-matte', label: 'Vinyl Matte' },
  { id: 'canvas-matte', label: 'Canvas Matte' },
  { id: 'paper-premium', label: 'Paper Premium' },
  { id: 'backlit-film', label: 'Backlit Film' },
  { id: 'corrugated', label: 'Corrugated Board' },
];

export function InkCostAnalyticsPanel() {
  const [substrateId, setSubstrateId] = useState('vinyl-gloss');
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [costReport, setCostReport] = useState<CostReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  const triggerFluidAnalyticsPass = useCallback(async () => {
    setIsEvaluating(true);
    setError(null);
    const layoutDotMatrix: Record<string, { small: number; medium: number; large: number }> = {
      Cyan: { small: 4500000, medium: 2100000, large: 850000 },
      Magenta: { small: 3800000, medium: 1900000, large: 920000 },
      Yellow: { small: 1200000, medium: 500000, large: 110000 },
      Black: { small: 950000, medium: 300000, large: 45000 },
      White: { small: 0, medium: 0, large: 0 },
    };
    try {
      const response = await window.titanPrintsync?.intel?.calculateInkCost({
        jobId: `TXT-${Date.now()}`,
        matrix: layoutDotMatrix,
        substrateId,
      });
      if (response?.success && response.report) setCostReport(response.report);
      else setError(response?.error ?? 'No report returned');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsEvaluating(false);
    }
  }, [substrateId]);

  const s = {
    select: {
      width: '100%',
      background: 'var(--ps-bg-input)',
      border: '1px solid var(--ps-border)',
      borderRadius: 'var(--ps-radius-sm)',
      padding: '4px 8px',
      fontSize: 11,
      color: 'var(--ps-text)',
      fontFamily: 'var(--ps-mono)',
      outline: 'none',
      cursor: 'pointer',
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
    card: { background: 'rgba(8,12,15,0.6)', border: '1px solid var(--ps-border)', borderRadius: 'var(--ps-radius)', padding: 10 },
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ borderBottom: '1px solid var(--ps-border)', paddingBottom: 6 }}>
        <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--ps-text-dim)', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
          Production Intelligence
        </div>
        <div style={{ fontSize: 9, color: 'var(--ps-text-dim)' }}>InkEstimator Module</div>
      </div>

      <div>
        <div style={{ fontSize: 10, color: 'var(--ps-text-muted)', fontFamily: 'var(--ps-mono)', fontWeight: 700, marginBottom: 4 }}>SUBSTRATE</div>
        <select value={substrateId} onChange={(e) => setSubstrateId(e.target.value)} style={s.select}>
          {SUBSTRATE_OPTIONS.map((opt) => (
            <option key={opt.id} value={opt.id}>{opt.label}</option>
          ))}
        </select>
      </div>

      <button onClick={triggerFluidAnalyticsPass} disabled={isEvaluating} style={s.btn(isEvaluating)} type="button">
        {isEvaluating ? 'SOLVING...' : 'RUN FLUID CONSUMPTION PASS'}
      </button>

      {error && (
        <div style={{ fontSize: 10, fontFamily: 'var(--ps-mono)', color: '#fc8181', background: 'rgba(229,62,62,0.08)', border: '1px solid rgba(229,62,62,0.2)', borderRadius: 'var(--ps-radius-sm)', padding: '4px 8px' }}>
          {error}
        </div>
      )}

      {costReport && (
        <>
          <div style={s.card}>
            {costReport.channels.map((chan) => (
              <div key={chan.channelName} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, fontFamily: 'var(--ps-mono)', padding: '2px 0' }}>
                <span style={{ color: 'var(--ps-text-label)' }}>{chan.channelName}</span>
                <span style={{ color: 'var(--ps-text)' }}>{chan.totalMilliliters.toFixed(4)} mL</span>
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, fontWeight: 700, borderTop: '1px solid var(--ps-border)', paddingTop: 8 }}>
            <span style={{ color: 'var(--ps-text-label)' }}>TOTAL EST. INK COST:</span>
            <span style={{ color: 'var(--ps-emerald-light)', fontSize: 14 }}>${costReport.totalCalculatedCost.toFixed(2)}</span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px 12px', fontSize: 10, fontFamily: 'var(--ps-mono)' }}>
            <span style={{ color: 'var(--ps-text-label)' }}>Volume</span>
            <span style={{ color: 'var(--ps-text)', textAlign: 'right' }}>{costReport.totalMilliliters.toFixed(4)} mL</span>
            <span style={{ color: 'var(--ps-text-label)' }}>Print Time</span>
            <span style={{ color: 'var(--ps-text)', textAlign: 'right' }}>{Math.round(costReport.estimatedPrintTimeSeconds / 60)} min</span>
          </div>

          <div style={{ fontSize: 9, color: 'var(--ps-text-dim)', textAlign: 'right' }}>
            Accuracy: {(costReport.confidenceScore * 100).toFixed(1)}%
          </div>
        </>
      )}
    </div>
  );
}
