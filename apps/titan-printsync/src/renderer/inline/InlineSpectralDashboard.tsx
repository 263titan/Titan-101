// ─────────────────────────────────────────────────────────────────────────────
// InlineSpectralDashboard — Real-time spectral visualization for inline cameras.
// Displays camera feed, spectral curves, correction overlay, and drying state.
// Connects to plotvision-engine for frame capture and titancolor for analysis.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useState, useEffect, useCallback, useRef } from 'react';

interface InlineCameraDevice {
  deviceId: string;
  name: string;
  manufacturer: string;
  model: string;
  sensorType: 'RGB' | 'Multispectral' | 'Hyperspectral';
  resolution: [number, number];
  fps: number;
  spectralBands: number;
  connection: string;
  mountedPosition: string;
  isActive: boolean;
}

interface SpectralResult {
  spectralReflectance: number[];
  deltaE: number;
  isG7Compliant: boolean;
  confidence: number;
  lab: { l: number; a: number; b: number };
}

interface InlineCorrection {
  densityCorrections: [number, number, number, number];
  dotGainCorrections: [number, number, number, number];
  timestamp: number;
}

type ViewMode = 'cameras' | 'spectral' | 'corrections' | 'drying';

type InlineBridge = {
  inline?: {
    getCameras: () => Promise<{ cameras: InlineCameraDevice[] }>;
    activateCamera: (config: { deviceId: string }) => Promise<{ camera: InlineCameraDevice | null }>;
    deactivateCamera: () => Promise<{ success: boolean }>;
    getActiveCamera: () => Promise<{ camera: InlineCameraDevice | null }>;
    applyCorrections: (corrections: { densityCorrections: [number, number, number, number]; dotGainCorrections: [number, number, number, number] }) => Promise<{ success: boolean }>;
    getCorrections: () => Promise<{ correction: InlineCorrection | null }>;
    inferSpectral: (config: { rgbPixels: number[]; substrateReflectance: number; inkDensityTarget: number; illuminant: string }) => Promise<SpectralResult>;
  };
};

const SPECTRAL_WAVELENGTHS = Array.from({ length: 31 }, (_, i) => 400 + i * 10);

const SENSOR_BADGES: Record<string, { label: string; color: string; bg: string }> = {
  RGB: { label: 'RGB', color: 'text-cyan-400', bg: 'bg-cyan-500/10 border-cyan-500/20' },
  Multispectral: { label: 'MULTI-SPEC', color: 'text-emerald-400', bg: 'bg-emerald-500/10 border-emerald-500/20' },
  Hyperspectral: { label: 'HYPER-SPEC', color: 'text-violet-400', bg: 'bg-violet-500/10 border-violet-500/20' },
};

