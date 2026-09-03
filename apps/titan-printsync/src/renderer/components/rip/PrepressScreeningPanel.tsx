import { useEffect } from 'react';
import {
  usePrepressEngineStore,
  CHOKE_MAX_UM,
  CHOKE_STEP_UM,
  TIL_MAX,
  TIL_MIN,
  TIL_STEP,
  type ScreeningMode,
  type VsdtLadderMode,
} from '../../state/prepressEngineStore.js';

const SCREENING_OPTIONS: { id: ScreeningMode; label: string; desc: string }[] = [
  { id: 'poisson_disk', label: 'Poisson-Disk Electrostatic', desc: 'SIMD particle relaxation, no moiré' },
  { id: 'stochastic_v4', label: 'Stochastic FM v4', desc: '2nd-gen blue-noise mask, per channel' },
  { id: 'error_diffusion', label: 'Jarvis-Judice-Ninke', desc: 'Serpentine error diffusion' },
];

const VSDT_MODES: { id: VsdtLadderMode; label: string; desc: string; pl: number[] }[] = [
  { id: 'fine', label: 'Fine', desc: '1.5 pL', pl: [0, 1.5, 2.3, 3.5] },
  { id: 'balanced', label: 'Balanced', desc: '2.3 pL', pl: [0, 2.3, 3.5, 6.5] },
  { id: 'high_speed', label: 'High Speed', desc: '3.5 pL', pl: [0, 3.5, 6.5, 9.0] },
];

