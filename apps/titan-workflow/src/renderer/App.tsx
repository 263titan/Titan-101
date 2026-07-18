import React, { useEffect, useState } from 'react';

const ACCENT = '#1f8a6d';
const FEATURES = [
  'Production dashboard',
  'Job lifecycle management',
  'Automated routing & queuing',
  'Device fleet monitoring',
  'SLA tracking & alerts',
  'Cost analytics & reporting',
  'Inventory management',
  'Team collaboration tools',
];

declare global {
  interface Window {
    titanWorkflow: {
      app: {
        getVersion(): Promise<{ version: string; name: string }>;
        getPlatform(): Promise<string>;
        getAuthToken(): Promise<{ token: string | null; devMode: boolean }>;
      };
      service: {
        checkHealth(name: string): Promise<{ healthy: boolean; port?: number; error?: string }>;
      };
    };
  }
}

export function App() {
  const [version, setVersion] = useState('v0.1.0');
  const [devMode, setDevMode] = useState(false);
  const [serviceStatus, setServiceStatus] = useState<'checking' | 'connected' | 'disconnected'>('checking');

  useEffect(() => {
    window.titanWorkflow?.app.getVersion().then((v) => setVersion(`v${v.version}`));
    window.titanWorkflow?.app.getAuthToken().then((a) => setDevMode(a.devMode));
    window.titanWorkflow?.service.checkHealth('devicesync').then((h) => {
      setServiceStatus(h.healthy ? 'connected' : 'disconnected');
    }).catch(() => setServiceStatus('disconnected'));
  }, []);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh' }}>
      {/* Drag bar */}
      <div style={{ height: 32, WebkitAppRegion: 'drag' } as React.CSSProperties} />

      {/* Aurora background */}
      <div style={{
        position: 'fixed', inset: 0, zIndex: 0, pointerEvents: 'none',
        background: `radial-gradient(ellipse 800px 600px at 20% 20%, ${ACCENT}15 0%, transparent 70%),
                     radial-gradient(ellipse 600px 400px at 80% 80%, ${ACCENT}10 0%, transparent 70%)`,
      }} />

      {/* Grid */}
      <div style={{
        position: 'fixed', inset: 0, zIndex: 0, pointerEvents: 'none',
        backgroundImage: `linear-gradient(${ACCENT}08 1px, transparent 1px), linear-gradient(90deg, ${ACCENT}08 1px, transparent 1px)`,
        backgroundSize: '40px 40px',
      }} />

      {/* Content */}
      <div style={{
        position: 'relative', zIndex: 1, flex: 1,
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        padding: 40,
      }}>
        <div style={{
          width: 100, height: 100, borderRadius: 24,
          background: `linear-gradient(135deg, ${ACCENT}20, ${ACCENT}08)`,
          border: `1px solid ${ACCENT}40`,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 48, marginBottom: 24,
          boxShadow: `0 0 40px ${ACCENT}15`,
        }}>⚙️</div>

        <h1 style={{
          fontSize: 28, fontWeight: 700,
          background: `linear-gradient(135deg, #e0e6e8, ${ACCENT})`,
          WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent',
          marginBottom: 8,
        }}>Titan Workflow</h1>

        <p style={{ fontSize: 14, color: '#8b9da5', marginBottom: 32 }}>
          Job management, automation & production intelligence
        </p>

        <div style={{
          display: 'flex', gap: 24, alignItems: 'center',
          padding: '12px 24px', borderRadius: 12,
          background: '#0d1518', border: '1px solid #1a262b',
          marginBottom: 32,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#8b9da5' }}>
            <span style={{
              width: 6, height: 6, borderRadius: '50%',
              background: serviceStatus === 'connected' ? '#22c55e' : serviceStatus === 'checking' ? '#f59e0b' : '#ef4444',
            }} />
            {serviceStatus === 'connected' ? 'Daemon Connected' : serviceStatus === 'checking' ? 'Connecting...' : 'Daemon Offline'}
          </div>
          <div style={{ fontSize: 12, color: '#8b9da5' }}>Phase 9</div>
          <div style={{ fontSize: 12, color: '#8b9da5' }}>{version}</div>
          {devMode && <div style={{ fontSize: 10, color: '#f59e0b', padding: '2px 8px', background: '#f59e0b15', borderRadius: 4 }}>DEV</div>}
        </div>

        <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '10px 32px', maxWidth: 560 }}>
          {FEATURES.map((f) => (
            <li key={f} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#8b9da5' }}>
              <span style={{ width: 5, height: 5, borderRadius: '50%', background: ACCENT, flexShrink: 0 }} />
              {f}
            </li>
          ))}
        </ul>

        <div style={{
          marginTop: 32, padding: '6px 16px', borderRadius: 20, fontSize: 11,
          background: `${ACCENT}12`, border: `1px solid ${ACCENT}30`,
          color: ACCENT, letterSpacing: 0.5,
        }}>Titan Workflow {version}</div>
      </div>
    </div>
  );
}
