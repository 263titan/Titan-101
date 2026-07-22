import { useMemo } from 'react';
import { useWorkspaceStore } from '../state/useWorkspaceStore.js';

interface InkChannel {
  label: string;
  level: number;       // 0–100
  color: string;
  lowThreshold?: number;
}

const mockInk = (seed: number): InkChannel[] => [
  { label: 'C', level: 72 + (seed % 13), color: '#2b7bc9', lowThreshold: 20 },
  { label: 'M', level: 45 + (seed % 17), color: '#c92b7b', lowThreshold: 20 },
  { label: 'Y', level: 88 - (seed % 11), color: '#c9b92b', lowThreshold: 20 },
  { label: 'K', level: 34 + (seed % 9), color: '#2a2a2a', lowThreshold: 20 },
  { label: 'W', level: 95 - (seed % 7), color: '#cbd5e0', lowThreshold: 15 },
  { label: 'V', level: 60 + (seed % 19), color: '#a0aec0', lowThreshold: 15 },
  { label: 'P', level: 28 + (seed % 21), color: '#63b3ed', lowThreshold: 15 },
];

const mockMedia = (seed: number) => ({
  name: seed % 3 === 0 ? '3M IJ35C Vinyl Gloss White 54"' : seed % 3 === 1 ? 'HP Universal Adhesive Vinyl 54"' : 'Avery MPI 2631 Gloss 54"',
  remainingMeters: 18 + (seed % 14),
  maxMeters: 50,
  heaterPre: 38 + (seed % 5),
  heaterPlaten: 42 + (seed % 4),
  heaterAfter: 52 + (seed % 6),
});

const BAR_H = 64;
const BAR_W = 18;