export function PrepressScreeningPanel() {
  const {
    underwhiteChokeMicrons,
    totalInkLimitPercent,
    vsdtLadderMode,
    screeningMode,
    gpuAcceleration,
    outOfGamutWarning,
    dirty,
    lastResult,
    setUnderwhiteChokeMicrons,
    setTotalInkLimitPercent,
    setVsdtLadderMode,
    setScreeningMode,
    setGpuAcceleration,
    setOutOfGamutWarning,
    commit,
    syncFromEngine,
  } = usePrepressEngineStore();

  useEffect(() => {
    syncFromEngine();
  }, [syncFromEngine]);

  const handle = (fn: () => void) => {
    fn();
    void commit();
  };

  const s = {
    section: { marginBottom: 14 } as React.CSSProperties,
    header: {
      fontSize: 10, fontFamily: 'var(--ps-mono)', color: 'var(--ps-text-label)',
      fontWeight: 700, textTransform: 'uppercase' as const, letterSpacing: '0.04em',
      display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8,
    },
    label: {
      fontSize: 10, fontFamily: 'var(--ps-mono)', color: 'var(--ps-text-dim)',
      display: 'flex', alignItems: 'center', gap: 6,
    },
    value: {
      fontSize: 11, fontFamily: 'var(--ps-mono)', color: 'var(--ps-text)', fontWeight: 700,
    },
    select: {
      width: '100%', padding: '5px 6px', fontSize: 11, fontFamily: 'var(--ps-mono)',
      background: 'var(--ps-bg-input)', border: '1px solid var(--ps-border)',
      color: 'var(--ps-text)', borderRadius: 'var(--ps-radius-sm)', outline: 'none',
      cursor: 'pointer',
    },
    chip: {
      padding: '3px 7px', fontSize: 10, fontFamily: 'var(--ps-mono)',
      borderRadius: 'var(--ps-radius-sm)', cursor: 'pointer',
      border: '1px solid var(--ps-border)', background: 'rgba(16,24,28,0.4)',
      color: 'var(--ps-text)',
    },
    chipActive: {
      padding: '3px 7px', fontSize: 10, fontFamily: 'var(--ps-mono)',
      borderRadius: 'var(--ps-radius-sm)', cursor: 'pointer',
      border: '1px solid rgba(0,173,128,0.35)',
      background: 'rgba(0,173,128,0.1)',
      color: 'var(--ps-emerald-light)',
    },
  };

  const sliderStyle = (value: number, min: number, max: number) => ({
    width: '100%', height: 4, appearance: 'none' as const,
    background: `linear-gradient(to right, var(--ps-emerald) ${((value - min) / (max - min)) * 100}%, rgba(15,23,30,0.6) ${((value - min) / (max - min)) * 100}%)`,
    borderRadius: 2, outline: 'none', cursor: 'pointer', margin: '4px 0',
  });

  return (
    <div className="ps-docker-body ps-prepress-panel" style={{ display: 'flex', flexDirection: 'column' }}>
      {/* Engine status + commit indicator */}
      {(dirty || lastResult) && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
          <span style={{ fontSize: 9, fontFamily: 'var(--ps-mono)', color: 'var(--ps-text-dim)' }}>
            {dirty ? '● unsaved changes' : lastResult?.applied ? '✓ applied' : '—'}
            {lastResult && !lastResult.applied && lastResult.message ? ` · ${lastResult.message}` : ''}
          </span>
          <span style={{
            fontSize: 9, fontFamily: 'var(--ps-mono)', padding: '1px 6px', borderRadius: 'var(--ps-radius-sm)',
            border: '1px solid rgba(0,173,128,0.35)', color: 'var(--ps-emerald-light)',
            background: 'rgba(0,173,128,0.08)',
          }}>
            {lastResult?.tier === 'native' ? 'NATIVE ENGINE' : lastResult?.tier === 'queued' ? 'QUEUED' : 'CONFIGURED'}
          </span>
        </div>
      )}

      {/* Sub-Micron Underwhite Choke */}
      <div style={s.section}>
        <div style={s.header}>
          <LayersIcon />
          <span>White Choke Erosion</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <span style={s.label}>Underwhite choke</span>
          <span style={{ ...s.value, color: 'var(--ps-cyan, #22d3ee)' }}>
            {underwhiteChokeMicrons.toFixed(2)} μm
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={CHOKE_MAX_UM}
          step={CHOKE_STEP_UM}
          value={underwhiteChokeMicrons}
          onChange={(e) => handle(() => setUnderwhiteChokeMicrons(parseFloat(e.target.value)))}
          style={sliderStyle(underwhiteChokeMicrons, 0, CHOKE_MAX_UM)}
        />
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9, fontFamily: 'var(--ps-mono)', color: 'var(--ps-text-dim)' }}>
          <span>0.00 μm (Off)</span>
          <span>{CHOKE_MAX_UM.toFixed(2)} μm (6 step)</span>
        </div>
        {lastResult?.chokeMicrons != null && lastResult.screeningKind === 'error_diffusion' && (
          <div style={{ fontSize: 9, fontFamily: 'var(--ps-mono)', color: 'var(--ps-amber, #fbbf24)', marginTop: 4 }}>
            ⚠ ED mode: choke forwarded as {lastResult.chokeMicrons.toFixed(2)} μm
          </div>
        )}
      </div>

      {/* Total Ink Limit (TIL) */}
      <div style={s.section}>
        <div style={s.header}>
          <ShieldIcon />
          <span>Total Ink Limit</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <span style={s.label}>Coverage hard-cap</span>
          <span style={{ ...s.value, color: 'var(--ps-amber, #fbbf24)' }}>{totalInkLimitPercent}%</span>
        </div>
        <input
          type="range"
          min={TIL_MIN}
          max={TIL_MAX}
          step={TIL_STEP}
          value={totalInkLimitPercent}
          onChange={(e) => handle(() => setTotalInkLimitPercent(parseInt(e.target.value)))}
          style={sliderStyle(totalInkLimitPercent, TIL_MIN, TIL_MAX)}
        />
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9, fontFamily: 'var(--ps-mono)', color: 'var(--ps-text-dim)' }}>
          <span>{TIL_MIN}% (Eco)</span>
          <span>{(TIL_MIN + TIL_MAX) / 2}% (Std)</span>
          <span>{TIL_MAX}% (Max)</span>
        </div>
      </div>

      {/* Halftoning & Screening Core */}
      <div style={s.section}>
        <div style={s.header}>
          <CpuIcon />
          <span>Halftone Dithering Core</span>
        </div>
        {SCREENING_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => handle(() => setScreeningMode(opt.id))}
            style={{
              display: 'block', width: '100%', textAlign: 'left', padding: '5px 7px',
              marginBottom: 3,
              background: screeningMode === opt.id ? 'rgba(99,102,241,0.12)' : 'rgba(16,24,28,0.3)',
              border: `1px solid ${screeningMode === opt.id ? 'rgba(99,102,241,0.4)' : 'var(--ps-border)'}`,
              borderRadius: 'var(--ps-radius-sm)', cursor: 'pointer',
              fontFamily: 'var(--ps-mono)',
            }}
          >
            <div style={{ fontSize: 10, color: screeningMode === opt.id ? '#818cf8' : 'var(--ps-text)' }}>
              {screeningMode === opt.id ? '● ' : '○ '}{opt.label}
            </div>
            <div style={{ fontSize: 9, color: 'var(--ps-text-dim)', marginTop: 1 }}>{opt.desc}</div>
          </button>
        ))}
      </div>

      {/* VSDT Drop Volume Ladder */}
      <div style={s.section}>
        <div style={s.header}>
          <DropletIcon />
          <span>VSDT Drop Volume Ladder</span>
        </div>
        <div style={{ display: 'flex', gap: 4 }}>
          {VSDT_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => handle(() => setVsdtLadderMode(m.id))}
              style={{
                flex: 1, padding: '5px 4px', fontSize: 10, fontFamily: 'var(--ps-mono)',
                borderRadius: 'var(--ps-radius-sm)', cursor: 'pointer', textAlign: 'center',
                border: vsdtLadderMode === m.id ? '1px solid rgba(0,173,128,0.35)' : '1px solid var(--ps-border)',
                background: vsdtLadderMode === m.id ? 'rgba(0,173,128,0.1)' : 'rgba(16,24,28,0.4)',
                color: vsdtLadderMode === m.id ? 'var(--ps-emerald-light)' : 'var(--ps-text)',
              }}
            >
              <div style={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.03em' }}>{m.label}</div>
              <div style={{ fontSize: 8, color: 'var(--ps-text-dim)', marginTop: 1 }}>{m.desc}</div>
            </button>
          ))}
        </div>
        {lastResult?.vsdtLadderPL && (
          <div style={{ fontSize: 9, fontFamily: 'var(--ps-mono)', color: 'var(--ps-text-dim)', marginTop: 4 }}>
            Ladder: {lastResult.vsdtLadderPL.map((v) => `${v} pL`).join(' · ')}
          </div>
        )}
      </div>

      {/* Engine toggles */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 4, borderTop: '1px solid var(--ps-border)' }}>
        <ToggleRow
          label="GPU Acceleration (Vulkan)"
          value={gpuAcceleration}
          onChange={(v) => handle(() => setGpuAcceleration(v))}
        />
        <ToggleRow
          label="Out-of-Gamut Warning"
          value={outOfGamutWarning}
          onChange={(v) => handle(() => setOutOfGamutWarning(v))}
          accent="var(--ps-rose, #fb7185)"
        />
      </div>
    </div>
  );
}

