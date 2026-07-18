// ─────────────────────────────────────────────────────────────────────────────
// Titan MobileSync — Main Application Shell
// Mobile device & printer sync dashboard
// ─────────────────────────────────────────────────────────────────────────────

import React, { useState, useEffect, useCallback } from 'react';

// ── Types ────────────────────────────────────────────────────────────────────

interface MobileDevice {
  deviceId: string;
  name: string;
  type: 'ios' | 'android' | 'tablet';
  osVersion: string;
  appVersion: string;
  lastSeenAt: string;
  isConnected: boolean;
  capabilities: string[];
}

interface PrinterDevice {
  printerId: string;
  name: string;
  model: string;
  status: 'idle' | 'printing' | 'offline' | 'error';
  connectedVia: 'network' | 'usb' | 'bluetooth';
  queueDepth: number;
  inkLevels: Record<string, number>;
  lastJobAt: string | null;
}

interface SyncJob {
  jobId: string;
  deviceId: string;
  printerId: string;
  jobName: string;
  status: 'queued' | 'transferring' | 'printing' | 'completed' | 'failed';
  progress: number;
  createdAt: string;
  completedAt: string | null;
  error: string | null;
}

type Tab = 'devices' | 'printers' | 'jobs' | 'settings';

// ── Access preload bridge ────────────────────────────────────────────────────

declare global {
  interface Window {
    mobilesync?: {
      device: {
        discover: () => Promise<{ devices: MobileDevice[]; discoveredAt: string }>;
        list: () => Promise<{ devices: MobileDevice[] }>;
        connect: (deviceId: string) => Promise<{ success: boolean; device?: MobileDevice; error?: string }>;
        disconnect: (deviceId: string) => Promise<{ success: boolean; error?: string }>;
        remove: (deviceId: string) => Promise<{ success: boolean }>;
      };
      printer: {
        list: () => Promise<{ printers: PrinterDevice[] }>;
        status: (printerId: string) => Promise<{ printer?: PrinterDevice; error?: string }>;
        sendJob: (opts: { printerId: string; deviceId: string; jobName: string }) => Promise<{ job?: SyncJob; error?: string }>;
        cancelJob: (jobId: string) => Promise<{ success: boolean; error?: string }>;
        jobHistory: () => Promise<{ jobs: SyncJob[] }>;
        clearHistory: () => Promise<{ success: boolean }>;
      };
      qr: {
        generate: () => Promise<{ qrUrl: string; expiresIn: number }>;
      };
      settings: {
        get: () => Promise<{ autoDiscoveryEnabled: boolean }>;
        set: (s: { autoDiscoveryEnabled?: boolean }) => Promise<{ success: boolean }>;
      };
      window: { minimize: () => Promise<void>; maximize: () => Promise<void>; close: () => Promise<void> };
    };
  }
}

const api = window.mobilesync;

// ── Status helpers ───────────────────────────────────────────────────────────

function deviceIcon(type: string): string {
  switch (type) {
    case 'ios':     return '';
    case 'android': return '';
    case 'tablet':  return '';
    default:        return '';
  }
}

function printerStatusColor(status: string): string {
  switch (status) {
    case 'idle':     return '#1f8a6d';
    case 'printing': return '#4a90d9';
    case 'offline':  return '#4a5568';
    case 'error':    return '#c0392b';
    default:         return '#4a5568';
  }
}

function jobStatusColor(status: string): string {
  switch (status) {
    case 'queued':      return '#d1892b';
    case 'transferring':return '#4a90d9';
    case 'printing':    return '#4a90d9';
    case 'completed':   return '#1f8a6d';
    case 'failed':      return '#c0392b';
    default:            return '#4a5568';
  }
}

function formatTime(iso: string | null): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  const now = new Date();
  const diffMs = now.getTime() - d.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `${diffH}h ago`;
  return `${Math.floor(diffH / 24)}d ago`;
}

// ── Main App ─────────────────────────────────────────────────────────────────

