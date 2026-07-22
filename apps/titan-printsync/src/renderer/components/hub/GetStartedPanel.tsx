import { useHubStore } from '../../store/useHubStore.js';
import type { WorkspaceId } from '../../workspace-config.js';
import { WORKSPACES } from '../../workspace-config.js';

interface Props {
  onLaunchModule: (module: WorkspaceId) => void;
}

export function GetStartedPanel({ onLaunchModule }: Props) {
  const operatorName = useHubStore((s) => s.operatorName);

  const quickActions = [
    { label: 'Quick Ingest Artwork', module: 'uv-flatbed' as WorkspaceId, accent: '#00AD80' },
    { label: 'New DTF Gang Sheet', module: 'dtf' as WorkspaceId, accent: '#075E54' },
    { label: 'UV Flatbed Job', module: 'uv-flatbed' as WorkspaceId, accent: '#6C5CE7' },
  ];

  return (
    <div className="ps-hub-panel">
      <div className="ps-hub-panel-header">
        <h1 className="ps-hub-greeting">
          Welcome back, <span className="ps-hub-greeting-name">{operatorName}</span>
        </h1>
        <p className="ps-hub-greeting-sub">Pick up where you left off or start a new production run.</p>
      </div>

      {/* Quick action tiles */}
      <div className="ps-hub-section">
        <div className="ps-hub-section-label">Quick Actions</div>
        <div className="ps-hub-actions">
          {quickActions.map((a) => (
            <button
              key={a.module}
              className="ps-hub-action-card"
              style={{ '--action-accent': a.accent } as React.CSSProperties}
              onClick={() => onLaunchModule(a.module)}
              type="button"
            >
              <div className="ps-hub-action-label">{a.label}</div>
              <div className="ps-hub-action-arrow">→</div>
            </button>
          ))}
        </div>
      </div>

      {/* Recent jobs placeholder */}
      <div className="ps-hub-section">
        <div className="ps-hub-section-label">Recent Jobs</div>
        <div className="ps-hub-empty-state">
          <div className="ps-hub-empty-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" width="32" height="32">
              <rect x="3" y="3" width="18" height="18" rx="3" />
              <path d="M8 8h8M8 12h5M8 16h6" />
            </svg>
          </div>
          <div className="ps-hub-empty-text">No recent jobs. Ingest artwork to get started.</div>
        </div>
      </div>

      {/* Connected printers */}
      <div className="ps-hub-section">
        <div className="ps-hub-section-label">Connected Printers</div>
        <div className="ps-hub-empty-state">
          <div className="ps-hub-empty-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" width="32" height="32">
              <rect x="4" y="4" width="16" height="16" rx="2" />
              <path d="M4 9h16M8 9v11M16 9v11" />
            </svg>
          </div>
          <div className="ps-hub-empty-text">No printers detected. Configure your fleet in the workspace.</div>
        </div>
      </div>
    </div>
  );
}
