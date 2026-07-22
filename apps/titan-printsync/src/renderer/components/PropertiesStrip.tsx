import { useWorkspaceStore } from '../state/useWorkspaceStore.js';
import type { IngestResult } from '../hooks/useArtworkIngest.js';

interface Props {
  artwork: IngestResult | null;
}

export function PropertiesStrip({ artwork }: Props) {
  const { activeJob, substrates, selectedSubstrateId, setSubstrate } = useWorkspaceStore();

  return (
    <div className="ps-props-strip">
      {!artwork ? (
        <>
          <div className="ps-props-group">
            <span className="ps-props-strip-label">Zoom</span>
            <span className="ps-props-strip-value">50%</span>
          </div>
          <div className="ps-props-sep" />
          <div className="ps-props-group">
            <span className="ps-props-strip-label">Grid</span>
            <span className="ps-props-strip-value">100mm</span>
          </div>
          <div className="ps-props-sep" />
          <div className="ps-props-group">
            <span className="ps-props-strip-label">Units</span>
            <span className="ps-props-strip-value">mm</span>
          </div>
          <div className="ps-props-sep" />
          <div className="ps-props-group">
            <span className="ps-props-strip-label">Snap</span>
            <span className="ps-props-strip-value">Off</span>
          </div>
          <div className="ps-props-sep" />
          <div className="ps-props-group">
            <span className="ps-props-strip-label">Substrate</span>
            <select
              value={selectedSubstrateId}
              onChange={(e) => setSubstrate(e.target.value)}
              className="ps-props-strip-select"
            >
              {substrates.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
        </>
      ) : (
        <>
          <div className="ps-props-group">
            <span className="ps-props-strip-label">Artwork</span>
            <span className="ps-props-strip-value" style={{ color: 'var(--ps-emerald-light)' }}>
              {activeJob?.filename ?? '—'}
            </span>
          </div>
          <div className="ps-props-sep" />
          <div className="ps-props-group">
            <span className="ps-props-strip-label">Size</span>
            <span className="ps-props-strip-value">{artwork.header.physicalWidthMm.toFixed(1)} × {artwork.header.physicalHeightMm.toFixed(1)} mm</span>
          </div>
          <div className="ps-props-sep" />
          <div className="ps-props-group">
            <span className="ps-props-strip-label">DPI</span>
            <span className="ps-props-strip-value">{artwork.header.dpi}</span>
          </div>
          <div className="ps-props-sep" />
          <div className="ps-props-group">
            <span className="ps-props-strip-label">Colors</span>
            <span className="ps-props-strip-value">{activeJob?.colorSpace ?? 'CMYK'}</span>
          </div>
          <div className="ps-props-sep" />
          <div className="ps-props-group">
            <span className="ps-props-strip-label">Substrate</span>
            <select
              value={selectedSubstrateId}
              onChange={(e) => setSubstrate(e.target.value)}
              className="ps-props-strip-select"
            >
              {substrates.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
        </>
      )}
    </div>
  );
}
