// ─────────────────────────────────────────────────────────────────────────────
// PlotSync — Cutter Control Panel
// Cutter configuration and execution panel backed by @titan/motion-hal
// driver profiles: capability-aware tooling, execution transforms and a live
// plotter-bed visualizer with pinch-roller placement.
// ─────────────────────────────────────────────────────────────────────────────

import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import {
  CUTTER_DRIVER_REGISTRY,
  getExtendedProfileByModel,
  type ExtendedCutterProfile,
  type CutterArmsConfig,
} from '@titan/motion-hal';
import {
  Cpu, RefreshCw, CheckCircle2, AlertCircle, X, ShieldCheck, Wifi, Usb, Radio,
  SlidersHorizontal, Scissors, Move3d, Ruler, Lock, Download, Printer, Plus, Minus, Maximize,
} from 'lucide-react';
import { CutterSettingsModal } from './CutterSettingsModal.js';
import { useCanvasStore } from '../store/canvas-store.js';
import { dispatchCutJob, readCutterDispatchSettings } from '../engine/cut-dispatch.js';
import type { CanvasShape } from '../engine/canvas-operations.js';
import { PlotterBedJobPreview, buildWorkspacePaths, boundsOfShapes } from './PlotterBedJobPreview.js';

interface HardwareConnectionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConnect: (config: HardwarePortConfig) => void;
}

export interface HardwareToolingConfig {
  bladeOffsetMm: number;
  overcutMm: number;
  multiCutPasses: number;
  mediaPreset: string;
  speedMms: number;
  pressureGrams: number;
  toolPosition: number;
}

export interface HardwareExecutionConfig {
  cutMode: 'wysiwyg' | 'origin';
  selectionOnly: boolean;
  mirrorHorizontal: boolean;
  mirrorVertical: boolean;
  endAction: 'rewind-origin' | 'advance-media' | 'none';
}

export interface HardwarePortConfig {
  brand: string;
  model: string;
  port: string;
  baudRate: number;
  protocol: string;
  flowControl: string;
  supportsOpticalEye: boolean;
  armsConfig?: CutterArmsConfig;
  tooling?: HardwareToolingConfig;
  execution?: HardwareExecutionConfig;
  mediaWidthMm?: number;
  mediaHeightMm?: number;
  pinchRollersMm?: number[];
}

interface AutoDetectedDevice {
  device_id: string;
  brand: string;
  model: string;
  port_address: string;
  connection_type: number;
  is_connected: boolean;
  is_listening: boolean;
  baud_rate: number;
  state: string;
  registration_defaults?: {
    mark_type: string;
    mark_size_mm: number;
    mark_thickness_mm: number;
    offset_around_design_mm: number;
    use_segment_marks: boolean;
    max_y_step_mm: number;
    min_marks_required: number;
    max_marks_allowed: number;
  };
  capabilities?: {
    protocols: string[];
    cut_modes: string[];
    supports_arms: boolean;
    supports_overcut: boolean;
    supports_weeding_lines: boolean;
    max_speed_mms: number;
    max_pressure_grams: number;
    max_tool_positions: number;
  };
}

type ConsoleTab = 'setup' | 'tooling' | 'execution' | 'preview';

