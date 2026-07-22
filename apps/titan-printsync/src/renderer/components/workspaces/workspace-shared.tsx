import { useWorkspaceStore } from '../../state/useWorkspaceStore.js';

export function PlusIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M6 2v8M2 6h8" />
    </svg>
  );
}

export function BackIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 3L5 7l4 4" />
    </svg>
  );
}

export function StatusBarContent({ workspace, engineStatus, activeJob }: { workspace: string; engineStatus: string; activeJob: unknown }) {
  return (
    <>
      <div className="ps-statusbar-group">
        <span className="ps-statusbar-dot" />
        <span style={{ color: 'var(--ps-emerald-light)', fontWeight: 700 }}>{engineStatus}</span>
      </div>
      <div className="ps-statusbar-sep" />
      <div className="ps-statusbar-group">{workspace.toUpperCase()} workspace</div>
      <div className="ps-statusbar-sep" />
      <div className="ps-statusbar-group" style={{ flex: 1 }}>
        {activeJob ? `Active: ${(activeJob as { filename: string }).filename}` : 'No active job'}
      </div>
    </>
  );
}

export function WorkpieceProperties() {
  const { activeJob, selectedSubstrateId, substrates, setSubstrate, togglePanel } = useWorkspaceStore();
  const panel = useWorkspaceStore((s) => s.panels.find((p) => p.id === 'properties-manager'));

  if (!panel?.isVisible) return null;

  return (
    <>
      <div className="ps-docker-section">
        <div className="ps-docker-header" onClick={() => togglePanel('properties-manager')}>Properties</div>
        <div className="ps-docker-body">
          <div className="ps-props-section">
            <div className="ps-props-title">Substrate</div>
            <select value={selectedSubstrateId} onChange={(e) => setSubstrate(e.target.value)} className="ps-props-select">
              {substrates.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
          {activeJob ? (
            <div className="ps-props-section">
              <div className="ps-props-title">Active Job</div>
              <div className="ps-props-row">
                <span className="ps-props-label">File</span>
                <span className="ps-props-value">{activeJob.filename}</span>
              </div>
              <div className="ps-props-row">
                <span className="ps-props-label">Size</span>
                <span className="ps-props-value">{activeJob.dimensions.widthMm} x {activeJob.dimensions.heightMm} mm</span>
              </div>
              <div className="ps-props-row">
                <span className="ps-props-label">Colors</span>
                <span className="ps-props-value" style={{ color: 'var(--ps-emerald-light)' }}>{activeJob.colorSpace}</span>
              </div>
            </div>
          ) : (
            <div className="ps-props-info">No active job selected</div>
          )}
          <div className="ps-props-section">
            <div className="ps-props-title">Engine</div>
            <div className="ps-props-row">
              <span className="ps-props-label">Status</span>
              <span className="ps-props-value" style={{ color: 'var(--ps-emerald-light)' }}>Ready</span>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
