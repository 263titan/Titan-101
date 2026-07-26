import { useState } from 'react';
import { useWorkspaceStore } from '../state/useWorkspaceStore.js';

const RESOLUTIONS = ['720 × 720 DPI', '1440 × 1440 DPI'] as const;
const PASS_COUNTS = ['4-Pass', '8-Pass', '12-Pass'] as const;

const ICC_PROFILES = [
  { id: 'srgb-v4', label: 'sRGB IEC61966 v4 — Perceptual' },
  { id: 'adobergb-v4', label: 'Adobe RGB (1998) v4 — Relative Colorimetric' },
  { id: 'fogra39', label: 'FOGRA39 (ISO 12647-2) — Absolute Colorimetric' },
  { id: 'gracol2013', label: 'GRACoL 2013 — Saturation' },
  { id: 'cmyk-best', label: 'Titan CMYK Optimized — v4 GDI Hybrid' },
];

const HALFTONE_MODES = [
  { id: 'adaptive-stochastic', label: 'Adaptive Stochastic FM', desc: '2nd-gen blue-noise mask tuned per channel' },
  { id: 'error-diffusion', label: 'Error Diffusion', desc: 'Floyd-Steinberg with serpentine scan' },
  { id: 'hybrid-dither', label: 'Hybrid Dither (AM/FM)', desc: 'AM screen in highlights, FM in shadows' },
] as const;

