import React, { useCallback, useEffect, useMemo, useState } from 'react';
import './CutterSetupDocker.css';

export interface CutterSettings {
  profileName: string;
  deviceName: string;
  vendor: string;
  model: string;
  connectionType: 'serial' | 'network';
  port: string;
  baudRate: number;
  host: string;
  portNumber: number;
  timeout: number;
  protocol: 'hpgl2' | 'gpgl' | 'gcode';
  speed: number;
  force: number;
  bladeOffsetMm: number;
  overcutMm: number;
  registrationMethod: 'none' | 'optical' | 'manual';
  units: 'millimeters' | 'inches';
  autoConnect: boolean;
  cutPreview: boolean;
}

const STORAGE_KEY = 'titan-plotsync.cutter-settings.v1';

const DEFAULT_SETTINGS: CutterSettings = {
  profileName: 'Titan Cutter Profile',
  deviceName: 'Titan Cutter',
  vendor: 'Titan',
  model: 'Generic HPGL Cutter',
  connectionType: 'serial',
  port: '',
  baudRate: 9600,
  host: '192.168.1.100',
  portNumber: 9100,
  timeout: 5000,
  protocol: 'hpgl2',
  speed: 450,
  force: 120,
  bladeOffsetMm: 0.25,
  overcutMm: 0.2,
  registrationMethod: 'optical',
  units: 'millimeters',
  autoConnect: false,
  cutPreview: true,
};

interface CutterStatus {
  connected: boolean;
  type: string;
  address: string;
  lastActivity: number;
  bytesSent: number;
  bytesReceived: number;
  errors: number;
}

interface SerialPortInfo {
  path: string;
  manufacturer?: string;
  serialNumber?: string;
}

function loadSettings(): CutterSettings {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved) return { ...DEFAULT_SETTINGS, ...JSON.parse(saved) } as CutterSettings;
  } catch {
    // Corrupt or unavailable local storage should never prevent the studio opening.
  }
  return DEFAULT_SETTINGS;
}

function formatActivity(timestamp: number): string {
  if (!timestamp) return 'No activity';
  return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="ps-cutter-field">
      <span className="ps-cutter-field-label">{label}</span>
      {children}
      {hint && <span className="ps-cutter-field-hint">{hint}</span>}
    </label>
  );
}

function NumberInput({ value, onChange, min, max, step = 1 }: { value: number; onChange: (value: number) => void; min?: number; max?: number; step?: number }) {
  return (
    <input
      className="ps-cutter-input"
      type="number"
      value={Number.isFinite(value) ? value : 0}
      min={min}
      max={max}
      step={step}
      onChange={(event) => onChange(Number(event.target.value))}
    />
  );
}

