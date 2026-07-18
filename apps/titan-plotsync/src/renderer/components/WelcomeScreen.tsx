import React from 'react';

type Workspace = 'cut' | 'engrave' | 'design';

interface WelcomeScreenProps {
  onSelect: (w: Workspace) => void;
  version: string;
}

const WORKSPACES = [
  {
    id: 'design' as const,
    name: 'Design',
    desc: 'Vector art, layout & illustration studio',
    color: '#1f8a6d',
    icon: (
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 17l4-1L16.5 6.5a1.41 1.41 0 00-2-2L5 14l-1 4z" />
        <path d="M12.5 6.5l2 2" />
      </svg>
    ),
  },
  {
    id: 'cut' as const,
    name: 'Cut',
    desc: 'Contour cutting paths & vinyl production',
    color: '#b94c5f',
    icon: (
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="7" cy="7" r="3" />
        <path d="M3 17L17 3" />
        <path d="M13 3l1.5 1.5" />
      </svg>
    ),
  },
  {
    id: 'engrave' as const,
    name: 'Engrave',
    desc: 'Laser & rotary engraving paths',
    color: '#d1892b',
    icon: (
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M10 2v4M10 14v4M2 10h4M14 10h4" />
        <circle cx="10" cy="10" r="3" />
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

        <p className="ps-welcome-subtitle">Choose a workspace to begin</p>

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
