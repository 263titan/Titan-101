import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Droplets, Layers, ArrowLeft } from 'lucide-react';
import type { EngineProfile, EngineResolution } from '../../preload/index.js';

// ─────────────────────────────────────────────────────────────────────────────
// ScreeningPanel — Titan Resolution Matrix + RenderPlan metadata.
// Binds the plotvision-engine resolution matrix to the launcher UI via the
// preload engine bridge (`window.titan.engine.*`). The metadata shown here is
// the same RenderPlan payload the native bridge / titanrippen consumes.
// ─────────────────────────────────────────────────────────────────────────────

const PROFILES: string[] = [
  'Titan Express',
  'Titan Production',
  'Titan Precision',
  'Titan Master-Pro',
  'Titan Ultra-HD Master',
];

export function ScreeningPanel({ onBack }: { onBack: () => void }) {
  const [profiles, setProfiles] = useState<EngineProfile[]>([]);
  const [resolution, setResolution] = useState<EngineResolution | null>(null);
  const [selected, setSelected] = useState<string>('Titan Ultra-HD Master');
  const [rho, setRho] = useState(0.5);
  const [ladder, setLadder] = useState<{ ladderPL: number[]; levelIndex: number; dropPL: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const profilesRes = await window.titan.engine.getProfiles();
      setProfiles(profilesRes.profiles);
      const res = await window.titan.engine.resolveProfile('Titan Ultra-HD Master');
      if ('error' in res) setError(res.error);
      else setResolution(res);
    } catch (e) {
      setError(String(e));
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  // Re-resolve when the user switches profile.
  useEffect(() => {
    if (!selected) return;
    void (async () => {
      const res = await window.titan.engine.resolveProfile(selected);
      if ('error' in res) setError(res.error);
      else setResolution(res);
    })();
  }, [selected]);

  // Update the VSDT drop level as density changes.
  useEffect(() => {
    if (!selected) return;
    void (async () => {
      const res = await window.titan.engine.getVsdtLadder(selected, rho);
      if (!('error' in res)) {
        setLadder({ ladderPL: res.ladderPL, levelIndex: res.levelIndex, dropPL: res.dropPL });
      }
    })();
  }, [selected, rho]);

  const fp = (n: number) => n.toFixed(2);

  return (
    <motion.div
      className="titan-command-stage"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
    >
      <header className="titan-command-header drag">
        <div className="titan-command-brand no-drag" style={{ cursor: 'pointer' }} onClick={onBack}>
          <div className="titan-command-brand-icon">
            <ArrowLeft size={16} style={{ color: '#92d7bd' }} strokeWidth={2} />
          </div>
          <div className="titan-command-brand-text">
            <strong>Resolution Matrix</strong>
            <span>Ultra-HD Master pipeline</span>
          </div>
        </div>
        <div className="titan-header-decor" />
        <div className="titan-header-meta no-drag">
          <span className="titan-header-online">
            <span className="titan-live-dot" />
            {resolution ? selected : 'Loading…'}
          </span>
        </div>
      </header>

      <div className="titan-product-grid" style={{ overflowY: 'auto' }}>
        {/* Profile selector */}
        <div className="flex flex-wrap gap-2 mb-4">
          {PROFILES.map((name) => (
            <button
              key={name}
              onClick={() => setSelected(name)}
              className="px-3 py-1.5 rounded-lg text-[11px] font-medium transition-all"
              style={{
                color: selected === name ? '#eafff6' : 'var(--titan-text-dim)',
                background: selected === name ? 'rgba(31,138,109,0.25)' : 'rgba(26,36,42,0.5)',
                border: `1px solid ${selected === name ? 'rgba(31,138,109,0.5)' : 'var(--titan-border)'}`,
              }}
              type="button"
            >
              {name}
            </button>
          ))}
        </div>

        {error && (
          <p className="text-[12px] mb-3" style={{ color: '#e44f2f' }}>
            {error}
          </p>
        )}

        {/* Full matrix table */}
        <div className="rounded-xl overflow-hidden mb-5" style={{ border: '1px solid var(--titan-border)' }}>
          <div
            className="px-3 py-2 text-[10px] font-semibold uppercase tracking-widest flex items-center gap-2"
            style={{ background: 'rgba(255,255,255,0.02)', color: 'var(--titan-text-dim)' }}
          >
            <Droplets size={12} /> Standardized Titan Resolution Matrix
          </div>
          <table className="w-full text-[11px]">
            <thead>
              <tr style={{ color: 'var(--titan-text-dim)' }}>
                <th className="text-left px-3 py-2">Profile</th>
                <th className="text-left px-2 py-2">DPI</th>
                <th className="text-left px-2 py-2">Grid µm</th>
                <th className="text-left px-2 py-2">Drop pL</th>
                <th className="text-left px-2 py-2">VSDT</th>
                <th className="text-left px-2 py-2">Choke µm</th>
                <th className="text-left px-2 py-2">Passes</th>
              </tr>
            </thead>
            <tbody>
              {profiles.map((p) => (
                <tr
                  key={p.name}
                  onClick={() => setSelected(p.name)}
                  style={{
                    borderTop: '1px solid var(--titan-border)',
                    color: selected === p.name ? '#eafff6' : 'var(--titan-text)',
                    background: selected === p.name ? 'rgba(31,138,109,0.12)' : 'transparent',
                    cursor: 'pointer',
                  }}
                >
                  <td className="px-3 py-2 font-medium">{p.name}</td>
                  <td className="px-2 py-2">{p.dpi[0]}×{p.dpi[1]}</td>
                  <td className="px-2 py-2">{fp(p.gridStepUm[0])}×{fp(p.gridStepUm[1])}</td>
                  <td className="px-2 py-2">{p.dropVolumePL[0]}–{p.dropVolumePL[1]}</td>
                  <td className="px-2 py-2">{p.vsdtLadderPL.map((v) => v.toFixed(1)).join(', ')}</td>
                  <td className="px-2 py-2">{fp(p.chokeUm)}</td>
                  <td className="px-2 py-2">{p.passCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* RenderPlan metadata for the selected profile */}
        {resolution && (
          <div className="grid grid-cols-2 gap-4">
            <div
              className="rounded-xl p-4"
              style={{ border: '1px solid var(--titan-border)', background: 'rgba(255,255,255,0.02)' }}
            >
              <div
                className="text-[10px] font-semibold uppercase tracking-widest mb-3 flex items-center gap-2"
                style={{ color: 'var(--titan-text-dim)' }}
              >
                <Layers size={12} /> RenderPlan
              </div>
              <div className="flex flex-col gap-2 text-[11px]">
                <Field label="Screen" value={resolution.renderPlan.screenKind} />
                <Field label="Pass count" value={String(resolution.renderPlan.passCount)} />
                <Field label="UV cure delay" value={`${resolution.renderPlan.uvCureDelayMs} ms`} />
                <Field label="Clip mode" value={resolution.renderPlan.clipMode} />
                <Field label="Spot white" value={String(resolution.renderPlan.spotWhite)} />
                <Field label="Varnish" value={String(resolution.renderPlan.varnish)} />
                <Field label="Edge choke" value={`${resolution.renderPlan.edgeChokePx} px`} />
                <Field
                  label="Grid step"
                  value={`${fp(resolution.config.carriageGridStepUm)}×${fp(resolution.config.mediaGridStepUm)} µm`}
                />
                <Field label="Registration tol." value={`${resolution.config.registrationToleranceMm} mm`} />
              </div>
            </div>

            <div
              className="rounded-xl p-4"
              style={{ border: '1px solid var(--titan-border)', background: 'rgba(255,255,255,0.02)' }}
            >
              <div
                className="text-[10px] font-semibold uppercase tracking-widest mb-3 flex items-center gap-2"
                style={{ color: 'var(--titan-text-dim)' }}
              >
                <Droplets size={12} /> VSDT Density → Drop
              </div>

              <div className="px-1 py-2">
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={rho}
                  onChange={(e) => setRho(Number(e.target.value))}
                  className="w-full"
                />
              </div>

              {ladder && (
                <div className="flex items-end gap-1.5 mb-3 h-24">
                  {ladder.ladderPL.map((v, i) => (
                    <div
                      key={i}
                      className="flex-1 rounded-t flex items-end justify-center"
                      style={{
                        height: `${Math.round((v / Math.max(...ladder.ladderPL)) * 100)}%`,
                        background: i === ladder.levelIndex ? 'rgba(31,138,109,0.6)' : 'rgba(26,36,42,0.5)',
                        border: '1px solid var(--titan-border)',
                      }}
                    >
                      {i === ladder.levelIndex && (
                        <span className="text-[9px] pb-1" style={{ color: '#eafff6' }}>
                          {v.toFixed(1)}pL
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-col gap-2 text-[11px]">
                <Field label="Density ρ" value={rho.toFixed(2)} />
                <Field label="Selected level" value={ladder ? `${ladder.levelIndex} (${ladder.dropPL.toFixed(1)} pL)` : '—'} />
              </div>
            </div>
          </div>
        )}

        {/* Raw metadata JSON */}
        {resolution && (
          <pre
            className="mt-4 p-3 rounded-xl text-[10px] overflow-x-auto whitespace-pre-wrap"
            style={{ border: '1px solid var(--titan-border)', background: 'rgba(0,0,0,0.25)' }}
          >
            {JSON.stringify(resolution.metadataJson, null, 2)}
          </pre>
        )}
      </div>
    </motion.div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between">
      <span style={{ color: 'var(--titan-text-muted)' }}>{label}</span>
      <span className="font-medium" style={{ color: 'var(--titan-text)' }}>{value}</span>
    </div>
  );
}
