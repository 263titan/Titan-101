import type { CanvasOverlay } from '../../lib/module-config.js';

interface Props {
  overlays: CanvasOverlay[];
  activeIndex?: number;
  onSelect?: (index: number) => void;
  artworkWidthPx?: number;
  artworkHeightPx?: number;
}

export function CanvasOverlayRenderer({ overlays, activeIndex = 0, onSelect, artworkWidthPx: _artworkWidthPx = 0, artworkHeightPx: _artworkHeightPx = 0 }: Props) {
  const overlay = overlays[activeIndex] ?? overlays[0];
  if (!overlay) return null;

  const mmToDisplay = (mm: number) => Math.min(mm / 10, 400);

  return (
    <div className="ps-canvas-overlay-container">
      {/* Media boundary */}
      <div
        className="ps-canvas-overlay-boundary"
        style={{
          width: mmToDisplay(overlay.widthMm),
          height: overlay.heightMm > 0 ? mmToDisplay(overlay.heightMm) : mmToDisplay(overlay.widthMm * 0.3),
          borderColor: overlay.color,
        }}
      >
        {/* Origin corner marker */}
        <div className="ps-canvas-overlay-origin" style={{ borderColor: overlay.color }} />

        {/* Roll feed indicator (infinite height) */}
        {overlay.type === 'roll' && (
          <div className="ps-canvas-overlay-roll-arrow" style={{ color: overlay.color }}>
            <svg viewBox="0 0 12 24" width="12" height="24">
              <path d="M6 0v20M2 16l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" />
            </svg>
            <span>Feed</span>
          </div>
        )}

        {/* Bed corner pins */}
        {overlay.type === 'bed' && (
          <>
            <div className="ps-canvas-overlay-pin" style={{ top: -4, left: -4, borderColor: overlay.color }} />
            <div className="ps-canvas-overlay-pin" style={{ top: -4, right: -4, borderColor: overlay.color }} />
            <div className="ps-canvas-overlay-pin" style={{ bottom: -4, left: -4, borderColor: overlay.color }} />
            <div className="ps-canvas-overlay-pin" style={{ bottom: -4, right: -4, borderColor: overlay.color }} />
          </>
        )}

        {/* Platen outline */}
        {overlay.type === 'platen' && (
          <div className="ps-canvas-overlay-platen-garment" style={{ borderColor: overlay.color + '40' }} />
        )}

        {/* Dimension labels */}
        <div className="ps-canvas-overlay-label-x" style={{ color: overlay.color }}>
          {overlay.widthMm >= 1000 ? `${(overlay.widthMm / 1000).toFixed(1)}m` : `${overlay.widthMm}mm`}
        </div>
        {overlay.heightMm > 0 && (
          <div className="ps-canvas-overlay-label-y" style={{ color: overlay.color }}>
            {overlay.heightMm >= 1000 ? `${(overlay.heightMm / 1000).toFixed(1)}m` : `${overlay.heightMm}mm`}
          </div>
        )}
      </div>

      {/* Overlay selector pills */}
      {overlays.length > 1 && (
        <div className="ps-canvas-overlay-selector">
          {overlays.map((o, i) => (
            <button
              key={o.label}
              className={`ps-canvas-overlay-pill ${i === activeIndex ? 'active' : ''}`}
              style={{ '--pill-color': o.color } as React.CSSProperties}
              onClick={() => onSelect?.(i)}
              type="button"
            >
              {o.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
