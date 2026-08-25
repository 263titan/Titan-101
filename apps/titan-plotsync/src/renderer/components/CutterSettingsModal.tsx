// ─────────────────────────────────────────────────────────────────────────────
// PlotSync — Cutter & ARMS Registration Settings Modal
// Low-level hardware step resolutions, serial parameters and optical
// registration mark geometry. Mirrors the CutterArmsHardwareConfig schema
// shared with @titan/motion-hal / DeviceSync.
// ─────────────────────────────────────────────────────────────────────────────

import React, { useEffect, useState } from 'react';
import { X, RotateCcw, Save } from 'lucide-react';
import './CutterSettingsModal.css';

export interface CutterArmsHardwareConfig {
  communication: {
    unit: 'mm' | 'inch';
    xResolution: number;
    yResolution: number;
    baudRate: 9600 | 19200 | 38400 | 57600 | 115200;
  };
  registrationMarks: {
    markType: '4_POINT' | '3_POINT_TL_TR_BR' | 'SEGMENTED';
    markSizeMm: number;
    markThicknessMm: number;
    offsetAroundDesignMm: number;
    useSegmentMarksY: boolean;
    maxYStepMm: number;
  };
  jogDistance: {
    normalStep: number;
    fastStep: number;
  };
}

const STORAGE_KEY = 'titan-plotsync.cutter-arms-hardware-config.v1';

export const DEFAULT_ARMS_HARDWARE_CONFIG: CutterArmsHardwareConfig = {
  communication: {
    unit: 'mm',
    xResolution: 25.4,
    yResolution: 25.4,
    baudRate: 38400,
  },
  registrationMarks: {
    markType: '3_POINT_TL_TR_BR',
    markSizeMm: 20.0,
    markThicknessMm: 1.0,
    offsetAroundDesignMm: 20.0,
    useSegmentMarksY: false,
    maxYStepMm: 500.0,
  },
  jogDistance: {
    normalStep: 0.049,
    fastStep: 0.295,
  },
};

function loadConfig(): CutterArmsHardwareConfig {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved) return { ...DEFAULT_ARMS_HARDWARE_CONFIG, ...JSON.parse(saved) };
  } catch {
    // Corrupt storage falls back to factory defaults.
  }
  return DEFAULT_ARMS_HARDWARE_CONFIG;
}

interface CutterSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave?: (config: CutterArmsHardwareConfig) => void;
}

const MARK_TYPE_LABELS: Record<CutterArmsHardwareConfig['registrationMarks']['markType'], string> = {
  '4_POINT': '4 (TL,TR,BL,BR)',
  '3_POINT_TL_TR_BR': '3 (TL,TR,BR)',
  SEGMENTED: 'Segmented',
};