export function RipColorInspectorPanel() {
  const { activeJob, selectedSubstrateId, substrates, setSubstrate, togglePanel } = useWorkspaceStore();
  const panel = useWorkspaceStore((s) => s.panels.find((p) => p.id === 'properties-manager'));

  const [resolution, setResolution] = useState<string>(RESOLUTIONS[1]);
  const [passCount, setPassCount] = useState<string>(PASS_COUNTS[1]);
  const [bidirectional, setBidirectional] = useState(true);
  const [iccProfile, setIccProfile] = useState(ICC_PROFILES[0]!.id);
  const [deltaE, setDeltaE] = useState(1.5);
  const [halftone, setHalftone] = useState<string>(HALFTONE_MODES[0].id);
  const [whiteDensity, setWhiteDensity] = useState(85);
  const [varnishDensity, setVarnishDensity] = useState(70);
  const [chokeBleed, setChokeBleed] = useState(0.3);
  const [useBoundingBox, setUseBoundingBox] = useState(true);
  const [tintFill, setTintFill] = useState(100);

  if (!panel?.isVisible) return null;

  const s = {
    section: { marginBottom: 0 } as React.CSSProperties,
    header: {
      fontSize: 10, fontFamily: 'var(--ps-mono)', color: 'var(--ps-text-label)',
      fontWeight: 700, textTransform: 'uppercase' as const, letterSpacing: '0.04em',
      marginBottom: 6,
    },
    label: {
      fontSize: 10, fontFamily: 'var(--ps-mono)', color: 'var(--ps-text-dim)',
      marginBottom: 3,
    },
    value: {
      fontSize: 11, fontFamily: 'var(--ps-mono)', color: 'var(--ps-text)',
    },
    select: {
      width: '100%', padding: '5px 6px', fontSize: 11, fontFamily: 'var(--ps-mono)',
      background: 'var(--ps-bg-input)', border: '1px solid var(--ps-border)',
      color: 'var(--ps-text)', borderRadius: 'var(--ps-radius-sm)', outline: 'none',
      cursor: 'pointer',
    },
    row: {
      display: 'flex', justifyContent: 'space-between', alignItems: 'center',
      padding: '2px 0',
    } as React.CSSProperties,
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

  const sliderStyle = (value: number, min = 0, max = 5) => ({
    width: '100%', height: 4, appearance: 'none' as const,
    background: `linear-gradient(to right, var(--ps-emerald) ${((value - min) / (max - min)) * 100}%, rgba(15,23,30,0.6) ${((value - min) / (max - min)) * 100}%)`,
    borderRadius: 2, outline: 'none', cursor: 'pointer',
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      {/* Substrate */}
      <div className="ps-docker-section">
        <div className="ps-docker-header" onClick={() => togglePanel('properties-manager')}>RIP &amp; Color Inspector</div>
        <div className="ps-docker-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>

          {/* ── Substrate ── */}
          <div style={s.section}>
            <div style={s.header}>Substrate</div>
            <select value={selectedSubstrateId} onChange={(e) => setSubstrate(e.target.value)} style={s.select}>
              {substrates.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>

          {/* ── Job Parameters ── */}
          <div style={s.section}>
            <div style={s.header}>Job Parameters</div>

            <div style={s.label}>Resolution</div>
            <div style={{ display: 'flex', gap: 4, marginBottom: 6 }}>
              {RESOLUTIONS.map((r) => (
                <button key={r} type="button" onClick={() => setResolution(r)}
                  style={resolution === r ? s.chipActive : s.chip}>
                  {r}
                </button>
              ))}
            </div>

            <div style={s.label}>Pass Count</div>
            <div style={{ display: 'flex', gap: 4, marginBottom: 6 }}>
              {PASS_COUNTS.map((p) => (
                <button key={p} type="button" onClick={() => setPassCount(p)}
                  style={passCount === p ? s.chipActive : s.chip}>
                  {p}
                </button>
              ))}
            </div>

            <div style={s.row}>
              <span style={s.label}>Bi-Directional Scan</span>
              <button
                type="button"
                onClick={() => setBidirectional((v) => !v)}
                style={{
                  width: 32, height: 16, borderRadius: 8,
                  background: bidirectional ? 'var(--ps-emerald)' : 'rgba(38,52,58,0.5)',
                  border: 'none', cursor: 'pointer', position: 'relative',
                  transition: 'background 0.2s',
                }}
              >
                <span style={{
                  position: 'absolute', top: 2, width: 12, height: 12, borderRadius: '50%',
                  background: '#fff', transition: 'left 0.2s',
                  left: bidirectional ? 18 : 2,
                }} />
              </button>
            </div>
          </div>

          {/* ── Spectral Color Engine ── */}
          <div style={s.section}>
            <div style={s.header}>36-Band Spectral Color Engine</div>

            <div style={s.label}>ICC Output Profile</div>
            <select value={iccProfile} onChange={(e) => setIccProfile(e.target.value)} style={{ ...s.select, marginBottom: 6 }}>
              {ICC_PROFILES.map((p) => (
                <option key={p.id} value={p.id}>{p.label}</option>
              ))}
            </select>

            <div style={s.label}>
              ΔE<sub>2000</sub> Tolerance&ensp;
              <span style={{ color: deltaE <= 1.5 ? 'var(--ps-emerald-light)' : deltaE <= 3 ? '#fbbf24' : '#fc8181', fontWeight: 700 }}>
                {deltaE.toFixed(1)}
              </span>
            </div>
            <input
              type="range" min={0.5} max={5} step={0.1}
              value={deltaE}
              onChange={(e) => setDeltaE(parseFloat(e.target.value))}
              style={sliderStyle(deltaE, 0.5, 5)}
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9, fontFamily: 'var(--ps-mono)', color: 'var(--ps-text-dim)' }}>
              <span>Strict (0.5)</span>
              <span>Loose (5.0)</span>
            </div>
          </div>

          {/* ── Spot Channel Mapping ── */}
          <div style={s.section}>
            <div style={s.header}>Spot Channel Mapping</div>

            <div style={s.label}>White Ink Density</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
              <input
                type="range" min={0} max={100} step={1}
                value={whiteDensity}
                onChange={(e) => setWhiteDensity(parseInt(e.target.value))}
                style={sliderStyle(whiteDensity, 0, 100)}
              />
              <span style={{ ...s.value, width: 32, textAlign: 'right' }}>{whiteDensity}%</span>
            </div>

            <div style={s.label}>Varnish Density</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
              <input
                type="range" min={0} max={100} step={1}
                value={varnishDensity}
                onChange={(e) => setVarnishDensity(parseInt(e.target.value))}
                style={sliderStyle(varnishDensity, 0, 100)}
              />
              <span style={{ ...s.value, width: 32, textAlign: 'right' }}>{varnishDensity}%</span>
            </div>

            <div style={s.row}>
              <span style={s.label}>Bounding Box Mask</span>
              <button
                type="button"
                onClick={() => setUseBoundingBox((v) => !v)}
                style={{
                  width: 32, height: 16, borderRadius: 8,
                  background: useBoundingBox ? 'var(--ps-emerald)' : 'rgba(38,52,58,0.5)',
                  border: 'none', cursor: 'pointer', position: 'relative',
                  transition: 'background 0.2s',
                }}
              >
                <span style={{
                  position: 'absolute', top: 2, width: 12, height: 12, borderRadius: '50%',
                  background: '#fff', transition: 'left 0.2s',
                  left: useBoundingBox ? 18 : 2,
                }} />
              </button>
            </div>

            <div style={s.label}>Tint Fill</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
              <input
                type="range" min={0} max={100} step={1}
                value={tintFill}
                onChange={(e) => setTintFill(parseInt(e.target.value))}
                style={sliderStyle(tintFill, 0, 100)}
              />
              <span style={{ ...s.value, width: 32, textAlign: 'right' }}>{tintFill}%</span>
            </div>

            <div style={s.label}>Choke / Bleed</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <input
                type="range" min={-2} max={2} step={0.1}
                value={chokeBleed}
                onChange={(e) => setChokeBleed(parseFloat(e.target.value))}
                style={sliderStyle(chokeBleed, -2, 2)}
              />
              <span style={{ ...s.value, width: 44, textAlign: 'right' }}>
                {chokeBleed > 0 ? `+${chokeBleed.toFixed(1)}` : chokeBleed.toFixed(1)}mm
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9, fontFamily: 'var(--ps-mono)', color: 'var(--ps-text-dim)' }}>
              <span>Choke (−2mm)</span>
              <span>Bleed (+2mm)</span>
            </div>
          </div>

          {/* ── Halftone Screening ── */}
          <div style={{ ...s.section, marginBottom: 8 }}>
            <div style={s.header}>Halftone Screening</div>
            {HALFTONE_MODES.map((h) => (
              <button
                key={h.id}
                type="button"
                onClick={() => setHalftone(h.id)}
                style={{
                  display: 'block', width: '100%', textAlign: 'left', padding: '5px 7px',
                  marginBottom: 3,
                  background: halftone === h.id ? 'rgba(0,173,128,0.1)' : 'rgba(16,24,28,0.3)',
                  border: `1px solid ${halftone === h.id ? 'rgba(0,173,128,0.35)' : 'var(--ps-border)'}`,
                  borderRadius: 'var(--ps-radius-sm)', cursor: 'pointer',
                  fontFamily: 'var(--ps-mono)',
                }}
              >
                <div style={{ fontSize: 10, color: halftone === h.id ? 'var(--ps-emerald-light)' : 'var(--ps-text)' }}>
                  {halftone === h.id ? '● ' : '○ '}{h.label}
                </div>
                <div style={{ fontSize: 9, color: 'var(--ps-text-dim)', marginTop: 1 }}>{h.desc}</div>
              </button>
            ))}
          </div>

          {/* ── Active Job Summary ── */}
          {activeJob && (
            <div style={s.section}>
              <div style={s.header}>Active Job</div>
              <div style={s.row}><span style={s.label}>File</span><span style={s.value}>{activeJob.filename}</span></div>
              <div style={s.row}><span style={s.label}>Size</span><span style={s.value}>{activeJob.dimensions.widthMm} × {activeJob.dimensions.heightMm} mm</span></div>
              <div style={s.row}><span style={s.label}>Colors</span><span style={{ ...s.value, color: 'var(--ps-emerald-light)' }}>{activeJob.colorSpace}</span></div>
            </div>
          )}

        </div>
      </div>
    </div>
  );
}