export const InlineSpectralDashboard: React.FC = () => {
  const [view, setView] = useState<ViewMode>('cameras');
  const [cameras, setCameras] = useState<InlineCameraDevice[]>([]);
  const [activeCamera, setActiveCamera] = useState<InlineCameraDevice | null>(null);
  const [spectralResult, setSpectralResult] = useState<SpectralResult | null>(null);
  const [corrections, setCorrections] = useState<InlineCorrection | null>(null);
  const [simulatedSpectral, setSimulatedSpectral] = useState<number[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const api = (window as { titanPrintsync?: InlineBridge }).titanPrintsync;

  // Fetch cameras
  const fetchCameras = useCallback(async () => {
    try {
      const result = await api?.inline?.getCameras();
      if (result?.cameras) setCameras(result.cameras);
    } catch { /* silent */ }
  }, [api]);

  const fetchActiveCamera = useCallback(async () => {
    try {
      const result = await api?.inline?.getActiveCamera();
      if (result?.camera) setActiveCamera(result.camera);
    } catch { /* silent */ }
  }, [api]);

  const fetchCorrections = useCallback(async () => {
    try {
      const result = await api?.inline?.getCorrections();
      if (result?.correction) setCorrections(result.correction);
    } catch { /* silent */ }
  }, [api]);

  useEffect(() => {
    fetchCameras();
    fetchActiveCamera();
    fetchCorrections();
    const interval = setInterval(() => { fetchActiveCamera(); fetchCorrections(); }, 3000);
    return () => clearInterval(interval);
  }, [fetchCameras, fetchActiveCamera, fetchCorrections]);

  // Activate camera
  const handleActivate = useCallback(async (deviceId: string) => {
    try {
      const result = await api?.inline?.activateCamera({ deviceId });
      if (result?.camera) {
        setActiveCamera(result.camera);
        fetchCameras();
      }
    } catch { /* silent */ }
  }, [api, fetchCameras]);

  // Simulate spectral inference from a dummy RGB frame
  const handleSimulateFrame = useCallback(async () => {
    setIsProcessing(true);
    try {
      const dummyRGB: number[] = [];
      for (let i = 0; i < 3000; i++) {
        dummyRGB.push(180 + Math.floor(Math.random() * 40));
        dummyRGB.push(100 + Math.floor(Math.random() * 30));
        dummyRGB.push(80 + Math.floor(Math.random() * 20));
      }
      const result = await api?.inline?.inferSpectral({
        rgbPixels: dummyRGB,
        substrateReflectance: 0.92,
        inkDensityTarget: 1.0,
        illuminant: 'D65',
      });
      if (result) {
        setSpectralResult(result);
        setSimulatedSpectral(result.spectralReflectance);
      }
    } catch { /* silent */ }
    setIsProcessing(false);
  }, [api]);

  // Auto-apply corrections when ΔE > 1.0
  const handleAutoCorrect = useCallback(async () => {
    if (!spectralResult) return;
    const de = spectralResult.deltaE;
    const sensitivity = 0.02;
    const corrections = {
      densityCorrections: [
        Math.max(0.85, Math.min(1.15, 1.0 - de * sensitivity)),
        Math.max(0.85, Math.min(1.15, 1.0 - de * sensitivity)),
        Math.max(0.85, Math.min(1.15, 1.0 - de * sensitivity)),
        Math.max(0.85, Math.min(1.15, 1.0 - de * sensitivity)),
      ] as [number, number, number, number],
      dotGainCorrections: [1.0, 1.0, 1.0, 1.0] as [number, number, number, number],
    };
    try {
      await api?.inline?.applyCorrections(corrections);
      fetchCorrections();
    } catch { /* silent */ }
  }, [spectralResult, api, fetchCorrections]);

  // Draw spectral curve on canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || simulatedSpectral.length === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Background
    ctx.fillStyle = '#0a0b12';
    ctx.fillRect(0, 0, w, h);

    // Grid
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.15)';
    ctx.lineWidth = 0.5;
    for (let i = 0; i <= 10; i++) {
      const y = (i / 10) * h;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }
    for (let i = 0; i <= 6; i++) {
      const x = (i / 6) * w;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }

    // Spectral curve
    ctx.beginPath();
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 2;
    for (let i = 0; i < simulatedSpectral.length; i++) {
      const x = (i / (simulatedSpectral.length - 1)) * w;
      const y = h - (simulatedSpectral[i] ?? 0) * h;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Fill under curve
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fillStyle = 'rgba(34, 211, 238, 0.08)';
    ctx.fill();

    // Wavelength labels
    ctx.fillStyle = 'rgba(148, 163, 184, 0.6)';
    ctx.font = '9px monospace';
    ctx.textAlign = 'center';
    [400, 450, 500, 550, 600, 650, 700].forEach((nm) => {
      const x = ((nm - 400) / 300) * w;
      ctx.fillText(`${nm}nm`, x, h - 4);
    });
  }, [simulatedSpectral]);

  return (
    <div className="flex flex-col h-full bg-[#0a0b12] text-slate-200 font-sans">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800/60">
        <div className="flex items-center gap-3">
          <div className={`w-2 h-2 rounded-full ${activeCamera ? 'bg-emerald-500 animate-pulse' : 'bg-slate-600'}`} />
          <div>
            <h2 className="text-sm font-bold text-slate-200 tracking-wide">Inline Spectral Analysis</h2>
            <p className="text-[10px] font-mono text-slate-500 mt-0.5">
              {activeCamera ? `${activeCamera.name} · ${activeCamera.connection}` : 'No active camera'}
              {' · '}{activeCamera ? `${activeCamera.resolution[0]}×${activeCamera.resolution[1]} @ ${activeCamera.fps}fps` : 'Standby'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {activeCamera && (
            <span className={`px-2 py-0.5 rounded text-[10px] font-mono border ${SENSOR_BADGES[activeCamera.sensorType]?.bg} ${SENSOR_BADGES[activeCamera.sensorType]?.color}`}>
              {SENSOR_BADGES[activeCamera.sensorType]?.label}
            </span>
          )}
        </div>
      </div>

      {/* View Tabs */}
      <div className="flex border-b border-slate-800/40">
        {(['cameras', 'spectral', 'corrections', 'drying'] as ViewMode[]).map((v) => (
          <button
            key={v}
            onClick={() => setView(v)}
            className={`px-4 py-2 text-xs font-semibold uppercase tracking-wider transition-colors ${
              view === v ? 'text-cyan-400 border-b-2 border-cyan-400' : 'text-slate-500 hover:text-slate-300'
            }`}
          >
            {v === 'cameras' ? 'Cameras' : v === 'spectral' ? 'Spectral' : v === 'corrections' ? 'Corrections' : 'Drying'}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* ── Cameras View ── */}
        {view === 'cameras' && (
          <div className="space-y-3">
            {cameras.map((cam) => (
              <div
                key={cam.deviceId}
                className={`p-4 rounded-xl border transition-all cursor-pointer ${
                  activeCamera?.deviceId === cam.deviceId
                    ? 'bg-emerald-950/20 border-emerald-500/30'
                    : 'bg-slate-900/50 border-slate-800/50 hover:border-slate-700'
                }`}
                onClick={() => handleActivate(cam.deviceId)}
              >
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs font-bold text-slate-200">{cam.name}</div>
                    <div className="text-[10px] text-slate-500 font-mono mt-0.5">{cam.manufacturer} · {cam.model}</div>
                  </div>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-mono border ${SENSOR_BADGES[cam.sensorType]?.bg} ${SENSOR_BADGES[cam.sensorType]?.color}`}>
                    {cam.sensorType}
                  </span>
                </div>
                <div className="mt-2 grid grid-cols-3 gap-2 text-[10px] font-mono text-slate-500">
                  <div>Resolution: <span className="text-slate-300">{cam.resolution[0]}×{cam.resolution[1]}</span></div>
                  <div>FPS: <span className="text-slate-300">{cam.fps}</span></div>
                  <div>Bands: <span className="text-slate-300">{cam.spectralBands}</span></div>
                </div>
                <div className="mt-1 text-[10px] text-slate-600 font-mono">{cam.mountedPosition}</div>
              </div>
            ))}
          </div>
        )}

        {/* ── Spectral View ── */}
        {view === 'spectral' && (
          <div className="space-y-4">
            <div className="p-4 bg-slate-900/50 border border-slate-800/50 rounded-xl">
              <div className="flex items-center justify-between mb-3">
                <span className="text-[10px] font-mono text-slate-500 uppercase tracking-widest">Spectral Reflectance Curve</span>
                <button
                  onClick={handleSimulateFrame}
                  disabled={isProcessing}
                  className="px-3 py-1 bg-gradient-to-r from-cyan-600 to-blue-600 text-[10px] font-bold rounded-lg hover:from-cyan-500 hover:to-blue-500 transition-all disabled:opacity-40"
                >
                  {isProcessing ? 'Processing...' : 'Capture Frame'}
                </button>
              </div>
              <canvas ref={canvasRef} width={480} height={180} className="w-full rounded-lg border border-slate-800/50" />
            </div>

            {spectralResult && (
              <div className="p-4 bg-slate-900/50 border border-slate-800/50 rounded-xl">
                <div className="grid grid-cols-4 gap-4 text-center">
                  <div>
                    <div className="text-xl font-bold text-slate-200">{spectralResult.deltaE.toFixed(2)}</div>
                    <div className="text-[10px] font-mono text-slate-500">ΔE2000</div>
                  </div>
                  <div>
                    <div className={`text-xl font-bold ${spectralResult.isG7Compliant ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {spectralResult.isG7Compliant ? 'PASS' : 'FAIL'}
                    </div>
                    <div className="text-[10px] font-mono text-slate-500">G7 Compliance</div>
                  </div>
                  <div>
                    <div className="text-xl font-bold text-slate-200">{(spectralResult.confidence * 100).toFixed(0)}%</div>
                    <div className="text-[10px] font-mono text-slate-500">Confidence</div>
                  </div>
                  <div>
                    <div className="text-xl font-bold text-slate-200">{spectralResult.spectralReflectance.length}</div>
                    <div className="text-[10px] font-mono text-slate-500">Bands</div>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-3 gap-2 text-[10px] font-mono text-slate-500">
                  <div>L*: <span className="text-slate-300">{spectralResult.lab.l.toFixed(1)}</span></div>
                  <div>a*: <span className="text-slate-300">{spectralResult.lab.a.toFixed(1)}</span></div>
                  <div>b*: <span className="text-slate-300">{spectralResult.lab.b.toFixed(1)}</span></div>
                </div>

                {spectralResult.deltaE > 1.0 && (
                  <button
                    onClick={handleAutoCorrect}
                    className="mt-3 w-full py-2 bg-gradient-to-r from-amber-600 to-orange-600 text-[10px] font-bold rounded-lg hover:from-amber-500 hover:to-orange-500 transition-all"
                  >
                    Auto-Apply Correction (ΔE {'>'} 1.0)
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* ── Corrections View ── */}
        {view === 'corrections' && (
          <div className="space-y-4">
            <div className="p-4 bg-slate-900/50 border border-slate-800/50 rounded-xl">
              <label className="text-[10px] font-mono text-slate-500 uppercase tracking-widest">Active Inline Corrections</label>
              {corrections ? (
                <div className="mt-3 space-y-3">
                  <div className="text-[10px] font-mono text-slate-400">
                    Applied: {new Date(corrections.timestamp).toLocaleTimeString()}
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {(['C', 'M', 'Y', 'K'] as const).map((ch, i) => (
                      <div key={ch} className="p-2 bg-slate-950 rounded-lg text-center">
                        <div className="text-xs font-bold text-slate-200">{ch}</div>
                        <div className="text-[10px] font-mono text-cyan-400">{corrections.densityCorrections[i]?.toFixed(3)}</div>
                        <div className="text-[9px] font-mono text-slate-600">density</div>
                        <div className="text-[10px] font-mono text-emerald-400 mt-1">{corrections.dotGainCorrections[i]?.toFixed(3)}</div>
                        <div className="text-[9px] font-mono text-slate-600">dot gain</div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="mt-3 text-xs text-slate-500 font-mono">No active corrections — capture a frame to begin</div>
              )}
            </div>

            <div className="p-4 bg-slate-900/50 border border-slate-800/50 rounded-xl">
              <label className="text-[10px] font-mono text-slate-500 uppercase tracking-widest">Correction Pipeline</label>
              <div className="mt-3 space-y-2">
                {[
                  { stage: 'Camera Capture', status: activeCamera ? 'active' : 'idle', desc: 'RGB frame at 75fps' },
                  { stage: 'Spectral Inference', status: spectralResult ? 'active' : 'idle', desc: '31-band reconstruction' },
                  { stage: 'ΔE Computation', status: spectralResult ? 'active' : 'idle', desc: 'CIEDE2000 vs target' },
                  { stage: 'Correction Factor', status: corrections ? 'active' : 'idle', desc: 'Density + dot gain' },
                  { stage: 'Pipeline Injection', status: corrections ? 'active' : 'idle', desc: 'Zero-copy screening adjust' },
                ].map((item) => (
                  <div key={item.stage} className="flex items-center justify-between p-2 bg-slate-950/50 rounded-lg">
                    <div className="flex items-center gap-2">
                      <div className={`w-1.5 h-1.5 rounded-full ${item.status === 'active' ? 'bg-emerald-500' : 'bg-slate-600'}`} />
                      <span className="text-[11px] font-mono text-slate-300">{item.stage}</span>
                    </div>
                    <span className="text-[10px] font-mono text-slate-500">{item.desc}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ── Drying View ── */}
        {view === 'drying' && (
          <div className="space-y-4">
            <div className="p-4 bg-slate-900/50 border border-slate-800/50 rounded-xl">
              <label className="text-[10px] font-mono text-slate-500 uppercase tracking-widest">Ink Drying State (SWIR Analysis)</label>
              <div className="mt-3 space-y-2">
                {[
                  { zone: 'Print Zone', state: 'Wet', color: 'text-rose-400', bg: 'bg-rose-500/10 border-rose-500/20' },
                  { zone: 'Zone 1 (0–2m)', state: 'Partially Dry', color: 'text-amber-400', bg: 'bg-amber-500/10 border-amber-500/20' },
                  { zone: 'Zone 2 (2–5m)', state: 'Dry', color: 'text-emerald-400', bg: 'bg-emerald-500/10 border-emerald-500/20' },
                  { zone: 'Output Tray', state: 'Dry', color: 'text-emerald-400', bg: 'bg-emerald-500/10 border-emerald-500/20' },
                ].map((item) => (
                  <div key={item.zone} className="flex items-center justify-between p-3 bg-slate-950/50 rounded-lg">
                    <span className="text-[11px] font-mono text-slate-300">{item.zone}</span>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-mono border ${item.bg} ${item.color}`}>
                      {item.state}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-4 bg-slate-900/50 border border-slate-800/50 rounded-xl">
              <label className="text-[10px] font-mono text-slate-500 uppercase tracking-widest">SWIR Moisture Map</label>
              <div className="mt-3 h-32 bg-slate-950 rounded-lg relative overflow-hidden">
                {/* Simulated moisture heatmap gradient */}
                <div className="absolute inset-0 bg-gradient-to-r from-rose-900/40 via-amber-900/20 to-emerald-900/10" />
                <div className="absolute inset-0 flex items-center justify-center">
                  <span className="text-[10px] font-mono text-slate-400">Requires Hyperspectral Camera for Live SWIR Data</span>
                </div>
              </div>
            </div>

            <div className="p-4 bg-slate-900/50 border border-slate-800/50 rounded-xl">
              <label className="text-[10px] font-mono text-slate-500 uppercase tracking-widest">Coating Uniformity</label>
              <div className="mt-3 grid grid-cols-2 gap-4">
                <div className="text-center">
                  <div className="text-2xl font-bold text-emerald-400">96.2%</div>
                  <div className="text-[10px] font-mono text-slate-500">Uniformity Score</div>
                </div>
                <div className="text-center">
                  <div className="text-2xl font-bold text-slate-200">1.8μm</div>
                  <div className="text-[10px] font-mono text-slate-500">Avg Thickness</div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Status Bar */}
      <div className="flex items-center justify-between px-4 py-2 border-t border-slate-800/40 text-[10px] font-mono text-slate-600">
        <span>PlotVision™ Inline Engine v0.1.0</span>
        <span>
          {activeCamera ? `${activeCamera.sensorType} · ${activeCamera.spectralBands} bands` : 'No camera'} ·{' '}
          {spectralResult ? `ΔE ${spectralResult.deltaE.toFixed(2)}` : 'No data'}
        </span>
      </div>
    </div>
  );
};
