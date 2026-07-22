import type { WorkspaceId } from '../../workspace-config.js';
import { WORKSPACES } from '../../workspace-config.js';

interface Props {
  onLaunchModule: (module: WorkspaceId) => void;
}

export function WorkspacePanel({ onLaunchModule }: Props) {
  return (
    <div className="ps-hub-panel">
      <div className="ps-hub-panel-header">
        <h1 className="ps-hub-panel-title">Workspace</h1>
        <p className="ps-hub-panel-subtitle">Select a print technology module to launch.</p>
      </div>

      <div className="ps-hub-module-grid">
        {WORKSPACES.map((ws) => (
          <button
            key={ws.id}
            className="ps-hub-module-card"
            style={{ '--module-color': ws.color } as React.CSSProperties}
            onClick={() => onLaunchModule(ws.id)}
            type="button"
          >
            <div className="ps-hub-module-icon">{ws.icon}</div>
            <div className="ps-hub-module-name">{ws.name}</div>
            <div className="ps-hub-module-desc">{ws.desc}</div>
          </button>
        ))}
      </div>
    </div>
  );
}