const TABS: Array<{ id: ConsoleTab; label: string; icon: React.ReactNode }> = [
  { id: 'setup', label: 'Setup', icon: <Cpu className="w-3.5 h-3.5" /> },
  { id: 'tooling', label: 'Blade & Media', icon: <Scissors className="w-3.5 h-3.5" /> },
  { id: 'execution', label: 'Execution', icon: <Move3d className="w-3.5 h-3.5" /> },
  { id: 'preview', label: 'Bed Preview', icon: <Ruler className="w-3.5 h-3.5" /> },
];

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export const HardwareConnectionModal: React.FC<HardwareConnectionModalProps> = ({
  isOpen,
  onClose,
  onConnect,
}) => {
  if (!isOpen) return null;

  const brandNames = useMemo(() => Object.keys(CUTTER_DRIVER_REGISTRY), []);
  const [selectedBrand, setSelectedBrand] = useState<string>(brandNames[0] || 'AM.CO.ZA');

  const currentBaseProfile = useMemo(
    () => CUTTER_DRIVER_REGISTRY[selectedBrand] || CUTTER_DRIVER_REGISTRY['AM.CO.ZA']!,
    [selectedBrand],
  );

  const [selectedModel, setSelectedModel] = useState<string>(currentBaseProfile.models[0] ?? '');
  const [activeTab, setActiveTab] = useState<ConsoleTab>('setup');
  const [availablePorts, setAvailablePorts] = useState<string[]>([]);
  const [usbPrintPorts, setUsbPrintPorts] = useState<string[]>([]);
  const [usbRawPort, setUsbRawPort] = useState('');
  const [selectedPort, setSelectedPort] = useState<string>('');
  const [baudRate, setBaudRate] = useState<number>(currentBaseProfile.defaultBaudRate);
  const [flowControl, setFlowControl] = useState<string>(currentBaseProfile.flowControl);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<'success' | 'failed' | null>(null);
  const [detectedEntries, setDetectedEntries] = useState<Map<string, { device: AutoDetectedDevice; seenAt: number }>>(new Map());
  const [isAutoDetecting, setIsAutoDetecting] = useState(false);
  const [useAutoDetection, setUseAutoDetection] = useState(true);
  const [showSettings, setShowSettings] = useState(false);
  const [dispatchNotice, setDispatchNotice] = useState<string | null>(null);
  const dispatchSettings = readCutterDispatchSettings();

  // Tooling state — seeded from the model's real driver profile
  const [bladeOffsetMm, setBladeOffsetMm] = useState(0.25);
  const [overcutMm, setOvercutMm] = useState(1.0);
  const [multiCutPasses, setMultiCutPasses] = useState(1);
  const [mediaPreset, setMediaPreset] = useState('vinyl');
  const [speedMms, setSpeedMms] = useState(400);
  const [pressureGrams, setPressureGrams] = useState(300);
  const [toolPosition, setToolPosition] = useState(1);

  // Execution state
  const [cutMode, setCutMode] = useState<'wysiwyg' | 'origin'>('wysiwyg');
  const [selectionOnly, setSelectionOnly] = useState(false);
  const [mirrorH, setMirrorH] = useState(false);
  const [mirrorV, setMirrorV] = useState(false);
  const [endAction, setEndAction] = useState<'rewind-origin' | 'advance-media' | 'none'>('rewind-origin');

  // Media / preview state
  const [mediaWidthMm, setMediaWidthMm] = useState(610);
  const [mediaHeightMm, setMediaHeightMm] = useState(400);
  const [mediaOffsetMm, setMediaOffsetMm] = useState(0);
  const [rollerCount, setRollerCount] = useState(2);
  const [rollersMm, setRollersMm] = useState<number[]>([]);
  const [showRegMarks, setShowRegMarks] = useState(true);

  const extendedProfile: ExtendedCutterProfile | undefined = useMemo(
    () => getExtendedProfileByModel(selectedModel),
    [selectedModel],
  );
  const caps = extendedProfile?.capabilities;

  // Auto-update driver defaults whenever the brand changes
  useEffect(() => {
    if (currentBaseProfile.models.length > 0) {
      setSelectedModel(currentBaseProfile.models[0]!);
    }
    setBaudRate(currentBaseProfile.defaultBaudRate);
    setFlowControl(currentBaseProfile.flowControl);
    setTestResult(null);
  }, [selectedBrand, currentBaseProfile]);

  // Seed tooling + media geometry from the resolved driver profile
  useEffect(() => {
    if (!extendedProfile) return;
    setBladeOffsetMm(extendedProfile.defaultBladeOffsetMm);
    setOvercutMm(extendedProfile.capabilities.supportsOvercut ? extendedProfile.defaultOvercutMm : 0);
    setSpeedMms(Math.round(extendedProfile.capabilities.maxSpeedMms * 0.6));
    setPressureGrams(Math.round(extendedProfile.capabilities.maxPressureGrams * 0.5));
    setToolPosition(1);
    const bedW = extendedProfile.modelBedWidths?.[selectedModel] ?? extendedProfile.maxBedWidthMm;
    setMediaWidthMm((w) => clamp(w, 100, bedW));
    setRollersMm((prev) => {
      if (prev.length > 0) return prev;
      const margin = 40;
      const span = Math.max(bedW - margin * 2, 1);
      return Array.from({ length: rollerCount }, (_, i) =>
        Math.round(margin + (span * (rollerCount === 1 ? 0.5 : i)) / Math.max(rollerCount - 1, 1)),
      );
    });
  }, [extendedProfile, selectedModel, rollerCount]);

  // Enumerate real serial ports + usbprint RAW ports when the panel opens
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    const loadPorts = async () => {
      const api = window.titanPlotsync?.hardware;
      if (!api) return;
      const result = await api.listPorts();
      if (cancelled || !result.success || !result.ports) return;
      setAvailablePorts(result.ports.map((port) => port.path));
      setSelectedPort((current) => current || result.ports?.[0]?.path || '');
      // Cutters bound to the Windows usbprint class (V-Smart "TENETH Princess",
      // XILI/Vinyl4 V4 boards) expose USB00x RAW ports instead of COM ports.
      const raw = await api.listUsbPrintPorts?.();
      if (!cancelled && raw?.success && raw.ports) setUsbPrintPorts(raw.ports);
    };
    void loadPorts();
    return () => { cancelled = true; };
  }, [isOpen]);

  // Devices stop being advertised once they leave the bus — prune stale entries.
  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setInterval(() => {
      const cutoff = Date.now() - 6000;
      setDetectedEntries((prev) => {
        let changed = false;
        const next = new Map<string, { device: AutoDetectedDevice; seenAt: number }>();
        for (const [id, entry] of prev) {
          if (entry.seenAt > cutoff) next.set(id, entry);
          else changed = true;
        }
        return changed ? next : prev;
      });
    }, 2000);
    return () => window.clearInterval(timer);
  }, [isOpen]);

  const autoDetectedDevices = useMemo(
    () => Array.from(detectedEntries.values()).map((entry) => entry.device),
    [detectedEntries],
  );

  // Auto-detection via DeviceSync gRPC stream
  useEffect(() => {
    if (!isOpen || !useAutoDetection) return;

    const startStream = () => {
      setIsAutoDetecting(true);
      let cancelled = false;

      const unsubscribeUpdate = window.titanPlotsync?.devicesync?.onStreamUpdate
        ? window.titanPlotsync.devicesync.onStreamUpdate((device: unknown) => {
            const d = device as AutoDetectedDevice;
            if (cancelled) return;
            setIsAutoDetecting(false);
            setDetectedEntries((prev) => {
              const next = new Map(prev);
              next.set(d.device_id, { device: d, seenAt: Date.now() });
              return next;
            });
          })
        : null;

      const unsubscribeError = window.titanPlotsync?.devicesync?.onStreamError
        ? window.titanPlotsync.devicesync.onStreamError((err: { message: string; code?: number }) => {
            console.error('Device stream error:', err);
            if (!cancelled) setIsAutoDetecting(false);
          })
        : null;

      window.titanPlotsync?.devicesync?.startStream?.();

      return () => {
        cancelled = true;
        setIsAutoDetecting(false);
        setDetectedEntries(new Map());
        if (unsubscribeUpdate) unsubscribeUpdate();
        if (unsubscribeError) unsubscribeError();
        window.titanPlotsync?.devicesync?.stopStream?.();
      };
    };

    const cleanup = startStream();
    return () => cleanup?.();
  }, [isOpen, useAutoDetection]);

  // Close the panel with Escape
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const handleTestConnection = async () => {
    setIsTesting(true);
    setTestResult(null);

    try {
      if (window.titanPlotsync?.hardware && usbRawPort) {
        // usbprint RAW transport: open the device port and ping it.
        const connectResult = await window.titanPlotsync.hardware.connect({
          type: 'usb-print',
          port: usbRawPort,
          baudRate,
        });
        if (!connectResult.success) throw new Error(connectResult.error ?? 'connect failed');
        const res = await window.titanPlotsync.hardware.sendData(`${currentBaseProfile.protocol === 'HPGL' ? 'IN;' : '\x1b'}`);
        setTestResult(res ? 'success' : 'failed');
      } else if (window.titanPlotsync?.hardware && selectedPort) {
        const connectResult = await window.titanPlotsync.hardware.connect({
          type: 'serial',
          port: selectedPort,
          baudRate,
        });
        if (!connectResult.success) throw new Error(connectResult.error ?? 'connect failed');
        const res = await window.titanPlotsync.hardware.sendData(`${currentBaseProfile.protocol === 'HPGL' ? 'IN;' : '\x1b'}`);
        setTestResult(res ? 'success' : 'failed');
      } else {
        // No honest way to fake a handshake — report the real state.
        setTestResult('failed');
      }
    } catch {
      setTestResult('failed');
    } finally {
      setIsTesting(false);
    }
  };

  const handleSaveAndConnect = () => {
    const config: HardwarePortConfig = {
      brand: selectedBrand,
      model: selectedModel,
      port: usbRawPort || selectedPort,
      baudRate,
      protocol: currentBaseProfile.protocol,
      flowControl,
      supportsOpticalEye: currentBaseProfile.supportsOpticalEye,
      armsConfig: extendedProfile?.armsConfig,
      tooling: {
        bladeOffsetMm,
        overcutMm,
        multiCutPasses,
        mediaPreset,
        speedMms,
        pressureGrams,
        toolPosition,
      },
      execution: { cutMode, selectionOnly, mirrorHorizontal: mirrorH, mirrorVertical: mirrorV, endAction },
      mediaWidthMm,
      mediaHeightMm,
      pinchRollersMm: [...rollersMm],
    };
    onConnect(config);
  };

  // Persist the panel configuration, then run the REAL production cut
  // pipeline (weld → blade-offset compensation → compile → verify → paced
  // serial send) — identical to DesignStudio's Plot dispatch.
  const handleExecuteJob = async (mode: 'DIRECT_CUT' | 'PRINT_AND_CUT', dryRun = false) => {
    if (!currentBaseProfile.supportsOpticalEye && mode === 'PRINT_AND_CUT') {
      setDispatchNotice('This model has no optical sensor — Print+Cut requires ARMS.');
      return;
    }
    if (!dryRun) handleSaveAndConnect();
    setDispatchNotice(dryRun ? 'Building + verifying toolpath (no transmission)…' : 'Preparing verified toolpath…');
    const shapesForJob = selectionOnly && cutMode === 'wysiwyg'
      ? useCanvasStore.getState().shapes.filter((s) => useCanvasStore.getState().selectedIds.includes(s.id))
      : undefined;
    const result = await dispatchCutJob({
      shapes: shapesForJob,
      artboardWidthPx: useCanvasStore.getState().artboardW,
      artboardHeightPx: useCanvasStore.getState().artboardH,
      mode,
      dryRun,
      onProgress: (message) => setDispatchNotice(message),
    });
    const report = result.report;
    if (result.ok && report) {
      // Full bench telemetry for the operator.
      setDispatchNotice(
        `DRY RUN · ${report.weldedPathCount}/${report.pathCount} paths after weld · ${report.payloadBytes.toLocaleString()} bytes ` +
        `(${report.chunkCount} chunks) · cut ${report.cutLengthMm.toFixed(0)}mm + travel ${report.travelLengthMm.toFixed(0)}mm · ` +
        `est ${Math.floor(report.estimatedDurationSec / 60)}m ${Math.round(report.estimatedDurationSec % 60)}s @ ${dispatchSettings.speed ?? 450}mm/s · ` +
        `weld ${report.weldMs.toFixed(1)}ms / compile ${report.compileMs.toFixed(1)}ms / verify ${report.verifyMs.toFixed(1)}ms`,
      );
      window.console.info('[CutDispatch] HPGL preview (first 256 bytes):\n' + report.previewHeader);
    } else {
      setDispatchNotice(result.message);
    }
  };

  const handleSelectAutoDetectedDevice = useCallback((device: AutoDetectedDevice) => {
    if (CUTTER_DRIVER_REGISTRY[device.brand]) setSelectedBrand(device.brand);
    // Resolve the true model name: rebranded firmware (e.g. V-Smart boards
    // enumerating as "TENETH Princess" via VID_0483/PID_5448) maps back to the
    // profile's canonical model through its usbIds defaultModel entry.
    let resolved = device.model && getExtendedProfileByModel(device.model) ? device.model : '';
    if (!resolved) {
      for (const model of CUTTER_DRIVER_REGISTRY[device.brand]?.models ?? []) {
        const profile = getExtendedProfileByModel(model);
        if (profile?.usbIds?.some((id) => id.defaultModel)) { resolved = model; break; }
      }
    }
    const finalModel = resolved || device.model || CUTTER_DRIVER_REGISTRY[device.brand]?.models[0] || selectedModel;
    setSelectedModel(finalModel);
    setSelectedPort(device.port_address);
    setBaudRate(device.baud_rate || 9600);
    if (getExtendedProfileByModel(finalModel)) setFlowControl('hardware');
  }, [selectedModel]);

  const handleSaveSetupFile = () => {
    const payload = {
      generator: 'Titan PlotSync',
      device: { brand: selectedBrand, model: selectedModel, port: selectedPort, baudRate, flowControl, protocol: currentBaseProfile.protocol },
      tooling: { bladeOffsetMm, overcutMm, multiCutPasses, mediaPreset, speedMms, pressureGrams, toolPosition },
      execution: { cutMode, selectionOnly, mirrorH, mirrorV, endAction },
      media: { widthMm: mediaWidthMm, heightMm: mediaHeightMm, pinchRollersMm: rollersMm },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${selectedModel.replace(/[^\w.-]+/g, '_')}-titan-cut-setup.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const detectedCount = autoDetectedDevices.length;
  const bedW = extendedProfile?.modelBedWidths?.[selectedModel] ?? extendedProfile?.maxBedWidthMm ?? 1300;
  const bedHeight = extendedProfile?.maxBedLengthMm ?? 600;
  const mediaW = clamp(mediaWidthMm, 50, bedW);
  const mediaH = clamp(mediaHeightMm, 50, bedHeight);
  // Horizontal media placement: 0 = flush with origin, otherwise user offset.
  const mediaOffsetX = clamp(mediaOffsetMm, 0, Math.max(bedW - mediaW, 0));

  // ── Live workspace bridge: project the active design onto the loaded sheet ──
  const canvasShapes = useCanvasStore((s) => s.shapes);
  const workspacePaths = useMemo(() => buildWorkspacePaths(canvasShapes), [canvasShapes]);
  const artworkBoundsPx = useMemo(() => boundsOfShapes(canvasShapes), [canvasShapes]);

  const rollersSafe = rollersMm.length === rollerCount
    ? rollersMm
    : Array.from({ length: rollerCount }, (_, i) => Math.round(((bedW - 80) * (rollerCount === 1 ? 0.5 : i)) / Math.max(rollerCount - 1, 1) + 40));



  return (
    <div className="ps-cutter-dock-root" role="dialog" aria-label="Cutter control panel">
      <div className="ps-cutter-dock-scrim" />

      <section className="ps-cutter-dock ps-cutter-panel">
        {/* Header */}
        <header className="ps-cutter-panel-header">
          <div className="ps-cutter-panel-brand">
            <span className="ps-cutter-panel-badge"><Cpu className="w-4 h-4" /></span>
            <div className="ps-cutter-panel-title">
              <h2>Cutter Control Panel</h2>
              <span className="ps-cutter-panel-subtitle">{selectedBrand} · {selectedModel}</span>
            </div>
          </div>
          <nav className="ps-cutter-panel-tabs" aria-label="Panel sections">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`ps-cutter-panel-tab ${activeTab === tab.id ? 'active' : ''}`}
                aria-current={activeTab === tab.id}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            ))}
          </nav>
          <div className="ps-cutter-panel-actions">
            {isAutoDetecting ? (
              <span className="ps-cutter-dock-chip is-scanning"><RefreshCw className="w-3 h-3 animate-spin" />Scanning…</span>
            ) : detectedCount > 0 && useAutoDetection ? (
              <span className="ps-cutter-dock-chip is-found">{detectedCount} device{detectedCount === 1 ? '' : 's'}</span>
            ) : null}
            <button onClick={() => setShowSettings(true)} title="Cutter & ARMS registration settings" className="ps-cutter-panel-action-btn">
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Settings</span>
            </button>
            <button onClick={onClose} aria-label="Close cutter panel" className="ps-modal-close">
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        <CutterSettingsModal isOpen={showSettings} onClose={() => setShowSettings(false)} />

        {dispatchNotice && (
          <div className="ps-cutter-notice" role="status" style={{ margin: '10px 16px 0' }}>{dispatchNotice}</div>
        )}

        {/* Body */}
        <div className="ps-cutter-panel-body">

          {/* ── Left control column ── */}
          <div className="ps-cutter-panel-controls">

            {activeTab === 'setup' && (
              <>
                <div className="ps-cutter-panel-group">
                  <span className="ps-cutter-dock-label">Device</span>
                  <label className="block">
                    <span className="ps-cutter-panel-field-label">Brand</span>
                    <select value={selectedBrand} onChange={(e) => setSelectedBrand(e.target.value)}>
                      {brandNames.map((brand) => (<option key={brand} value={brand}>{brand}</option>))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="ps-cutter-panel-field-label">Model</span>
                    <select value={selectedModel} onChange={(e) => setSelectedModel(e.target.value)}>
                      {currentBaseProfile.models.map((model) => (<option key={model} value={model}>{model}</option>))}
                    </select>
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="ps-cutter-panel-fact"><span>Protocol</span><strong>{currentBaseProfile.protocol}</strong></div>
                    <div className="ps-cutter-panel-fact"><span>Motor Steps</span><strong>{Math.round(currentBaseProfile.nativeStepsPerInch / 25.4)} steps/mm · {currentBaseProfile.nativeStepsPerInch} steps/in</strong></div>
                    <div className="ps-cutter-panel-fact"><span>Cuttable width</span><strong>{bedW} mm</strong></div>
                    <div className="ps-cutter-panel-fact">
                      <span>Optical eye (ARMS)</span>
                      <strong className={currentBaseProfile.supportsOpticalEye ? 'text-emerald-300' : ''}>
                        {currentBaseProfile.supportsOpticalEye ? 'Supported' : 'Not equipped'}
                      </strong>
                    </div>
                  </div>
                </div>

                <div className="ps-cutter-panel-group">
                  <span className="ps-cutter-dock-label">Link</span>
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={useAutoDetection}
                      onChange={(e) => setUseAutoDetection(e.target.checked)}
                      className="w-3.5 h-3.5 rounded border-slate-600 bg-slate-800 accent-emerald-500"
                    />
                    <span className="text-[11px] text-slate-300 font-medium">Auto-detect connected devices</span>
                  </label>
                  <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                    {!useAutoDetection && (
                      <p className="text-[11px] text-slate-500 italic py-1 px-0.5">Auto-detection disabled — pick a port manually.</p>
                    )}
                    {useAutoDetection && detectedCount === 0 && !isAutoDetecting && (
                      <p className="text-[11px] text-slate-500 italic py-1 px-0.5">No devices reported yet — connect the cutter via USB.</p>
                    )}
                    {autoDetectedDevices.map((device) => {
                      const selected = selectedPort === device.port_address && selectedBrand === device.brand;
                      return (
                        <button
                          key={device.device_id}
                          onClick={() => handleSelectAutoDetectedDevice(device)}
                          className={`ps-cutter-dock-device ${selected ? 'selected' : ''}`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              {device.connection_type === 1 ? (
                                <Usb className="w-4 h-4 flex-shrink-0 text-slate-400" />
                              ) : device.connection_type === 2 ? (
                                <Wifi className="w-4 h-4 flex-shrink-0 text-slate-400" />
                              ) : (
                                <Radio className="w-4 h-4 flex-shrink-0 text-slate-400" />
                              )}
                              <div className="min-w-0">
                                <div className="text-[11px] font-medium truncate">{device.brand} {device.model}</div>
                                <div className="text-[10px] font-mono opacity-70 truncate">{device.port_address}</div>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 flex-shrink-0">
                              {device.is_connected && <span className="w-2 h-2 rounded-full bg-emerald-400" />}
                              <span className="text-[10px] opacity-70">{device.state}</span>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <label className="block col-span-1">
                      <span className="ps-cutter-panel-field-label">Baud</span>
                      <select value={baudRate} onChange={(e) => setBaudRate(Number(e.target.value))}>
                        {[9600, 19200, 38400, 57600, 115200].map((rate) => (<option key={rate} value={rate}>{rate}</option>))}
                      </select>
                    </label>
                    <label className="block col-span-2">
                      <span className="ps-cutter-panel-field-label">Flow Control</span>
                      <select value={flowControl} onChange={(e) => setFlowControl(e.target.value)}>
                        <option value="hardware">Hardware (RTS/CTS)</option>
                        <option value="software">Software (XON/XOFF)</option>
                        <option value="none">None</option>
                      </select>
                    </label>
                  </div>
                  <label className="block">
                    <span className="ps-cutter-panel-field-label">Serial Port</span>
                    <select value={selectedPort} onChange={(e) => setSelectedPort(e.target.value)}>
                      {availablePorts.length === 0 && <option value="">No ports detected</option>}
                      {availablePorts.map((port) => (<option key={port} value={port}>{port}</option>))}
                    </select>
                  </label>
                  {usbPrintPorts.length > 0 && (
                    <label className="block">
                      <span className="ps-cutter-panel-field-label">USB RAW Port (usbprint cutters — pick the unit's physical port)</span>
                      <select value={usbRawPort} onChange={(e) => setUsbRawPort(e.target.value)}>
                        <option value="">Not used</option>
                        {usbPrintPorts.map((port) => (<option key={port} value={port}>{port} (RAW spooler)</option>))}
                      </select>
                    </label>
                  )}
                  {testResult && (
                    <div className={`flex items-center gap-2 p-2 rounded border text-[11px] ${
                      testResult === 'success'
                        ? 'bg-emerald-950/30 border-emerald-500/40 text-emerald-300'
                        : 'bg-rose-950/30 border-rose-500/40 text-rose-300'
                    }`}>
                      {testResult === 'success' ? <CheckCircle2 className="w-4 h-4 flex-shrink-0" /> : <AlertCircle className="w-4 h-4 flex-shrink-0" />}
                      <span>{testResult === 'success' ? 'Handshake OK — cutter responded.' : 'Connection failed: no hardware stream available. Check USB cable & power.'}</span>
                    </div>
                  )}
                </div>
              </>
            )}

            {activeTab === 'tooling' && (
              <>
                <div className="ps-cutter-panel-group">
                  <span className="ps-cutter-dock-label">Blade Geometry</span>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="ps-cutter-panel-field-label">Blade Offset (drag compensation)</span>
                      <input
                        type="number"
                        min={0}
                        max={3}
                        step={0.025}
                        value={bladeOffsetMm}
                        onChange={(e) => setBladeOffsetMm(clamp(Number(e.target.value), 0, 3))}
                        className="ps-cutter-panel-num"
                      />
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={3}
                      step={0.025}
                      value={bladeOffsetMm}
                      onChange={(e) => setBladeOffsetMm(Number(e.target.value))}
                      className="ps-cutter-panel-range"
                    />
                    <div className="ps-cutter-panel-hint">Profile default {extendedProfile?.defaultBladeOffsetMm.toFixed(3) ?? '—'} mm</div>
                  </div>

                  <div className={!caps?.supportsOvercut ? 'opacity-45 pointer-events-none' : ''}>
                    <div className="flex items-center justify-between mb-1">
                      <span className="ps-cutter-panel-field-label inline-flex items-center gap-1.5">
                        Overcut (path closure)
                        {!caps?.supportsOvercut && <Lock className="w-3 h-3 text-slate-500" />}
                      </span>
                      <input
                        type="number"
                        min={0}
                        max={5}
                        step={0.1}
                        value={overcutMm}
                        onChange={(e) => setOvercutMm(clamp(Number(e.target.value), 0, 5))}
                        className="ps-cutter-panel-num"
                        disabled={!caps?.supportsOvercut}
                      />
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={5}
                      step={0.1}
                      value={overcutMm}
                      onChange={(e) => setOvercutMm(Number(e.target.value))}
                      className="ps-cutter-panel-range"
                      disabled={!caps?.supportsOvercut}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <span className="ps-cutter-panel-field-label">Multi-Cut Passes</span>
                    <div className="ps-cutter-panel-stepper">
                      <button onClick={() => setMultiCutPasses((p) => clamp(p - 1, 1, 10))} aria-label="Fewer passes"><Minus className="w-3 h-3" /></button>
                      <span className={`font-mono text-[11px] ${multiCutPasses > 1 ? 'text-emerald-300 font-bold' : ''}`}>
                        {multiCutPasses > 1 ? `×${multiCutPasses}` : 'Off'}
                      </span>
                      <button onClick={() => setMultiCutPasses((p) => clamp(p + 1, 1, 10))} aria-label="More passes"><Plus className="w-3 h-3" /></button>
                    </div>
                  </div>

                  {(caps?.maxToolPositions ?? 1) > 1 && (
                    <div className="flex items-center justify-between gap-3">
                      <span className="ps-cutter-panel-field-label">Tool Position</span>
                      <select
                        value={toolPosition}
                        onChange={(e) => setToolPosition(Number(e.target.value))}
                        className="!w-auto"
                      >
                        {Array.from({ length: caps!.maxToolPositions }, (_, i) => i + 1).map((pos) => (
                          <option key={pos} value={pos}>Holder {pos}</option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                <div className="ps-cutter-panel-group">
                  <span className="ps-cutter-dock-label">Force & Velocity</span>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="ps-cutter-panel-field-label">Speed</span>
                      <span className="font-mono text-[10.5px] text-emerald-300">{speedMms} <span className="text-slate-500">mm/s · max {caps?.maxSpeedMms ?? '—'}</span></span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={caps?.maxSpeedMms ?? 800}
                      step={10}
                      value={clamp(speedMms, 10, caps?.maxSpeedMms ?? 800)}
                      onChange={(e) => setSpeedMms(Number(e.target.value))}
                      className="ps-cutter-panel-range"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="ps-cutter-panel-field-label">Downforce</span>
                      <span className="font-mono text-[10.5px] text-emerald-300">{pressureGrams} <span className="text-slate-500">gf · max {caps?.maxPressureGrams ?? '—'}</span></span>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={caps?.maxPressureGrams ?? 600}
                      step={5}
                      value={clamp(pressureGrams, 5, caps?.maxPressureGrams ?? 600)}
                      onChange={(e) => setPressureGrams(Number(e.target.value))}
                      className="ps-cutter-panel-range"
                    />
                  </div>
                  <label className="block pt-1">
                    <span className="ps-cutter-panel-field-label">Media Preset</span>
                    <select value={mediaPreset} onChange={(e) => setMediaPreset(e.target.value)}>
                      {(extendedProfile?.supportedMedia ?? ['vinyl']).map((preset) => (
                        <option key={preset} value={preset}>{preset}</option>
                      ))}
                    </select>
                  </label>
                </div>
              </>
            )}

            {activeTab === 'execution' && (
              <>
                <div className="ps-cutter-panel-group">
                  <span className="ps-cutter-dock-label">Frame</span>
                  <div className="grid grid-cols-2 gap-2">
                    {(['wysiwyg', 'origin'] as const).map((mode) => (
                      <button
                        key={mode}
                        onClick={() => setCutMode(mode)}
                        className={`ps-cutter-panel-mode ${cutMode === mode ? 'active' : ''}`}
                      >
                        <span className="block text-[11px] font-bold uppercase tracking-wide">{mode === 'wysiwyg' ? 'WYSIWYG' : 'From Origin'}</span>
                        <span className="block text-[9.5px] opacity-70">{mode === 'wysiwyg' ? 'As seen on screen' : 'Relative to machine zero'}</span>
                      </button>
                    ))}
                  </div>
                  <div className="ps-cutter-panel-checks">
                    <label className="flex items-center gap-2 cursor-pointer select-none">
                      <input type="checkbox" checked={selectionOnly} onChange={(e) => setSelectionOnly(e.target.checked)} className="w-3.5 h-3.5 accent-emerald-500" />
                      <span className="text-[11px] text-slate-300">Cut selection only</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer select-none">
                      <input type="checkbox" checked={mirrorH} onChange={(e) => setMirrorH(e.target.checked)} className="w-3.5 h-3.5 accent-emerald-500" />
                      <span className="text-[11px] text-slate-300">Mirror horizontal (HTV)</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer select-none">
                      <input type="checkbox" checked={mirrorV} onChange={(e) => setMirrorV(e.target.checked)} className="w-3.5 h-3.5 accent-emerald-500" />
                      <span className="text-[11px] text-slate-300">Mirror vertical</span>
                    </label>
                  </div>
                </div>

                <div className="ps-cutter-panel-group">
                  <span className="ps-cutter-dock-label">After Cut</span>
                  <div className="grid grid-cols-3 gap-2">
                    {([
                      ['rewind-origin', 'Rewind to origin'],
                      ['advance-media', 'Advance media'],
                      ['none', 'Hold position'],
                    ] as const).map(([value, label]) => (
                      <button
                        key={value}
                        onClick={() => setEndAction(value)}
                        className={`ps-cutter-panel-mode !px-1 ${endAction === value ? 'active' : ''}`}
                      >
                        <span className="block text-[10px] font-semibold leading-tight">{label}</span>
                      </button>
                    ))}
                  </div>
                  <div className="ps-cutter-panel-hint">
                    {endAction === 'rewind-origin' && 'Media rewinds after the final pass — ready for next sheet.'}
                    {endAction === 'advance-media' && 'Media feeds forward past the cut zone for easy weeding.'}
                    {endAction === 'none' && 'Head parks where the job ends.'}
                  </div>
                </div>

                <div className="ps-cutter-panel-group">
                  <span className="ps-cutter-dock-label">Job Sequence</span>
                  <ol className="ps-cutter-panel-seq">
                    <li><span>1</span>Main cut pass{multiCutPasses > 1 ? ` ×${multiCutPasses}` : ''}</li>
                    {caps?.supportsOvercut && overcutMm > 0 && <li><span>+</span>Overcut extension {overcutMm.toFixed(1)} mm</li>}
                    <li><span>↺</span>{endAction === 'rewind-origin' ? 'Rewind' : endAction === 'advance-media' ? 'Advance' : 'Park'}</li>
                  </ol>
                </div>
              </>
            )}

            {activeTab === 'preview' && (
              <>
                <div className="ps-cutter-panel-group">
                  <span className="ps-cutter-dock-label">Media Alignment</span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => setMediaOffsetMm(Math.round(Math.max(bedW - mediaW, 0) / 2))}
                      className={`ps-cutter-panel-mode ${mediaOffsetX > 0 ? 'active' : ''}`}
                    >
                      <span className="block text-[11px] font-bold uppercase tracking-wide">Center on Bed</span>
                      <span className="block text-[9.5px] opacity-70">Horizontally centred</span>
                    </button>
                    <button
                      onClick={() => setMediaOffsetMm(0)}
                      className={`ps-cutter-panel-mode ${mediaOffsetX === 0 ? 'active' : ''}`}
                    >
                      <span className="block text-[11px] font-bold uppercase tracking-wide">Align Origin</span>
                      <span className="block text-[9.5px] opacity-70">Flush at (0, 0)</span>
                    </button>
                    <button
                      onClick={() => {
                        const w = mediaWidthMm;
                        setMediaWidthMm(mediaHeightMm > bedW ? w : mediaHeightMm);
                        setMediaHeightMm(w);
                      }}
                      className="ps-cutter-panel-mode col-span-2"
                    >
                      <span className="block text-[11px] font-bold uppercase tracking-wide">Rotate 90°</span>
                      <span className="block text-[9.5px] opacity-70">Swap sheet dimensions</span>
                    </button>
                  </div>
                  <label className="block">
                    <span className="ps-cutter-panel-field-label">Origin offset X (mm)</span>
                    <input
                      type="number"
                      min={0}
                      max={bedW - mediaW}
                      value={Math.round(mediaOffsetX)}
                      onChange={(e) => setMediaOffsetMm(clamp(Number(e.target.value), 0, Math.max(bedW - mediaW, 0)))}
                      className="ps-cutter-panel-num"
                    />
                  </label>
                  <div className="ps-cutter-panel-hint">
                    Sheet placed {Math.round(mediaOffsetX)} mm from origin · {mediaW} × {mediaH} mm on a {bedW} × {bedHeight} mm bed.
                  </div>
                </div>

                <div className="ps-cutter-panel-group">
                  <span className="ps-cutter-dock-label">ARMS Registration Margins</span>
                  <div className="ps-cutter-panel-fact"><span>Mark offset</span><strong>{extendedProfile?.armsConfig.offsetAroundDesignMm ?? 20} mm</strong></div>
                  <div className="ps-cutter-panel-fact"><span>Mark size</span><strong>{extendedProfile?.armsConfig.markSizeMm ?? 15} mm</strong></div>
                  <div className="ps-cutter-panel-fact"><span>Mark type</span><strong>{extendedProfile?.armsConfig.markType ?? 'cross'}</strong></div>
                  <div className="ps-cutter-panel-hint">Margins come from the driver profile — adjust globally under Settings → Registration Marks.</div>
                </div>

                <div className="ps-cutter-panel-group">
                  <span className="ps-cutter-dock-label">Pinch Rollers</span>
                  <div className="ps-cutter-panel-fact"><span>Clamps</span><strong>{rollerCount}</strong></div>
                  <button onClick={() => {
                    const margin = 40;
                    const span = Math.max(bedW - margin * 2, 1);
                    setRollersMm(Array.from({ length: rollerCount }, (_, i) => Math.round(margin + (span * (rollerCount === 1 ? 0.5 : i)) / Math.max(rollerCount - 1, 1))));
                  }} className="ps-cutter-btn" style={{ alignSelf: 'flex-start' }}>
                    Redistribute Evenly
                  </button>
                </div>
              </>
            )}
          </div>

          {/* ── Right viewport: plotter bed visualizer ── */}
          <div className="ps-cutter-panel-viewport">
            <div className="ps-cutter-panel-vp-toolbar">
              <span className="ps-cutter-dock-label">Bed {bedW} × {bedHeight} mm · Media {mediaW} × {mediaH} mm</span>
              <div className="ps-cutter-vp-tools">
                <label className="flex items-center gap-1">
                  <span className="text-[10px] text-slate-500">W</span>
                  <input type="number" min={50} max={bedW} value={mediaWidthMm}
                    onChange={(e) => setMediaWidthMm(clamp(Number(e.target.value), 50, bedW))}
                    className="ps-cutter-panel-num !w-16" />
                </label>
                <label className="flex items-center gap-1">
                  <span className="text-[10px] text-slate-500">H</span>
                  <input type="number" min={50} max={bedHeight} value={mediaHeightMm}
                    onChange={(e) => setMediaHeightMm(clamp(Number(e.target.value), 50, bedHeight))}
                    className="ps-cutter-panel-num !w-16" />
                </label>
                <label className="flex items-center gap-1">
                  <span className="text-[10px] text-slate-500">Rollers</span>
                  <select value={rollerCount} onChange={(e) => {
                    const n = Number(e.target.value);
                    setRollerCount(n);
                    const margin = 40;
                    const span = Math.max(bedW - margin * 2, 1);
                    setRollersMm(Array.from({ length: n }, (_, i) => Math.round(margin + (span * (n === 1 ? 0.5 : i)) / Math.max(n - 1, 1))));
                  }} className="!w-auto py-0.5">
                    {[1, 2, 3, 4, 5].map((n) => (<option key={n} value={n}>{n}</option>))}
                  </select>
                </label>
                {currentBaseProfile.supportsOpticalEye && (
                  <label className="flex items-center gap-1.5 cursor-pointer select-none">
                    <input type="checkbox" checked={showRegMarks} onChange={(e) => setShowRegMarks(e.target.checked)} className="w-3 h-3 accent-emerald-500" />
                    <span className="text-[10px] text-slate-400">ARMS marks</span>
                  </label>
                )}
              </div>
            </div>

            <div className="ps-cutter-panel-bed">
              <PlotterBedJobPreview
                bedWidthMm={bedW}
                bedLengthMm={bedHeight}
                mediaWidthMm={mediaW}
                mediaHeightMm={mediaH}
                mediaOffsetXmm={mediaOffsetX}
                pinchRollersX={rollersSafe}
                showArmsMarks={showRegMarks && currentBaseProfile.supportsOpticalEye}
                armsMarkSizeMm={extendedProfile?.armsConfig.markSizeMm ?? 15}
                armsMarkOffsetMm={extendedProfile?.armsConfig.offsetAroundDesignMm ?? 20}
                workspacePaths={workspacePaths}
                artworkBoundsPx={artworkBoundsPx}
              />
            </div>
          </div>
        </div>

        {/* Footer */}
        <footer className="ps-cutter-dock-footer">
          <div className="ps-cutter-footer-actions">
            <button
              onClick={handleTestConnection}
              disabled={isTesting}
              className="ps-cutter-btn"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isTesting ? 'animate-spin' : ''}`} />
              <span>{isTesting ? 'Testing connection…' : 'Test Connection'}</span>
            </button>
            <button onClick={handleSaveSetupFile} title="Export this setup as JSON" className="ps-cutter-btn">
              <Download className="w-3.5 h-3.5" />
              <span>Save Setup</span>
            </button>
            <button
              onClick={() => void handleExecuteJob('PRINT_AND_CUT')}
              disabled={!currentBaseProfile.supportsOpticalEye}
              title={currentBaseProfile.supportsOpticalEye ? 'ARMS optical registration workflow — dispatches the verified toolpath' : 'This model has no optical sensor'}
              className="ps-cutter-btn accent"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print+Cut</span>
            </button>
          </div>

          <ShieldCheck className="hidden sm:block w-4 h-4 text-slate-600" aria-hidden />

          <div className="ps-cutter-footer-actions">
            <button onClick={onClose} className="ps-cutter-btn quiet">
              Cancel
            </button>
            <button
              onClick={() => void handleExecuteJob('DIRECT_CUT', true)}
              title="Build + verify the full toolpath without touching the serial port"
              className="ps-cutter-btn"
            >
              <Ruler className="w-3.5 h-3.5" />
              <span>Simulate / Dry Run</span>
            </button>
            <button onClick={() => void handleExecuteJob('DIRECT_CUT')} className="ps-cutter-btn cut">
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>CUT</span>
            </button>
          </div>
        </footer>
      </section>
    </div>
  );
};