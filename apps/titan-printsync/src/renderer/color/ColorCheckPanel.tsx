// ─────────────────────────────────────────────────────────────────────────────
// ColorCheck Panel — Live spectrophotometer measurement within PrintSync UI.
// Supports X-Rite i1Pro 3 / eXact 2 hardware with M0/M1/M2 modes.
// Auto-falls back to VirtualSpectro™ AI when no hardware is detected.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { ColorCalibrationStatus } from './ColorCalibrationStatus';

interface DeviceInfo {
  id: string;
  name: string;
  model: string;
  serialNumber: string;
  firmware: string;
  connected: boolean;
}

interface MeasurementResult {
  patchIndex: number;
  mode: string;
  lab: { l: number; a: number; b: number };
  deltaE?: number;
  passed?: boolean;
  timestamp: number;
}

interface DeltaEResult {
  average: number;
  max: number;
  passed: boolean;
  patchResults: Array<{ patch: number; deltaE: number; passed: boolean }>;
}

interface SessionInfo {
  sessionId: string;
  substrate: string;
  inkSet: string;
  measurementMode: string;
  patchCount: number;
  measuredCount: number;
  status: string;
}

interface CalibrationResult {
  channel: string;
  lut: number[];
  quality: string;
  maxError: number;
  averageError: number;
}

type ViewMode = 'scan' | 'session' | 'results' | 'verify';

const MODE_LABELS: Record<string, string> = {
  M0: 'M0 Standard',
  M1: 'M1 D50',
  M2: 'M2 UV-Cut',
};

const SUBSTRATES = [
  'Matte Vinyl',
  'Glossy Photo Paper',
  'Semi-Gloss',
  'Canvas',
  'Textile',
  'Backlit Film',
  'Bond Paper',
  'Synthetic',
];

const INK_SETS = [
  'CMYK',
  'CMYK + White',
  'CMYK + Varnish',
  'CMYK + White + Varnish',
  'CMYK + Primer',
];