export function PrinterFleetPanel() {
  const { devices } = useWorkspaceStore();
  const activeDevice = devices.length > 0 ? devices[0] : null;

  const seed = useMemo(() => (activeDevice ? activeDevice.id.charCodeAt(activeDevice.id.length - 1) ?? 5 : 5), [activeDevice]);
  const ink = useMemo(() => mockInk(seed), [seed]);
  const media = useMemo(() => mockMedia(seed), [seed]);

  if (devices.length === 0) {
    return (
      <div style={{ padding: 8, fontSize: 11, fontFamily: 'var(--ps-mono)', color: 'var(--ps-text-dim)', textAlign: 'center' }}>
        No printers detected
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Printer Selector */}
      <div style={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
        {devices.map((d) => (
          <button
            key={d.id}
            type="button"
            style={{
              flex: 1,
              minWidth: 0,
              padding: '5px 6px',
              background: d.id === activeDevice?.id ? 'rgba(0,173,128,0.12)' : 'rgba(16,24,28,0.4)',
              border: `1px solid ${d.id === activeDevice?.id ? 'rgba(0,173,128,0.3)' : 'var(--ps-border)'}`,
              borderRadius: 'var(--ps-radius-sm)',
              cursor: 'pointer',
              textAlign: 'left',
              fontFamily: 'var(--ps-mono)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginBottom: 2 }}>
              <span
                style={{
                  width: 6, height: 6, borderRadius: '50%', display: 'inline-block', flexShrink: 0,
                  background: d.status === 'printing' ? 'var(--ps-emerald)' : d.status === 'idle' ? '#4a5568' : '#e53e3e',
                  boxShadow: d.status === 'printing' ? '0 0 6px var(--ps-emerald-glow)' : 'none',
                }}
              />
              <span style={{ color: 'var(--ps-text)', fontSize: 10, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {d.name}
              </span>
            </div>
            <div style={{ color: 'var(--ps-text-dim)', fontSize: 9 }}>
              {d.ip ?? ''} · {d.queueDepth} queued
            </div>
          </button>
        ))}
      </div>

      {/* Ink Gauges */}
      <div style={{ display: 'flex', gap: 2, alignItems: 'flex-end', justifyContent: 'space-between', padding: '4px 2px' }}>
        {ink.map((ch) => {
          const low = ch.level <= (ch.lowThreshold ?? 20);
          const fillH = Math.max(0, (ch.level / 100) * BAR_H);

          return (
            <div key={ch.label} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, flex: 1 }}>
              {/* bar */}
              <div
                style={{
                  width: BAR_W, height: BAR_H,
                  background: 'rgba(15,23,30,0.6)',
                  border: `1px solid ${low ? 'rgba(239,68,68,0.5)' : 'var(--ps-border)'}`,
                  borderRadius: 'var(--ps-radius-sm)',
                  position: 'relative',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    position: 'absolute', bottom: 0, left: 0, right: 0,
                    height: fillH,
                    background: ch.color,
                    borderRadius: '0 0 2px 2px',
                    opacity: ch.label === 'W' ? 0.7 : 0.85,
                    transition: 'height 0.4s var(--ps-ease)',
                  }}
                />
                {low && (
                  <div
                    style={{
                      position: 'absolute', inset: 0,
                      background: 'repeating-linear-gradient(45deg, transparent, transparent 3px, rgba(239,68,68,0.2) 3px, rgba(239,68,68,0.2) 6px)',
                    }}
                  />
                )}
              </div>
              {/* pct */}
              <span
                style={{
                  fontSize: 9, fontFamily: 'var(--ps-mono)',
                  color: low ? '#fc8181' : 'var(--ps-text-dim)',
                  fontWeight: low ? 700 : 400,
                }}
              >
                {ch.level}%
              </span>
              {/* label */}
              <span style={{ fontSize: 9, fontFamily: 'var(--ps-mono)', color: 'var(--ps-text-label)', textTransform: 'uppercase' }}>
                {ch.label}
              </span>
            </div>
          );
        })}
      </div>

      {/* Low ink alert */}
      {ink.some((ch) => ch.level <= (ch.lowThreshold ?? 20)) && (
        <div
          style={{
            fontSize: 9, fontFamily: 'var(--ps-mono)', color: '#fc8181',
            background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)',
            borderRadius: 'var(--ps-radius-sm)', padding: '4px 6px',
            display: 'flex', alignItems: 'center', gap: 4,
          }}
        >
          <span style={{ fontWeight: 700 }}>⚠</span>
          <span>Low ink: {ink.filter((ch) => ch.level <= (ch.lowThreshold ?? 20)).map((ch) => ch.label).join(', ')}</span>
        </div>
      )}

      {/* Roll Media Status */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, background: 'rgba(16,24,28,0.3)', border: '1px solid var(--ps-border)', borderRadius: 'var(--ps-radius)', padding: '8px 10px' }}>
        <div style={{ fontSize: 10, fontFamily: 'var(--ps-mono)', color: 'var(--ps-text-label)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
          Media
        </div>
        <div style={{ fontSize: 11, fontFamily: 'var(--ps-mono)', color: 'var(--ps-text)' }}>
          {media.name}
        </div>

        {/* Roll length bar */}
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9, fontFamily: 'var(--ps-mono)', color: 'var(--ps-text-dim)', marginBottom: 2 }}>
            <span>{media.remainingMeters}m remaining</span>
            <span>{media.maxMeters}m</span>
          </div>
          <div style={{ height: 6, background: 'rgba(15,23,30,0.6)', borderRadius: 3, overflow: 'hidden' }}>
            <div
              style={{
                height: '100%', width: `${(media.remainingMeters / media.maxMeters) * 100}%`,
                background: 'var(--ps-emerald)',
                borderRadius: 3,
                transition: 'width 0.5s var(--ps-ease)',
              }}
            />
          </div>
        </div>

        {/* Heater Temps */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4, marginTop: 2 }}>
          <HeaterTemp label="Pre" value={media.heaterPre} />
          <HeaterTemp label="Platen" value={media.heaterPlaten} />
          <HeaterTemp label="After" value={media.heaterAfter} />
        </div>
      </div>
    </div>
  );
}

function HeaterTemp({ label, value }: { label: string; value: number }) {
  const barPct = Math.min(100, Math.max(0, ((value - 20) / 50) * 100));
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
      <span style={{ fontSize: 9, fontFamily: 'var(--ps-mono)', color: 'var(--ps-text-label)' }}>{label}</span>
      <div style={{ width: '100%', height: 24, background: 'rgba(15,23,30,0.6)', borderRadius: 'var(--ps-radius-sm)', position: 'relative', overflow: 'hidden' }}>
        <div
          style={{
            position: 'absolute', bottom: 0, left: 0, right: 0,
            height: `${barPct}%`,
            background: value > 55 ? 'rgba(239,68,68,0.5)' : value > 45 ? 'rgba(251,146,60,0.5)' : 'rgba(0,173,128,0.4)',
            borderRadius: '0 0 2px 2px',
            transition: 'height 0.5s var(--ps-ease)',
          }}
        />
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontFamily: 'var(--ps-mono)', color: 'var(--ps-text)' }}>
          {value}°C
        </div>
      </div>
    </div>
  );
}