export function CutterSetupDocker({ dialog = false }: { dialog?: boolean }) {
  const [settings, setSettings] = useState<CutterSettings>(loadSettings);
  const [ports, setPorts] = useState<SerialPortInfo[]>([]);
  const [status, setStatus] = useState<CutterStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const api = window.titanPlotsync?.hardware;
  const connected = status?.connected === true;

  const update = useCallback(<K extends keyof CutterSettings>(key: K, value: CutterSettings[K]) => {
    setSettings((current) => ({ ...current, [key]: value }));
    setNotice(null);
  }, []);

  const refreshStatus = useCallback(async () => {
    if (!api) return;
    const result = await api.getStatus();
    if (result.success && result.status) setStatus(result.status);
  }, [api]);

  const refreshPorts = useCallback(async () => {
    if (!api) {
      setNotice('Hardware APIs are only available in the Electron desktop build.');
      return;
    }
    const result = await api.listPorts();
    if (result.success) {
      setPorts(result.ports ?? []);
      setNotice(`${result.ports?.length ?? 0} serial port${result.ports?.length === 1 ? '' : 's'} detected.`);
    } else {
      setNotice(result.error ?? 'Unable to enumerate serial ports.');
    }
  }, [api]);

  useEffect(() => {
    void refreshPorts();
    void refreshStatus();
    const timer = window.setInterval(() => { void refreshStatus(); }, 2500);
    return () => window.clearInterval(timer);
  }, [refreshPorts, refreshStatus]);

  const saveSettings = useCallback(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
      setNotice('Cutter profile saved for future PlotSync sessions.');
    } catch {
      setNotice('Unable to save cutter profile in this environment.');
    }
  }, [settings]);

  const connect = useCallback(async () => {
    if (!api) {
      setNotice('Cutter connections require the Electron desktop build.');
      return;
    }
    if (settings.connectionType === 'serial' && !settings.port) {
      setNotice('Choose a serial port before connecting.');
      return;
    }
    if (settings.connectionType === 'network' && !settings.host.trim()) {
      setNotice('Enter the cutter IP address before connecting.');
      return;
    }
    setBusy(true);
    const result = await api.connect({
      type: settings.connectionType,
      port: settings.port || undefined,
      baudRate: settings.baudRate,
      host: settings.host || undefined,
      portNumber: settings.portNumber,
      timeout: settings.timeout,
    });
    setBusy(false);
    if (result.success) {
      saveSettings();
      await refreshStatus();
      setNotice('Cutter connected and ready for plot dispatch.');
    } else {
      await refreshStatus();
      setNotice(result.error ?? 'Cutter connection failed.');
    }
  }, [api, refreshStatus, saveSettings, settings]);

  const disconnect = useCallback(async () => {
    if (!api) return;
    setBusy(true);
    const result = await api.disconnect();
    setBusy(false);
    await refreshStatus();
    setNotice(result.success ? 'Cutter disconnected safely.' : (result.error ?? 'Unable to disconnect cutter.'));
  }, [api, refreshStatus]);

  const resetSettings = useCallback(() => {
    setSettings({ ...DEFAULT_SETTINGS });
    setNotice('Defaults restored. Save Profile to keep them.');
  }, []);

  const statusLabel = useMemo(() => {
    if (connected) return 'CONNECTED';
    if (status?.errors) return 'ATTENTION';
    return 'DISCONNECTED';
  }, [connected, status?.errors]);

  return (
    <div className={`ps-cutter-docker${dialog ? ' ps-cutter-docker-dialog' : ''}`}>
      <div className="ps-cutter-hero">
        <div>
          <div className="ps-cutter-eyebrow">CUTTER CONTROL</div>
          <h2>Cutter Setup</h2>
          <p>Connection, blade, protocol and production defaults for PlotSync dispatch.</p>
        </div>
        <span className={`ps-cutter-status-pill ${connected ? 'connected' : status?.errors ? 'attention' : ''}`}>
          <i /> {statusLabel}
        </span>
      </div>

      <section className="ps-cutter-section">
        <div className="ps-cutter-section-title"><span>01</span> Device Profile</div>
        <div className="ps-cutter-grid two">
          <Field label="Profile name"><input className="ps-cutter-input" value={settings.profileName} onChange={(e) => update('profileName', e.target.value)} /></Field>
          <Field label="Device name"><input className="ps-cutter-input" value={settings.deviceName} onChange={(e) => update('deviceName', e.target.value)} /></Field>
          <Field label="Vendor"><input className="ps-cutter-input" value={settings.vendor} onChange={(e) => update('vendor', e.target.value)} /></Field>
          <Field label="Model"><input className="ps-cutter-input" value={settings.model} onChange={(e) => update('model', e.target.value)} /></Field>
        </div>
      </section>

      <section className="ps-cutter-section">
        <div className="ps-cutter-section-title"><span>02</span> Connection</div>
        <div className="ps-cutter-segmented" role="tablist" aria-label="Connection type">
          <button type="button" className={settings.connectionType === 'serial' ? 'active' : ''} onClick={() => update('connectionType', 'serial')}>USB / Serial</button>
          <button type="button" className={settings.connectionType === 'network' ? 'active' : ''} onClick={() => update('connectionType', 'network')}>Ethernet / LAN</button>
        </div>
        {settings.connectionType === 'serial' ? (
          <div className="ps-cutter-grid two">
            <Field label="COM port" hint="Refresh with the button below"><select className="ps-cutter-input" value={settings.port} onChange={(e) => update('port', e.target.value)}><option value="">Select a port…</option>{ports.map((port) => <option key={port.path} value={port.path}>{port.path}{port.manufacturer ? ` · ${port.manufacturer}` : ''}</option>)}</select></Field>
            <Field label="Baud rate"><select className="ps-cutter-input" value={settings.baudRate} onChange={(e) => update('baudRate', Number(e.target.value))}><option value={9600}>9,600</option><option value={19200}>19,200</option><option value={38400}>38,400</option><option value={57600}>57,600</option><option value={115200}>115,200</option></select></Field>
          </div>
        ) : (
          <div className="ps-cutter-grid two">
            <Field label="Cutter IP address"><input className="ps-cutter-input" value={settings.host} onChange={(e) => update('host', e.target.value)} placeholder="192.168.1.100" /></Field>
            <Field label="Raw socket port"><NumberInput value={settings.portNumber} min={1} max={65535} onChange={(value) => update('portNumber', value)} /></Field>
          </div>
        )}
        <div className="ps-cutter-grid two">
          <Field label="Connection timeout" hint="milliseconds"><NumberInput value={settings.timeout} min={500} max={30000} step={500} onChange={(value) => update('timeout', value)} /></Field>
          <Field label="Protocol"><select className="ps-cutter-input" value={settings.protocol} onChange={(e) => update('protocol', e.target.value as CutterSettings['protocol'])}><option value="hpgl2">HP-GL/2</option><option value="gpgl">GP-GL</option><option value="gcode">G-Code</option></select></Field>
        </div>
        <div className="ps-cutter-actions">
          <button type="button" className="ps-cutter-button ghost" onClick={() => void refreshPorts()}>Refresh Ports</button>
          {connected ? <button type="button" className="ps-cutter-button danger" disabled={busy} onClick={() => void disconnect()}>Disconnect</button> : <button type="button" className="ps-cutter-button primary" disabled={busy} onClick={() => void connect()}>{busy ? 'Connecting…' : 'Connect Cutter'}</button>}
        </div>
      </section>

      <section className="ps-cutter-section">
        <div className="ps-cutter-section-title"><span>03</span> Cut Defaults</div>
        <div className="ps-cutter-grid two">
          <Field label="Cut speed" hint="mm/s"><NumberInput value={settings.speed} min={1} max={2000} onChange={(value) => update('speed', value)} /></Field>
          <Field label="Blade force" hint="gf"><NumberInput value={settings.force} min={1} max={1000} onChange={(value) => update('force', value)} /></Field>
          <Field label="Blade offset" hint="mm"><NumberInput value={settings.bladeOffsetMm} min={0} max={2} step={0.01} onChange={(value) => update('bladeOffsetMm', value)} /></Field>
          <Field label="Overcut" hint="mm"><NumberInput value={settings.overcutMm} min={0} max={5} step={0.05} onChange={(value) => update('overcutMm', value)} /></Field>
          <Field label="Registration method"><select className="ps-cutter-input" value={settings.registrationMethod} onChange={(e) => update('registrationMethod', e.target.value as CutterSettings['registrationMethod'])}><option value="none">None</option><option value="optical">Optical camera</option><option value="manual">Manual alignment</option></select></Field>
          <Field label="Working units"><select className="ps-cutter-input" value={settings.units} onChange={(e) => update('units', e.target.value as CutterSettings['units'])}><option value="millimeters">Millimeters</option><option value="inches">Inches</option></select></Field>
        </div>
      </section>

      <section className="ps-cutter-section compact">
        <div className="ps-cutter-section-title"><span>04</span> Preferences</div>
        <label className="ps-cutter-toggle"><input type="checkbox" checked={settings.autoConnect} onChange={(e) => update('autoConnect', e.target.checked)} /><span /><strong>Reconnect this cutter on launch</strong></label>
        <label className="ps-cutter-toggle"><input type="checkbox" checked={settings.cutPreview} onChange={(e) => update('cutPreview', e.target.checked)} /><span /><strong>Show toolpath preview before dispatch</strong></label>
      </section>

      <div className="ps-cutter-footer">
        <div className="ps-cutter-runtime-status"><span className={`ps-cutter-status-dot ${connected ? 'connected' : ''}`} /><span>{status?.address ?? 'No cutter connection'}</span><small>{status ? `${status.bytesSent.toLocaleString()} bytes sent · ${formatActivity(status.lastActivity)}` : 'Ready to configure'}</small></div>
        {notice && <div className="ps-cutter-notice" role="status">{notice}</div>}
        <div className="ps-cutter-footer-actions"><button type="button" className="ps-cutter-button ghost" onClick={resetSettings}>Reset</button><button type="button" className="ps-cutter-button primary" onClick={saveSettings}>Save Profile</button></div>
      </div>
    </div>
  );
}