export const ColorCheckPanel: React.FC = () => {
  const [view, setView] = useState<ViewMode>('scan');
  const [devices, setDevices] = useState<DeviceInfo[]>([]);
  const [selectedDevice, setSelectedDevice] = useState<string>('');
  const [measurementMode, setMeasurementMode] = useState<'M0' | 'M1' | 'M2'>('M1');
  const [isScanning, setIsScanning] = useState(false);
  const [measurements, setMeasurements] = useState<MeasurementResult[]>([]);
  const [deltaE, setDeltaE] = useState<DeltaEResult | null>(null);
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [substrate, setSubstrate] = useState(SUBSTRATES[0]!);
  const [inkSet, setInkSet] = useState(INK_SETS[0]!);
  const [luts, setLuts] = useState<CalibrationResult[]>([]);
  const [quickCheckTarget, setQuickCheckTarget] = useState('');
  const [quickCheckResult, setQuickCheckResult] = useState<DeltaEResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const scanTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const api = (window as { titanPrintsync?: {
    spectro?: {
      detectDevices: () => Promise<{ devices: DeviceInfo[] }>;
      startSession: (config: { deviceId: string; substrate: string; inkSet: string; measurementMode: string }) => Promise<{ session: SessionInfo }>;
      measurePatch: () => Promise<{ measurement: MeasurementResult | null; progress: number }>;
      quickCheck: (targets: Array<{ l: number; a: number; b: number }>, mode: string) => Promise<{ measurements: MeasurementResult[]; deltaE: DeltaEResult }>;
      getActiveSession: () => Promise<{ session: SessionInfo | null }>;
      getIT8Target: () => Promise<{ patches: Array<{ index: number; label: string; expectedLab: { l: number; a: number; b: number }; channel: string }> }>;
      generateLut: (channel: string, measurements: number[]) => Promise<{ lut: CalibrationResult }>;
    };
  }}).titanPrintsync;

  // ── Device Detection ──────────────────────────────────────────────────

  const detectDevices = useCallback(async () => {
    try {
      const result = await api?.spectro?.detectDevices();
      if (result?.devices) {
        setDevices(result.devices);
        if (result.devices.length > 0 && !selectedDevice) {
          setSelectedDevice(result.devices[0]!.id);
        }
      }
    } catch (err) {
      setError((err as Error).message);
    }
  }, [api, selectedDevice]);

  useEffect(() => {
    detectDevices();
    const interval = setInterval(detectDevices, 5000);
    return () => clearInterval(interval);
  }, [detectDevices]);

  // ── Quick Check (Live Verification) ───────────────────────────────────

  const runQuickCheck = useCallback(async () => {
    setIsScanning(true);
    setError(null);
    try {
      // Standard IT8 gray balance patches for quick verification
      const targets = [
        { l: 95.0, a: -0.5, b: 1.0 },  // Paper white
        { l: 80.0, a: 0.0, b: 0.0 },   // 25% gray
        { l: 58.0, a: 0.0, b: 0.0 },   // 50% gray
        { l: 35.0, a: 0.0, b: 0.0 },   // 75% gray
        { l: 17.0, a: 0.0, b: 0.0 },   // 100% black
      ];
      const result = await api?.spectro?.quickCheck(targets, measurementMode);
      if (result) {
        setQuickCheckResult(result.deltaE);
        setMeasurements(result.measurements);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setIsScanning(false);
    }
  }, [api, measurementMode]);

  // ── Full Calibration Session ───────────────────────────────────────────

  const startSession = useCallback(async () => {
    if (!selectedDevice) { setError('No device selected'); return; }
    setIsScanning(true);
    setError(null);
    try {
      const result = await api?.spectro?.startSession({
        deviceId: selectedDevice,
        substrate,
        inkSet,
        measurementMode,
      });
      if (result?.session) {
        setSession(result.session);
        setMeasurements([]);
        setDeltaE(null);
        setLuts([]);
        setView('session');

        // Auto-measure all patches
        const patchCount = result.session.patchCount;
        for (let i = 0; i < patchCount; i++) {
          const patchResult = await api?.spectro?.measurePatch();
          if (patchResult?.measurement) {
            setMeasurements((prev) => [...prev, patchResult.measurement!]);
          }
        }
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setIsScanning(false);
    }
  }, [api, selectedDevice, substrate, inkSet, measurementMode]);

  // ── LUT Generation ────────────────────────────────────────────────────

  const generateChannelLut = useCallback(async (channel: string) => {
    try {
      // Build measurement data for this channel
      const channelMeasurements = measurements
        .filter((m) => {
          // Map measurement index to channel
          const channels = ['c', 'm', 'y', 'k'];
          const patchesPerChannel = 11;
          const chIdx = Math.floor(m.patchIndex / patchesPerChannel);
          return channels[chIdx] === channel;
        })
        .flatMap((m) => [m.lab.l / 100.0, m.lab.a / 100.0]); // Simplified

      if (channelMeasurements.length < 4) return;

      const result = await api?.spectro?.generateLut(channel, channelMeasurements);
      if (result?.lut) {
        setLuts((prev) => [...prev.filter((l) => l.channel !== channel), result.lut]);
      }
    } catch (err) {
      setError((err as Error).message);
    }
  }, [api, measurements]);

  // ── Cleanup ───────────────────────────────────────────────────────────

  useEffect(() => {
    return () => {
      if (scanTimerRef.current) clearTimeout(scanTimerRef.current);
    };
  }, []);

  // ── Render ─────────────────────────────────────────────────────────────

  return (
    <div className="flex flex-col h-full bg-[#0a0b12] text-slate-200 font-sans">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800/60">
        <div className="flex items-center gap-3">
          <div className="w-2 h-2 rounded-full bg-cyan-500 animate-pulse" />
          <div>
            <h2 className="text-sm font-bold text-slate-200 tracking-wide">ColorVision Spectrophotometric Engine</h2>
            <p className="text-[10px] font-mono text-slate-500 mt-0.5">
              Hardware: {devices.length > 0 ? devices[0]?.name : 'No Device Detected'}
              {' · '}Mode: {MODE_LABELS[measurementMode]}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className={`px-2 py-0.5 rounded text-[10px] font-mono border ${
            devices.length > 0
              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
              : 'bg-cyan-500/10 text-cyan-400 border-cyan-500/20'
          }`}>
            {devices.length > 0 ? 'USB_READY' : 'VIRTUAL_SPECTRO'}
          </span>
        </div>
      </div>

      {/* Calibration Driver Status */}
      <div className="px-4 py-3 border-b border-slate-800/40">
        <ColorCalibrationStatus />
      </div>

      {/* View Tabs */}
      <div className="flex border-b border-slate-800/40">
        {(['scan', 'session', 'results', 'verify'] as ViewMode[]).map((v) => (
          <button
            key={v}
            onClick={() => setView(v)}
            className={`px-4 py-2 text-xs font-semibold uppercase tracking-wider transition-colors ${
              view === v
                ? 'text-cyan-400 border-b-2 border-cyan-400'
                : 'text-slate-500 hover:text-slate-300'
            }`}
          >
            {v === 'scan' ? 'Quick Scan' : v === 'session' ? 'Calibration' : v === 'results' ? 'Results' : 'Verify'}
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {error && (
          <div className="p-3 bg-rose-950/30 border border-rose-900/30 rounded-lg text-xs text-rose-400 font-mono">
            {error}
          </div>
        )}

        {/* ── Quick Scan View ── */}
        {view === 'scan' && (
          <div className="space-y-4">
            {/* Device Selection */}
            <div className="p-4 bg-slate-900/50 border border-slate-800/50 rounded-xl">
              <label className="text-[10px] font-mono text-slate-500 uppercase tracking-widest">Device</label>
              <select
                value={selectedDevice}
                onChange={(e) => setSelectedDevice(e.target.value)}
                className="mt-1 w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 font-mono focus:outline-none focus:border-cyan-500"
              >
                {devices.length === 0 && <option value="">No device detected</option>}
                {devices.map((d) => (
                  <option key={d.id} value={d.id}>{d.name} ({d.serialNumber})</option>
                ))}
              </select>
            </div>

            {/* Measurement Mode */}
            <div className="p-4 bg-slate-900/50 border border-slate-800/50 rounded-xl">
              <label className="text-[10px] font-mono text-slate-500 uppercase tracking-widest">Measurement Mode</label>
              <div className="flex gap-2 mt-2">
                {(['M0', 'M1', 'M2'] as const).map((mode) => (
                  <button
                    key={mode}
                    onClick={() => setMeasurementMode(mode)}
                    className={`flex-1 py-2 rounded-lg text-xs font-mono transition-all ${
                      measurementMode === mode
                        ? 'bg-cyan-600/20 border border-cyan-500/40 text-cyan-300'
                        : 'bg-slate-950 border border-slate-800 text-slate-500 hover:border-slate-700'
                    }`}
                  >
                    <div className="font-bold">{mode}</div>
                    <div className="text-[9px] opacity-60 mt-0.5">
                      {mode === 'M0' ? 'Standard' : mode === 'M1' ? 'D50 + UV' : 'UV-Cut'}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Quick Check Button */}
            <button
              onClick={runQuickCheck}
              disabled={isScanning}
              className="w-full py-3 bg-gradient-to-r from-cyan-600 to-blue-600 text-xs font-bold rounded-xl shadow-lg hover:from-cyan-500 hover:to-blue-500 active:scale-[0.98] transition-all disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {isScanning ? (
                <span className="flex items-center justify-center gap-2">
                  <span className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  Streaming Spectral Data...
                </span>
              ) : (
                'Scan Calibration Strip (5 Patches)'
              )}
            </button>

            {/* Quick Check Results */}
            {quickCheckResult && (
              <div className={`p-4 rounded-xl border ${
                quickCheckResult.passed
                  ? 'bg-emerald-950/20 border-emerald-900/30'
                  : 'bg-rose-950/20 border-rose-900/30'
              }`}>
                <div className="flex items-center justify-between mb-3">
                  <span className={`text-xs font-bold ${quickCheckResult.passed ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {quickCheckResult.passed ? 'G7 / ISO PASS' : 'MEASUREMENT FAIL'}
                  </span>
                  <span className="text-[10px] font-mono text-slate-500">
                    Avg ΔE: {quickCheckResult.average} · Max ΔE: {quickCheckResult.max}
                  </span>
                </div>

                {/* Per-Patch Visualization */}
                <div className="space-y-1.5">
                  {measurements.slice(0, 5).map((m, i) => {
                    const target = [
                      { l: 95.0, a: -0.5, b: 1.0 },
                      { l: 80.0, a: 0.0, b: 0.0 },
                      { l: 58.0, a: 0.0, b: 0.0 },
                      { l: 35.0, a: 0.0, b: 0.0 },
                      { l: 17.0, a: 0.0, b: 0.0 },
                    ][i];
                    if (!target) return null;
                    const dL = m.lab.l - target.l;
                    const dA = m.lab.a - target.a;
                    const dB = m.lab.b - target.b;
                    const de = Math.sqrt(dL * dL + dA * dA + dB * dB);
                    const passed = de <= 2.0;

                    return (
                      <div key={i} className="flex items-center gap-3 text-[10px] font-mono">
                        <span className="w-16 text-slate-500">
                          {i === 0 ? 'Paper' : `${i * 25}% Gray`}
                        </span>
                        <div className="flex-1 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${passed ? 'bg-emerald-500' : 'bg-rose-500'}`}
                            style={{ width: `${Math.min(100, de * 20)}%` }}
                          />
                        </div>
                        <span className={`w-16 text-right ${passed ? 'text-emerald-400' : 'text-rose-400'}`}>
                          ΔE {de.toFixed(2)}
                        </span>
                        <span className="w-4 text-center">{passed ? '✓' : '✗'}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── Full Calibration Session ── */}
        {view === 'session' && (
          <div className="space-y-4">
            {!session ? (
              <>
                <div className="p-4 bg-slate-900/50 border border-slate-800/50 rounded-xl space-y-3">
                  <label className="text-[10px] font-mono text-slate-500 uppercase tracking-widest">Substrate</label>
                  <select
                    value={substrate}
                    onChange={(e) => setSubstrate(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 font-mono focus:outline-none focus:border-cyan-500"
                  >
                    {SUBSTRATES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>

                  <label className="text-[10px] font-mono text-slate-500 uppercase tracking-widest">Ink Set</label>
                  <select
                    value={inkSet}
                    onChange={(e) => setInkSet(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 font-mono focus:outline-none focus:border-cyan-500"
                  >
                    {INK_SETS.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>

                <button
                  onClick={startSession}
                  disabled={!selectedDevice || isScanning}
                  className="w-full py-3 bg-gradient-to-r from-violet-600 to-purple-600 text-xs font-bold rounded-xl shadow-lg hover:from-violet-500 hover:to-purple-500 active:scale-[0.98] transition-all disabled:opacity-40"
                >
                  {isScanning ? 'Initializing...' : 'Start IT8.7/4 Calibration Session'}
                </button>
              </>
            ) : (
              <>
                {/* Session Progress */}
                <div className="p-4 bg-slate-900/50 border border-slate-800/50 rounded-xl">
                  <div className="flex justify-between items-center mb-3">
                    <span className="text-xs font-bold text-slate-200">Calibration Session</span>
                    <span className="text-[10px] font-mono text-cyan-400">
                      {session.measuredCount} / {session.patchCount}
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-cyan-500 to-blue-500 rounded-full transition-all duration-300"
                      style={{ width: `${(session.measuredCount / session.patchCount) * 100}%` }}
                    />
                  </div>
                  <div className="flex justify-between mt-2 text-[10px] font-mono text-slate-500">
                    <span>{substrate} · {inkSet}</span>
                    <span>{MODE_LABELS[measurementMode]}</span>
                  </div>
                </div>

                {/* Measurement Grid */}
                <div className="grid grid-cols-6 gap-1">
                  {measurements.map((m, i) => {
                    const de = m.deltaE ?? 0;
                    const passed = de <= 2.0;
                    return (
                      <div
                        key={i}
                        className={`p-1.5 rounded text-center font-mono text-[9px] border transition-all ${
                          passed
                            ? 'bg-emerald-950/20 border-emerald-900/30 text-emerald-400'
                            : 'bg-rose-950/20 border-rose-900/30 text-rose-400'
                        }`}
                      >
                        <div className="font-bold">{m.patchIndex}</div>
                        <div>ΔE {de.toFixed(1)}</div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}

        {/* ── Results View ── */}
        {view === 'results' && (
          <div className="space-y-4">
            {deltaE && (
              <div className={`p-4 rounded-xl border ${
                deltaE.passed
                  ? 'bg-emerald-950/20 border-emerald-900/30'
                  : 'bg-rose-950/20 border-rose-900/30'
              }`}>
                <div className="grid grid-cols-3 gap-4 text-center">
                  <div>
                    <div className="text-2xl font-bold text-slate-200">{deltaE.average}</div>
                    <div className="text-[10px] font-mono text-slate-500">Avg ΔE</div>
                  </div>
                  <div>
                    <div className="text-2xl font-bold text-slate-200">{deltaE.max}</div>
                    <div className="text-[10px] font-mono text-slate-500">Max ΔE</div>
                  </div>
                  <div>
                    <div className={`text-2xl font-bold ${deltaE.passed ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {deltaE.passed ? 'PASS' : 'FAIL'}
                    </div>
                    <div className="text-[10px] font-mono text-slate-500">G7 / Fogra39</div>
                  </div>
                </div>
              </div>
            )}

            {/* LUT Generation */}
            <div className="p-4 bg-slate-900/50 border border-slate-800/50 rounded-xl">
              <label className="text-[10px] font-mono text-slate-500 uppercase tracking-widest">
                Linearization LUT Generation
              </label>
              <div className="grid grid-cols-4 gap-2 mt-3">
                {['c', 'm', 'y', 'k'].map((ch) => {
                  const lut = luts.find((l) => l.channel === ch);
                  return (
                    <button
                      key={ch}
                      onClick={() => generateChannelLut(ch)}
                      className={`p-3 rounded-lg text-xs font-mono transition-all ${
                        lut
                          ? 'bg-emerald-950/20 border border-emerald-900/30 text-emerald-400'
                          : 'bg-slate-950 border border-slate-800 text-slate-500 hover:border-slate-700'
                      }`}
                    >
                      <div className="font-bold text-sm">{ch.toUpperCase()}</div>
                      <div className="text-[9px] mt-1">
                        {lut ? `${lut.quality} · Err: ${lut.maxError}` : 'Not Generated'}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* ── Verify View ── */}
        {view === 'verify' && (
          <div className="space-y-4">
            <div className="p-4 bg-slate-900/50 border border-slate-800/50 rounded-xl">
              <label className="text-[10px] font-mono text-slate-500 uppercase tracking-widest">
                Target Lab Values (comma-separated: L,a,B per patch)
              </label>
              <textarea
                value={quickCheckTarget}
                onChange={(e) => setQuickCheckTarget(e.target.value)}
                placeholder="95.0,-0.5,1.0&#10;80.0,0.0,0.0&#10;58.0,0.0,0.0"
                className="mt-2 w-full h-24 bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 font-mono focus:outline-none focus:border-cyan-500 resize-none"
              />
            </div>

            <button
              onClick={async () => {
                if (!quickCheckTarget.trim()) return;
                const targets = quickCheckTarget.trim().split('\n').map((line) => {
                  const [l, a, b] = line.split(',').map(Number);
                  return { l: l ?? 50, a: a ?? 0, b: b ?? 0 };
                });
                setIsScanning(true);
                try {
                  const result = await api?.spectro?.quickCheck(targets, measurementMode);
                  if (result) {
                    setQuickCheckResult(result.deltaE);
                    setMeasurements(result.measurements);
                  }
                } catch (err) {
                  setError((err as Error).message);
                } finally {
                  setIsScanning(false);
                }
              }}
              disabled={isScanning || !quickCheckTarget.trim()}
              className="w-full py-3 bg-gradient-to-r from-amber-600 to-orange-600 text-xs font-bold rounded-xl shadow-lg hover:from-amber-500 hover:to-orange-500 active:scale-[0.98] transition-all disabled:opacity-40"
            >
              {isScanning ? 'Measuring...' : 'Verify Custom Targets'}
            </button>
          </div>
        )}
      </div>

      {/* Status Bar */}
      <div className="flex items-center justify-between px-4 py-2 border-t border-slate-800/40 text-[10px] font-mono text-slate-600">
        <span>ColorVision™ Spectral Engine v0.1.0</span>
        <span>
          {measurements.length} measurements · {' '}
          {luts.length}/4 LUTs generated · {' '}
          {deltaE?.passed ? 'G7 PASS' : deltaE ? 'G7 FAIL' : 'AWAITING CALIBRATION'}
        </span>
      </div>
    </div>
  );
};