export const CutterSettingsModal: React.FC<CutterSettingsModalProps> = ({ isOpen, onClose, onSave }) => {
  const [config, setConfig] = useState<CutterArmsHardwareConfig>(loadConfig);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setConfig(loadConfig());
    setSaved(false);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isUnit = config.communication.unit;
  const cmPerUnit = isUnit === 'mm' ? 0.1 : 2.54; // mark size shown in cm like SCAL

  const update = <S extends keyof CutterArmsHardwareConfig>(
    section: S,
    patch: Partial<CutterArmsHardwareConfig[S]>,
  ) => {
    setSaved(false);
    setConfig((current) => ({ ...current, [section]: { ...current[section], ...patch } }));
  };

  const handleSetDefaults = () => {
    setConfig(DEFAULT_ARMS_HARDWARE_CONFIG);
    setSaved(false);
  };

  const handleCancel = () => {
    setConfig(loadConfig());
    onClose();
  };

  const handleSave = () => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    } catch {
      // Storage unavailable — still hand config to parent.
    }
    onSave?.(config);
    setSaved(true);
    onClose();
  };

  return (
    <div className="ps-cs-root" role="dialog" aria-label="Cutter and ARMS registration settings">
      <div className="ps-cutter-dock-scrim" />
      <section className="ps-cs-panel">
        <header className="ps-cs-header">
          <div>
            <h2>Cutter &amp; ARMS Registration Settings</h2>
            <span>Hardware resolutions, serial link and optical mark geometry</span>
          </div>
          <button onClick={onClose} aria-label="Close settings" className="ps-modal-close">
            <X className="w-4 h-4" />
          </button>
        </header>

        <div className="ps-cs-body">
          {/* 1. Hardware & Serial Resolution */}
          <div className="ps-cs-group">
            <span className="ps-cutter-dock-label">Settings</span>
            <div className="ps-cs-grid">
              <label className="ps-cs-field">
                <span>Units</span>
                <select
                  value={isUnit}
                  onChange={(e) => update('communication', { unit: e.target.value as 'mm' | 'inch' })}
                >
                  <option value="mm">mm</option>
                  <option value="inch">inch</option>
                </select>
              </label>
              <label className="ps-cs-field">
                <span>X Resolution</span>
                <input
                  type="number"
                  min={1}
                  max={2540}
                  step={0.001}
                  value={config.communication.xResolution}
                  onChange={(e) => update('communication', { xResolution: Number(e.target.value) })}
                />
              </label>
              <label className="ps-cs-field">
                <span>Y Resolution</span>
                <input
                  type="number"
                  min={1}
                  max={2540}
                  step={0.001}
                  value={config.communication.yResolution}
                  onChange={(e) => update('communication', { yResolution: Number(e.target.value) })}
                />
              </label>
              <label className="ps-cs-field">
                <span>Baud</span>
                <select
                  value={config.communication.baudRate}
                  onChange={(e) =>
                    update('communication', { baudRate: Number(e.target.value) as CutterArmsHardwareConfig['communication']['baudRate'] })
                  }
                >
                  {[9600, 19200, 38400, 57600, 115200].map((rate) => (
                    <option key={rate} value={rate}>{rate}</option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          {/* 2. Optical Registration Marks */}
          <div className="ps-cs-group">
            <span className="ps-cutter-dock-label">Registration Marks</span>
            <div className="ps-cs-grid">
              <label className="ps-cs-field span-2">
                <span>Mark type</span>
                <select
                  value={config.registrationMarks.markType}
                  onChange={(e) =>
                    update('registrationMarks', {
                      markType: e.target.value as CutterArmsHardwareConfig['registrationMarks']['markType'],
                    })
                  }
                >
                  {(Object.keys(MARK_TYPE_LABELS) as Array<keyof typeof MARK_TYPE_LABELS>).map((type) => (
                    <option key={type} value={type}>{MARK_TYPE_LABELS[type]}</option>
                  ))}
                </select>
              </label>
              <label className="ps-cs-field">
                <span>Mark size (cm)</span>
                <input
                  type="number"
                  min={0.5}
                  max={10}
                  step={0.1}
                  value={(config.registrationMarks.markSizeMm / 10).toFixed(3)}
                  onChange={(e) => update('registrationMarks', { markSizeMm: Number(e.target.value) * 10 })}
                />
              </label>
              <label className="ps-cs-field">
                <span>Mark thickness ({isUnit})</span>
                <input
                  type="number"
                  min={0.1}
                  max={5}
                  step={0.05}
                  value={config.registrationMarks.markThicknessMm}
                  onChange={(e) => update('registrationMarks', { markThicknessMm: Number(e.target.value) })}
                />
              </label>
              <label className="ps-cs-field">
                <span>Mark offset around design (cm)</span>
                <input
                  type="number"
                  min={0}
                  max={20}
                  step={0.1}
                  value={(config.registrationMarks.offsetAroundDesignMm / 10).toFixed(3)}
                  onChange={(e) => update('registrationMarks', { offsetAroundDesignMm: Number(e.target.value) * 10 })}
                />
              </label>
              <div className="ps-cs-field span-2 ps-cs-check-row">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={config.registrationMarks.useSegmentMarksY}
                    onChange={(e) => update('registrationMarks', { useSegmentMarksY: e.target.checked })}
                    className="w-3.5 h-3.5 accent-emerald-500"
                  />
                  <span className="text-[11px] text-slate-300 font-medium">Use Segment Marks Y</span>
                </label>
              </div>
              <label className={`ps-cs-field ${config.registrationMarks.useSegmentMarksY ? '' : 'disabled'}`}>
                <span>Max Y Step (cm)</span>
                <input
                  type="number"
                  min={1}
                  max={1000}
                  step={1}
                  disabled={!config.registrationMarks.useSegmentMarksY}
                  value={(config.registrationMarks.maxYStepMm / 10).toFixed(3)}
                  onChange={(e) => update('registrationMarks', { maxYStepMm: Number(e.target.value) * 10 })}
                />
              </label>
            </div>
          </div>

          {/* 3. Manual Nudging */}
          <div className="ps-cs-group">
            <span className="ps-cutter-dock-label">Jog Distance</span>
            <div className="ps-cs-grid">
              <label className="ps-cs-field">
                <span>Normal</span>
                <input
                  type="number"
                  min={0.001}
                  max={5}
                  step={0.001}
                  value={config.jogDistance.normalStep}
                  onChange={(e) => update('jogDistance', { normalStep: Number(e.target.value) })}
                />
              </label>
              <label className="ps-cs-field">
                <span>Fast</span>
                <input
                  type="number"
                  min={0.001}
                  max={10}
                  step={0.001}
                  value={config.jogDistance.fastStep}
                  onChange={(e) => update('jogDistance', { fastStep: Number(e.target.value) })}
                />
              </label>
            </div>
          </div>

          <p className="ps-cs-note">
            Mark geometry preview: {MARK_TYPE_LABELS[config.registrationMarks.markType]} ·
            {' '}{(config.registrationMarks.markSizeMm / 10).toFixed(1)} cm corners ·
            {' '}{config.registrationMarks.offsetAroundDesignMm} mm margin{cmPerUnit ? '' : ''}
          </p>
        </div>

        <footer className="ps-cs-footer">
          <button onClick={handleSetDefaults} className="ps-cs-button ghost">
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Set Defaults</span>
          </button>
          <div className="flex gap-2 ml-auto">
            <button onClick={handleCancel} className="ps-cs-button ghost">Cancel</button>
            <button onClick={handleSave} className="ps-cs-button primary">
              <Save className="w-3.5 h-3.5" />
              <span>{saved ? 'Saved' : 'Save'}</span>
            </button>
          </div>
        </footer>
      </section>
    </div>
  );
};