/* ── Toggle row ── */

function ToggleRow({
  label,
  value,
  onChange,
  accent = 'var(--ps-emerald)',
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
  accent?: string;
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '2px 0' }}>
      <span style={{ fontSize: 10, fontFamily: 'var(--ps-mono)', color: 'var(--ps-text-dim)' }}>{label}</span>
      <button
        type="button"
        onClick={() => onChange(!value)}
        style={{
          width: 32, height: 16, borderRadius: 8,
          background: value ? accent : 'rgba(38,52,58,0.5)',
          border: 'none', cursor: 'pointer', position: 'relative',
          transition: 'background 0.2s',
        }}
      >
        <span style={{
          position: 'absolute', top: 2, width: 12, height: 12, borderRadius: '50%',
          background: '#fff', transition: 'left 0.2s',
          left: value ? 18 : 2,
        }} />
      </button>
    </div>
  );
}

/* ── Inline SVG icons (lucide-style) ── */

function LayersIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--ps-cyan, #22d3ee)' }}>
      <path d="M12 2 2 7l10 5 10-5-10-5z" /><path d="m2 17 10 5 10-5" /><path d="m2 12 10 5 10-5" />
    </svg>
  );
}

function ShieldIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--ps-amber, #fbbf24)' }}>
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    </svg>
  );
}

function CpuIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" style={{ color: '#818cf8' }}>
      <rect x="4" y="4" width="16" height="16" rx="2" /><rect x="9" y="9" width="6" height="6" />
      <path d="M9 1v3m6-3v3M9 20v3m6-3v3M1 9h3m-3 6h3M20 9h3m-3 6h3" />
    </svg>
  );
}

function DropletIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--ps-emerald-light)' }}>
      <path d="M12 2.7s6 6.8 6 11.3a6 6 0 0 1-12 0C6 9.5 12 2.7 12 2.7z" />
    </svg>
  );
}
