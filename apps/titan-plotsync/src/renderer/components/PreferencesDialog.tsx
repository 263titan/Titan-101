import React, { useEffect, useState } from 'react';
import './PreferencesDialog.css';
import { useCanvasStore } from '../store/canvas-store.js';

const STORAGE_KEY = 'titan-plotsync.preferences.v1';

interface Preferences {
  units: 'millimeters' | 'inches';
  confirmBeforeCut: boolean;
}

const DEFAULT_PREFERENCES: Preferences = {
  units: 'millimeters',
  confirmBeforeCut: true,
};

function loadPreferences(): Preferences {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved) return { ...DEFAULT_PREFERENCES, ...JSON.parse(saved) } as Preferences;
  } catch {
    // Preferences are non-critical; use safe defaults if storage is unavailable.
  }
  return DEFAULT_PREFERENCES;
}

export function PreferencesDialog({ visible, onClose, onOpenCutterSetup }: { visible: boolean; onClose: () => void; onOpenCutterSetup?: () => void }) {
  const [preferences, setPreferences] = useState<Preferences>(loadPreferences);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (!visible) setSavedNotice(false);
  }, [visible]);

  if (!visible) return null;

  const update = <K extends keyof Preferences>(key: K, value: Preferences[K]) => {
    setPreferences((current) => ({ ...current, [key]: value }));
    setSavedNotice(false);
  };

  const save = () => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
      useCanvasStore.getState().setDocumentUnit(preferences.units);
      setSavedNotice(true);
    } catch {
      setSavedNotice(false);
    }
  };

  return (
    <div className="ps-modal-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="ps-modal ps-preferences-modal" role="dialog" aria-modal="true" aria-labelledby="preferences-title">
        <div className="ps-modal-header">
          <div><strong id="preferences-title">PlotSync Preferences</strong><span>Workspace defaults and production safeguards</span></div>
          <button type="button" className="ps-modal-close" onClick={onClose} aria-label="Close preferences">×</button>
        </div>

        <div className="ps-preferences-body">
          <section className="ps-preferences-section">
            <div className="ps-preferences-section-title"><span>01</span> Workspace</div>
            <label className="ps-preferences-field"><span>Working units</span><select value={preferences.units} onChange={(event) => update('units', event.target.value as Preferences['units'])}><option value="millimeters">Millimeters</option><option value="inches">Inches</option></select></label>
          </section>

          <section className="ps-preferences-section">
            <div className="ps-preferences-section-title"><span>02</span> Production</div>
            <label className="ps-preferences-toggle"><input type="checkbox" checked={preferences.confirmBeforeCut} onChange={(event) => update('confirmBeforeCut', event.target.checked)} /><span /><div><strong>Confirm before dispatch</strong><small>Review the toolpath before sending a job to the cutter.</small></div></label>
          </section>

          <div className="ps-preferences-callout"><div><strong>Cutter profiles</strong><span>Connection, protocol, blade and registration settings live in Cutter Setup.</span></div>{onOpenCutterSetup && <button type="button" onClick={onOpenCutterSetup}>Open Cutter Setup</button>}</div>
        </div>

        <div className="ps-modal-footer">
          {savedNotice && <span className="ps-preferences-saved" role="status">Preferences saved</span>}
          <button type="button" className="ps-cutter-button ghost" onClick={onClose}>Cancel</button>
          <button type="button" className="ps-cutter-button primary" onClick={save}>Save Preferences</button>
        </div>
      </div>
    </div>
  );
}
