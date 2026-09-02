import { useCanvasStore } from '../../store/canvas-store.js';
import type { WorkspaceId } from '../../workspace-config.js';
import { COLOR_PROFILES, DEFAULT_COLOR_PROFILE, RESOLUTION_PRESETS, mmToPx } from '../../lib/color-profiles.js';

interface Props {
  onLaunchModule: (module: WorkspaceId) => void;
}

interface SheetPreset {
  label: string;
  widthMm: number;
  heightMm: number;
}

const SHEET_PRESETS: SheetPreset[] = [
  { label: 'UV Flatbed S', widthMm: 1000, heightMm: 1000 },
  { label: 'UV Flatbed M', widthMm: 1600, heightMm: 3000 },
  { label: 'UV Flatbed L', widthMm: 2500, heightMm: 1300 },
  { label: 'UV Flatbed XL', widthMm: 3200, heightMm: 2000 },
];

const WIDTH_MIN = 100;
const WIDTH_MAX = 5000;
const HEIGHT_MIN = 100;
const HEIGHT_MAX = 5000;

function clamp(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function CanvasSheetSetupPanel({ onLaunchModule }: Props) {
  const mediaW = useCanvasStore((s) => s.mediaW);
  const mediaH = useCanvasStore((s) => s.mediaH);
  const setMedia = useCanvasStore((s) => s.setMedia);
  const colorProfileId = useCanvasStore((s) => s.colorProfileId);
  const setColorProfile = useCanvasStore((s) => s.setColorProfile);
  const resolutionDpi = useCanvasStore((s) => s.resolutionDpi);
  const setResolutionDpi = useCanvasStore((s) => s.setResolutionDpi);

  const activeProfile = COLOR_PROFILES.find((p) => p.id === colorProfileId) ?? DEFAULT_COLOR_PROFILE;
  const outputPxW = mmToPx(mediaW, resolutionDpi);
  const outputPxH = mmToPx(mediaH, resolutionDpi);

  return (
    <div className="ps-hub-panel">
      <div className="ps-hub-panel-header">
        <h1 className="ps-hub-panel-title">Canvas Sheet Setup</h1>
        <p className="ps-hub-panel-subtitle">
          Configure sheet size, color profile, and output resolution before launching the Titan-RIP workspace.
        </p>
      </div>

      {/* Sheet size */}
      <div className="ps-hub-section">
        <div className="ps-hub-section-label">Sheet Size</div>
        <div className="ps-sheet-presets">
          {SHEET_PRESETS.map((preset) => {
            const active = mediaW === preset.widthMm && mediaH === preset.heightMm;
            return (
              <button
                key={preset.label}
                className={`ps-sheet-preset-card ${active ? 'active' : ''}`}
                onClick={() => setMedia(preset.widthMm, preset.heightMm)}
                type="button"
              >
                <span className="ps-sheet-preset-name">{preset.label}</span>
                <span className="ps-sheet-preset-dims">
                  {preset.widthMm / 1000} × {preset.heightMm / 1000} m
                </span>
              </button>
            );
          })}
        </div>

        <div className="ps-sheet-custom">
          <div className="ps-sheet-field">
            <label className="ps-sheet-field-label" htmlFor="sheet-width">Width (mm)</label>
            <input
              id="sheet-width"
              className="ps-sheet-input"
              type="number"
              min={WIDTH_MIN}
              max={WIDTH_MAX}
              step={10}
              value={mediaW}
              onChange={(e) => setMedia(clamp(parseFloat(e.target.value), WIDTH_MIN, WIDTH_MAX), mediaH)}
            />
          </div>
          <div className="ps-sheet-field">
            <label className="ps-sheet-field-label" htmlFor="sheet-height">Height (mm)</label>
            <input
              id="sheet-height"
              className="ps-sheet-input"
              type="number"
              min={HEIGHT_MIN}
              max={HEIGHT_MAX}
              step={10}
              value={mediaH}
              onChange={(e) => setMedia(mediaW, clamp(parseFloat(e.target.value), HEIGHT_MIN, HEIGHT_MAX))}
            />
          </div>
          <div className="ps-sheet-field-summary">
            <span>{mediaW.toLocaleString()} × {mediaH.toLocaleString()} mm</span>
            <span className="ps-sheet-field-unit">{(mediaW / 1000).toFixed(2)} × {(mediaH / 1000).toFixed(2)} m</span>
          </div>
        </div>
      </div>

      {/* Color profile */}
      <div className="ps-hub-section">
        <div className="ps-hub-section-label">Color Profile</div>
        <div className="ps-sheet-profiles">
          {COLOR_PROFILES.map((profile) => {
            const active = profile.id === colorProfileId;
            return (
              <button
                key={profile.id}
                className={`ps-sheet-profile-row ${active ? 'active' : ''}`}
                onClick={() => setColorProfile(profile.id)}
                type="button"
              >
                <span className="ps-sheet-profile-swatch" style={{ background: profile.swatch }} />
                <span className="ps-sheet-profile-info">
                  <span className="ps-sheet-profile-name">{profile.name}</span>
                  <span className="ps-sheet-profile-desc">{profile.description}</span>
                </span>
                <span className="ps-sheet-profile-meta">{profile.colorSpace} · {profile.renderingIntent}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Resolution */}
      <div className="ps-hub-section">
        <div className="ps-hub-section-label">Resolution</div>
        <div className="ps-sheet-dpi-row">
          {RESOLUTION_PRESETS.map((dpi) => (
            <button
              key={dpi}
              className={`ps-sheet-dpi-chip ${resolutionDpi === dpi ? 'active' : ''}`}
              onClick={() => setResolutionDpi(dpi)}
              type="button"
            >
              {dpi.toLocaleString()} dpi
            </button>
          ))}
        </div>
        <div className="ps-sheet-output">
          Raster output <strong>{outputPxW.toLocaleString()} × {outputPxH.toLocaleString()} px</strong>
          <span className="ps-sheet-output-profile">using {activeProfile.name}</span>
        </div>
      </div>

      {/* Launch CTA */}
      <div className="ps-sheet-cta-row">
        <button className="ps-sheet-cta" onClick={() => onLaunchModule('rip')} type="button">
          <span className="ps-sheet-cta-icon">
            <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M8 2v8M4 6l4 4 4-4" />
              <path d="M2 13h12" />
            </svg>
          </span>
          Launch Titan-RIP Workspace
        </button>
        <span className="ps-sheet-cta-hint">
          Opens the professional RIP workspace with the selected sheet, color, and resolution.
        </span>
      </div>
    </div>
  );
}