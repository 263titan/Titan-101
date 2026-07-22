import { useWorkspaceStore } from '../state/useWorkspaceStore.js';

export function WorkspaceStrip() {
  const { engineStatus } = useWorkspaceStore();

  return (
    <div className="ps-ws-strip">
      <div className="ps-ws-group">
        <span className="ps-ws-strip-label">Workspace</span>
        <span className="ps-ws-strip-name">RIP</span>
      </div>
      <div className="ps-ws-sep" />
      <div className="ps-ws-group">
        <span className="ps-ws-strip-label">Engine</span>
        <span className="ps-ws-strip-value" style={{ color: 'var(--ps-emerald-light)' }}>{engineStatus}</span>
      </div>
      <div className="ps-ws-spacer" />
      <button className="ps-ws-btn" type="button" title="Add workspace">
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
          <path d="M6 2v8M2 6h8" />
        </svg>
        <span>Add</span>
      </button>
      <button className="ps-ws-btn" type="button" title="Close workspace">
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
          <path d="M3 3l6 6M9 3l-6 6" />
        </svg>
        <span>Close</span>
      </button>
    </div>
  );
}