export default function App() {
  const [activeTab, setActiveTab] = useState<Tab>('devices');
  const [devices, setDevices] = useState<MobileDevice[]>([]);
  const [printers, setPrinters] = useState<PrinterDevice[]>([]);
  const [jobs, setJobs] = useState<SyncJob[]>([]);
  const [discovering, setDiscovering] = useState(false);
  const [autoDiscovery, setAutoDiscovery] = useState(true);
  const [qrCode, setQrCode] = useState<{ url: string; expiresIn: number } | null>(null);
  const [selectedDevice, setSelectedDevice] = useState<string | null>(null);
  const [selectedPrinter, setSelectedPrinter] = useState<string | null>(null);
  const [sendJobName, setSendJobName] = useState('');

  const loadDevices = useCallback(async () => {
    if (!api) return;
    const result = await api.device.list();
    setDevices(result.devices);
  }, []);

  const loadPrinters = useCallback(async () => {
    if (!api) return;
    const result = await api.printer.list();
    setPrinters(result.printers);
  }, []);

  const loadJobs = useCallback(async () => {
    if (!api) return;
    const result = await api.printer.jobHistory();
    setJobs(result.jobs);
  }, []);

  const loadSettings = useCallback(async () => {
    if (!api) return;
    const result = await api.settings.get();
    setAutoDiscovery(result.autoDiscoveryEnabled);
  }, []);

  useEffect(() => {
    loadDevices();
    loadPrinters();
    loadJobs();
    loadSettings();
  }, [loadDevices, loadPrinters, loadJobs, loadSettings]);

  const handleDiscover = async () => {
    if (!api) return;
    setDiscovering(true);
    const result = await api.device.discover();
    setDevices(result.devices);
    setDiscovering(false);
  };

  const handleConnect = async (deviceId: string) => {
    if (!api) return;
    await api.device.connect(deviceId);
    await loadDevices();
  };

  const handleDisconnect = async (deviceId: string) => {
    if (!api) return;
    await api.device.disconnect(deviceId);
    await loadDevices();
  };

  const handleRemoveDevice = async (deviceId: string) => {
    if (!api) return;
    await api.device.remove(deviceId);
    setSelectedDevice(null);
    await loadDevices();
  };

  const handleSendJob = async () => {
    if (!api || !selectedDevice || !selectedPrinter || !sendJobName.trim()) return;
    await api.printer.sendJob({
      printerId: selectedPrinter,
      deviceId: selectedDevice,
      jobName: sendJobName.trim(),
    });
    setSendJobName('');
    await loadJobs();
    setActiveTab('jobs');
  };

  const handleCancelJob = async (jobId: string) => {
    if (!api) return;
    await api.printer.cancelJob(jobId);
    await loadJobs();
  };

  const handleClearHistory = async () => {
    if (!api) return;
    await api.printer.clearHistory();
    setJobs([]);
  };

  const handleGenerateQR = async () => {
    if (!api) return;
    const result = await api.qr.generate();
    setQrCode({ url: result.qrUrl, expiresIn: result.expiresIn });
  };

  const handleToggleAutoDiscovery = async () => {
    if (!api) return;
    const next = !autoDiscovery;
    setAutoDiscovery(next);
    await api.settings.set({ autoDiscoveryEnabled: next });
  };

  // ── Render ──────────────────────────────────────────────────────────────

  const connectedDevices = devices.filter((d) => d.isConnected);
  const idlePrinters = printers.filter((p) => p.status === 'idle');
  const activeJobs = jobs.filter((j) => j.status === 'queued' || j.status === 'transferring' || j.status === 'printing');

  return (
    <div className="app">
      {/* Title bar drag region */}
      <div className="titlebar" style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}>
        <div className="titlebar-title">MobileSync</div>
        <div className="titlebar-actions" style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
          <button className="tb-btn" onClick={() => api?.window.minimize()}>_</button>
          <button className="tb-btn" onClick={() => api?.window.maximize()}>□</button>
          <button className="tb-btn tb-close" onClick={() => api?.window.close()}>×</button>
        </div>
      </div>

      {/* Stats bar */}
      <div className="stats-bar">
        <div className="stat">
          <span className="stat-value">{connectedDevices.length}</span>
          <span className="stat-label">Connected</span>
        </div>
        <div className="stat">
          <span className="stat-value">{printers.length}</span>
          <span className="stat-label">Printers</span>
        </div>
        <div className="stat">
          <span className="stat-value">{activeJobs.length}</span>
          <span className="stat-label">Active Jobs</span>
        </div>
        <div className="stat">
          <span className="stat-value">{jobs.filter((j) => j.status === 'completed').length}</span>
          <span className="stat-label">Completed</span>
        </div>
      </div>

      {/* Tab navigation */}
      <div className="tab-bar">
        {(['devices', 'printers', 'jobs', 'settings'] as Tab[]).map((tab) => (
          <button
            key={tab}
            className={`tab${activeTab === tab ? ' active' : ''}`}
            onClick={() => setActiveTab(tab)}
          >
            {tab.charAt(0).toUpperCase() + tab.slice(1)}
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="content">
        {/* ── Devices Tab ──────────────────────────────────────────── */}
        {activeTab === 'devices' && (
          <div className="panel">
            <div className="panel-header">
              <h2>Mobile Devices</h2>
              <div className="panel-actions">
                <label className="toggle-label">
                  <input
                    type="checkbox"
                    checked={autoDiscovery}
                    onChange={handleToggleAutoDiscovery}
                  />
                  Auto-discover
                </label>
                <button className="btn btn-primary" onClick={handleDiscover} disabled={discovering}>
                  {discovering ? 'Scanning...' : 'Discover Devices'}
                </button>
              </div>
            </div>

            {devices.length === 0 ? (
              <div className="empty-state">
                <div className="empty-icon">📱</div>
                <h3>No devices found</h3>
                <p>Install Titan Mobile on your device and connect to the same network.</p>
                <button className="btn btn-primary" onClick={handleDiscover} disabled={discovering}>
                  Scan for Devices
                </button>
              </div>
            ) : (
              <div className="device-grid">
                {devices.map((device) => (
                  <div
                    key={device.deviceId}
                    className={`device-card${device.isConnected ? ' connected' : ''}${selectedDevice === device.deviceId ? ' selected' : ''}`}
                    onClick={() => setSelectedDevice(device.deviceId)}
                  >
                    <div className="device-icon">{deviceIcon(device.type)}</div>
                    <div className="device-info">
                      <h3>{device.name}</h3>
                      <p className="device-os">{device.osVersion}</p>
                      <p className="device-capabilities">
                        {device.capabilities.map((c) => c.replace('-', ' ')).join(' · ')}
                      </p>
                    </div>
                    <div className="device-status">
                      <span className={`status-dot${device.isConnected ? ' on' : ''}`} />
                      <span>{device.isConnected ? 'Connected' : 'Offline'}</span>
                    </div>
                    <div className="device-actions">
                      {device.isConnected ? (
                        <>
                          <button className="btn btn-sm" onClick={(e) => { e.stopPropagation(); handleDisconnect(device.deviceId); }}>
                            Disconnect
                          </button>
                          <button className="btn btn-sm btn-danger" onClick={(e) => { e.stopPropagation(); handleRemoveDevice(device.deviceId); }}>
                            Remove
                          </button>
                        </>
                      ) : (
                        <button className="btn btn-sm btn-primary" onClick={(e) => { e.stopPropagation(); handleConnect(device.deviceId); }}>
                          Connect
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* QR Code */}
            <div className="qr-section">
              <button className="btn btn-outline" onClick={handleGenerateQR}>
                Generate QR Code for Quick Connect
              </button>
              {qrCode && (
                <div className="qr-result">
                  <p className="qr-url">{qrCode.url}</p>
                  <p className="qr-expire">Expires in {qrCode.expiresIn}s</p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── Printers Tab ─────────────────────────────────────────── */}
        {activeTab === 'printers' && (
          <div className="panel">
            <div className="panel-header">
              <h2>Printers</h2>
              <button className="btn btn-outline" onClick={loadPrinters}>Refresh</button>
            </div>

            {printers.length === 0 ? (
              <div className="empty-state">
                <div className="empty-icon">🖨️</div>
                <h3>No printers detected</h3>
                <p>Connect a printer via network, USB, or Bluetooth.</p>
              </div>
            ) : (
              <div className="printer-list">
                {printers.map((printer) => (
                  <div
                    key={printer.printerId}
                    className={`printer-card${selectedPrinter === printer.printerId ? ' selected' : ''}`}
                    onClick={() => setSelectedPrinter(printer.printerId)}
                  >
                    <div className="printer-header">
                      <h3>{printer.name}</h3>
                      <span className="printer-model">{printer.model}</span>
                    </div>
                    <div className="printer-meta">
                      <span className="printer-status" style={{ color: printerStatusColor(printer.status) }}>
                        {printer.status.charAt(0).toUpperCase() + printer.status.slice(1)}
                      </span>
                      <span className="printer-connection">{printer.connectedVia}</span>
                      {printer.queueDepth > 0 && (
                        <span className="printer-queue">{printer.queueDepth} in queue</span>
                      )}
                    </div>

                    {Object.keys(printer.inkLevels).length > 0 && (
                      <div className="ink-levels">
                        {Object.entries(printer.inkLevels).map(([color, level]) => (
                          <div key={color} className="ink-bar">
                            <span className="ink-label">{color.toUpperCase()}</span>
                            <div className="ink-track">
                              <div
                                className="ink-fill"
                                style={{
                                  width: `${level}%`,
                                  backgroundColor: level < 20 ? '#c0392b' : level < 40 ? '#d1892b' : '#1f8a6d',
                                }}
                              />
                            </div>
                            <span className="ink-pct">{level}%</span>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="printer-footer">
                      <span className="last-job">Last job: {formatTime(printer.lastJobAt)}</span>
                      <span className="printer-id">{printer.printerId}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── Jobs Tab ─────────────────────────────────────────────── */}
        {activeTab === 'jobs' && (
          <div className="panel">
            <div className="panel-header">
              <h2>Sync Jobs</h2>
              <div className="panel-actions">
                {jobs.length > 0 && (
                  <button className="btn btn-sm btn-outline" onClick={handleClearHistory}>Clear History</button>
                )}
                <button className="btn btn-sm btn-outline" onClick={loadJobs}>Refresh</button>
              </div>
            </div>

            {/* Quick send form */}
            {connectedDevices.length > 0 && idlePrinters.length > 0 && (
              <div className="send-form">
                <h3>Send Job</h3>
                <div className="send-fields">
                  <select
                    className="select"
                    value={selectedDevice ?? ''}
                    onChange={(e) => setSelectedDevice(e.target.value)}
                  >
                    <option value="">Select device...</option>
                    {connectedDevices.map((d) => (
                      <option key={d.deviceId} value={d.deviceId}>{d.name}</option>
                    ))}
                  </select>
                  <select
                    className="select"
                    value={selectedPrinter ?? ''}
                    onChange={(e) => setSelectedPrinter(e.target.value)}
                  >
                    <option value="">Select printer...</option>
                    {idlePrinters.map((p) => (
                      <option key={p.printerId} value={p.printerId}>{p.name}</option>
                    ))}
                  </select>
                  <input
                    className="input"
                    placeholder="Job name"
                    value={sendJobName}
                    onChange={(e) => setSendJobName(e.target.value)}
                  />
                  <button
                    className="btn btn-primary"
                    onClick={handleSendJob}
                    disabled={!selectedDevice || !selectedPrinter || !sendJobName.trim()}
                  >
                    Send
                  </button>
                </div>
              </div>
            )}

            {jobs.length === 0 ? (
              <div className="empty-state">
                <div className="empty-icon">📋</div>
                <h3>No jobs yet</h3>
                <p>Send a print job from a connected device or create one above.</p>
              </div>
            ) : (
              <div className="job-list">
                {[...jobs].reverse().map((job) => (
                  <div key={job.jobId} className="job-row">
                    <span className="job-status" style={{ color: jobStatusColor(job.status) }}>
                      {job.status}
                    </span>
                    <span className="job-name">{job.jobName}</span>
                    <span className="job-device">{job.deviceId}</span>
                    <span className="job-printer">{job.printerId}</span>
                    <span className="job-time">{formatTime(job.createdAt)}</span>
                    {job.error && <span className="job-error">{job.error}</span>}
                    {(job.status === 'queued' || job.status === 'transferring') && (
                      <button className="btn btn-sm btn-danger" onClick={() => handleCancelJob(job.jobId)}>
                        Cancel
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── Settings Tab ─────────────────────────────────────────── */}
        {activeTab === 'settings' && (
          <div className="panel">
            <div className="panel-header">
              <h2>Settings</h2>
            </div>
            <div className="settings-list">
              <div className="setting-row">
                <div>
                  <h3>Auto-discover devices</h3>
                  <p>Automatically scan for new devices on the network</p>
                </div>
                <label className="toggle">
                  <input
                    type="checkbox"
                    checked={autoDiscovery}
                    onChange={handleToggleAutoDiscovery}
                  />
                  <span className="toggle-slider" />
                </label>
              </div>
              <div className="setting-row">
                <div>
                  <h3>Version</h3>
                  <p>Titan MobileSync v0.1.0</p>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
