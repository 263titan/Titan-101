import type { JSX } from 'react';
import { useState } from 'react';
import { useHubStore, type HubTab } from '../../store/useHubStore.js';
import type { Workspace } from '../../App.js';

interface Props {
  version: string;
  onLaunchWorkspace: (workspace: Workspace) => void;
}

const TABS: { id: HubTab; label: string; icon: JSX.Element }[] = [
  {
    id: 'get-started',
    label: 'Get Started',
    icon: (
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" width="18" height="18">
        <polygon points="6 4 16 10 6 16 6 4" />
      </svg>
    ),
  },
  {
    id: 'workspace',
    label: 'Studio',
    icon: (
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" width="18" height="18">
        <path d="M4 4h5v5H4zM11 4h5v5h-5zM4 11h5v5H4z" />
        <circle cx="13.5" cy="13.5" r="2.5" />
      </svg>
    ),
  },
];

export function HubDashboard({ version, onLaunchWorkspace }: Props) {
  const { activeTab, setActiveTab } = useHubStore();

  return (
    <div className="ps-hub">
      {/* Ambient aurora layer */}
      <div className="ps-hub-aurora" />
      {/* Subtle dot grid */}
      <div className="ps-hub-dotgrid" />

      {/* Left sidebar */}
      <div className="ps-hub-sidebar">
        {/* Logo */}
        <div className="ps-hub-brand">
          <div className="ps-hub-brand-ring">
            <svg viewBox="0 0 32 32" fill="none" width="22" height="22">
              <path d="M6 26L16 6l10 20" stroke="#1f8a6d" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M9 20h14" stroke="#1f8a6d" strokeWidth="2" strokeLinecap="round" />
              <circle cx="22" cy="11" r="3" stroke="#92d7bd" strokeWidth="1.5" />
            </svg>
          </div>
          <div className="ps-hub-brand-text">
            <span className="ps-hub-brand-name">PlotSync</span>
            <span className="ps-hub-brand-sub">Vector Studio</span>
          </div>
        </div>

        {/* Nav */}
        <nav className="ps-hub-sidenav">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              className={`ps-hub-sidenav-btn ${activeTab === tab.id ? 'active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
              type="button"
            >
              <span className="ps-hub-sidenav-icon">{tab.icon}</span>
              <span className="ps-hub-sidenav-label">{tab.label}</span>
            </button>
          ))}
        </nav>

        {/* Footer */}
        <div className="ps-hub-sidebar-footer">
          <div className="ps-hub-sidebar-version">{version}</div>
          <div className="ps-hub-sidebar-phase">Vector Design · Plot · Contour Cut</div>
        </div>
      </div>

      {/* Main viewport */}
      <div className="ps-hub-viewport">
        {activeTab === 'get-started' && <GetStartedPanel onLaunchWorkspace={onLaunchWorkspace} />}
        {activeTab === 'workspace' && <WorkspacePanel onLaunchWorkspace={onLaunchWorkspace} />}
      </div>
    </div>
  );
}

/* ── Get Started Panel ──────────────────────────────────────────────────────── */

interface GetStartedProps {
  onLaunchWorkspace: (workspace: Workspace) => void;
}

const QUICK_ACTIONS = [
  {
    id: 'studio' as Workspace,
    label: 'Open Vector Design & Cut Studio',
    desc: 'Draw, import, contour-cut and plot from one shared canvas',
    accent: '#1f8a6d',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" width="22" height="22">
        <path d="M12 5v14M5 12h14" />
      </svg>
    ),
  },
];

const FEATURES = [
  { label: 'Vector drawing & path editing', icon: '✦' },
  { label: 'SVG, DXF, EPS, PDF import', icon: '✦' },
  { label: 'Contour cutline generation', icon: '✦' },
  { label: 'True-shape nesting optimizer', icon: '✦' },
  { label: '4-point optical registration marks', icon: '✦' },
  { label: 'HPGL / G-Code plot dispatch', icon: '✦' },
  { label: 'Vinyl weeding line auto-generator', icon: '✦' },
  { label: 'Layer-based cut / print separation', icon: '✦' },
];

function GetStartedPanel({ onLaunchWorkspace }: GetStartedProps) {
  const operatorName = useHubStore((s) => s.operatorName);

  return (
    <div className="ps-hub-getstarted">
      {/* Hero section */}
      <div className="ps-hub-hero">
        <div className="ps-hub-hero-ring">
          <svg viewBox="0 0 64 64" fill="none" width="36" height="36">
            <path d="M12 52L32 12l20 40" stroke="#1f8a6d" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M18 40h28" stroke="#1f8a6d" strokeWidth="3" strokeLinecap="round" />
            <circle cx="44" cy="22" r="6" stroke="#92d7bd" strokeWidth="2" />
          </svg>
        </div>
        <div className="ps-hub-hero-text">
          <h1 className="ps-hub-hero-title">
            Welcome back, <span className="ps-hub-hero-name">{operatorName}</span>
          </h1>
          <p className="ps-hub-hero-sub">
            Professional vector design, plot & contour cutting studio
          </p>
        </div>
      </div>

      {/* Status bar */}
      <div className="ps-hub-status-bar">
        <div className="ps-hub-status-item">
          <span className="ps-hub-status-dot" />
          <span>Engine Active</span>
        </div>
        <div className="ps-hub-status-divider" />
        <div className="ps-hub-status-item">titangeometry v3.1</div>
        <div className="ps-hub-status-divider" />
        <div className="ps-hub-status-item">nest-engine v2.4</div>
        <div className="ps-hub-status-divider" />
        <div className="ps-hub-status-item">plotvision-engine v1.8</div>
      </div>

      {/* Quick actions */}
      <div className="ps-hub-section">
        <div className="ps-hub-section-title">Quick Start</div>
        <div className="ps-hub-quick-actions">
          {QUICK_ACTIONS.map((a) => (
            <button
              key={a.id}
              className="ps-hub-quick-card"
              style={{ '--qa-accent': a.accent } as React.CSSProperties}
              onClick={() => onLaunchWorkspace(a.id)}
              type="button"
            >
              <div className="ps-hub-quick-icon">{a.icon}</div>
              <div className="ps-hub-quick-body">
                <div className="ps-hub-quick-label">{a.label}</div>
                <div className="ps-hub-quick-desc">{a.desc}</div>
              </div>
              <svg className="ps-hub-quick-arrow" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" width="14" height="14">
                <path d="M3 8h10M9 4l4 4-4 4" />
              </svg>
            </button>
          ))}
        </div>
      </div>

      {/* Features grid */}
      <div className="ps-hub-section">
        <div className="ps-hub-section-title">Studio Capabilities</div>
        <ul className="ps-hub-feature-grid">
          {FEATURES.map((f) => (
            <li key={f.label} className="ps-hub-feature-item">
              <span className="ps-hub-feature-dot">{f.icon}</span>
              {f.label}
            </li>
          ))}
        </ul>
      </div>

      {/* Connected devices */}
      <div className="ps-hub-section">
        <div className="ps-hub-section-title">Connected Plotters & Cutters</div>
        <div className="ps-hub-device-empty">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2" width="28" height="28" style={{ opacity: 0.35 }}>
            <rect x="4" y="4" width="16" height="16" rx="2" />
            <path d="M4 9h16M8 9v11M16 9v11" />
          </svg>
          <span>No devices detected — connect a vinyl cutter or plotter via USB/LAN</span>
        </div>
      </div>
    </div>
  );
}

/* ── Workspace Panel ────────────────────────────────────────────────────────── */

interface WorkspaceProps {
  onLaunchWorkspace: (workspace: Workspace) => void;
}

const STUDIO_MODES = [
  {
    id: 'studio' as Workspace,
    name: 'Vector Design & Cut Studio',
    desc: 'One canvas for vector design, importing artwork, contour cutting and plot dispatch',
    color: '#1f8a6d',
    badge: 'Recommended',
    icon: (
      <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" width="28" height="28">
        <path d="M8 24L16 8l8 16" />
        <path d="M10 20h12" />
        <circle cx="22" cy="12" r="4" />
      </svg>
    ),
  },
];

function WorkspacePanel({ onLaunchWorkspace }: WorkspaceProps) {
  return (
    <div className="ps-hub-getstarted">
      <div className="ps-hub-section" style={{ paddingTop: 0 }}>
        <h1 className="ps-hub-panel-title">Vector Design & Cut</h1>
        <p className="ps-hub-panel-subtitle">One continuous workflow from imported artwork to contour cutting and plot dispatch.</p>
      </div>

      <div className="ps-hub-mode-grid">
        {STUDIO_MODES.map((mode) => (
          <button
            key={mode.id}
            className="ps-hub-mode-card"
            style={{ '--mode-color': mode.color } as React.CSSProperties}
            onClick={() => onLaunchWorkspace(mode.id)}
            type="button"
          >
            {mode.badge && (
              <div className="ps-hub-mode-badge">{mode.badge}</div>
            )}
            <div className="ps-hub-mode-icon">{mode.icon}</div>
            <div className="ps-hub-mode-name">{mode.name}</div>
            <div className="ps-hub-mode-desc">{mode.desc}</div>
            <div className="ps-hub-mode-enter">Enter Studio →</div>
          </button>
        ))}
      </div>
    </div>
  );
}
