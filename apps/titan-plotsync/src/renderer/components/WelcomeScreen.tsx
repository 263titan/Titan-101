import React from 'react';

type Workspace = 'studio';

interface WelcomeScreenProps {
  onSelect: (w: Workspace) => void;
  version: string;
}

const WORKSPACES = [
  {
    id: 'studio' as const,
    name: 'Vector Design & Cut',
    desc: 'One workspace for vector design, import, plotting and contour cutting',
    color: '#1f8a6d',
    icon: (
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 17l4-1L16.5 6.5a1.41 1.41 0 00-2-2L5 14l-1 4z" />
        <path d="M12.5 6.5l2 2" />
      </svg>
    ),
  },
];

export function WelcomeScreen({ onSelect, version }: WelcomeScreenProps) {
  return (
    <div className="ps-welcome">
      <div className="ps-welcome-aurora" />
      <div className="ps-welcome-grid" />

      <div className="ps-welcome-content ps-animate-in">
        <div className="ps-welcome-eyebrow">Workspace</div>

        <h1 className="ps-welcome-title">
          <span>Plot</span>Sync
        </h1>

        <p className="ps-welcome-subtitle">Design, import, plot and contour cut in one workspace</p>

        <div className="ps-welcome-cards">
          {WORKSPACES.map((ws, _i) => (
            <button
              key={ws.id}
              className="ps-welcome-card"
              style={{ '--card-color': ws.color } as React.CSSProperties}
              onClick={() => onSelect(ws.id)}
              type="button"
            >
              <div className="ps-welcome-card-icon">{ws.icon}</div>
              <div className="ps-welcome-card-name">{ws.name}</div>
              <div className="ps-welcome-card-desc">{ws.desc}</div>
            </button>
          ))}
        </div>

        <div className="ps-welcome-version">PlotSync {version}</div>
      </div>
    </div>
  );
}
