import React, { useCallback, useEffect, useState } from 'react';
import { PlotSyncShell } from '@titan/ui';
import { DesignStudio, type StudioAction } from './components/DesignStudio.js';
import { QuickActionsBar } from './components/QuickActionsBar.js';
import { PropertyActionBar } from './components/PropertyActionBar.js';
import { DocumentTabsBar, ProductionStatusBar, WorkspaceFooter } from './components/WorkspaceChrome.js';
import { TitleBar } from './components/TitleBar.js';
import { CutterSetupDocker } from './components/CutterSetupDocker.js';
import { HardwareConnectionModal, type HardwarePortConfig } from './components/HardwareConnectionModal.js';
import { usePlotSyncDockerTabs } from './components/PlotSyncDockers.js';
import { PreferencesDialog } from './components/PreferencesDialog.js';
import { getFullPlotSyncToolGroups } from './engine/plot-sync-tool-groups.js';
import { useCanvasStore } from './store/canvas-store.js';
import { toDispatchProtocol } from '@titan/motion-hal';

/** PlotSync has one production workspace: vector design through plot and cut. */
export type Workspace = 'studio';

declare global {
  interface Window {
    titanPlotsync: {
      app: { getVersion(): Promise<{ version: string; name: string }> };
      window: {
        minimize(): Promise<void>;
        maximize(): Promise<void>;
        close(): Promise<void>;
        isMaximized(): Promise<boolean>;
        onMaximizeChanged(cb: (maximized: boolean) => void): () => void;
      };
      artwork: {
        open(): Promise<
          | { ok: true; artwork: { name: string; format: string; mimeType: string; dataUrl: string; renderedFrom?: string } }
          | { ok: false; cancelled?: boolean; error: string }
        >;
      };
      hardware: {
        connect(config: { type: 'serial' | 'network' | 'usb-print'; port?: string; baudRate?: number; host?: string; portNumber?: number; timeout?: number }): Promise<{ success: boolean; error?: string }>;
        disconnect(): Promise<{ success: boolean; error?: string }>;
        getStatus(): Promise<{ success: boolean; status?: { connected: boolean; type: string; address: string; lastActivity: number; bytesSent: number; bytesReceived: number; errors: number }; error?: string }>;
        listPorts(): Promise<{ success: boolean; ports?: Array<{ path: string; manufacturer?: string; serialNumber?: string }>; error?: string }>;
        listUsbPrintPorts(): Promise<{ success: boolean; ports?: string[]; error?: string }>;
        sendHpgl2(data: string): Promise<{ success: boolean; bytesSent?: number; unavailable?: boolean; error?: string }>;
        sendGpgl(data: string): Promise<{ success: boolean; bytesSent?: number; unavailable?: boolean; error?: string }>;
        sendGcode(data: string): Promise<{ success: boolean; bytesSent?: number; unavailable?: boolean; error?: string }>;
        queueJob(job: { id: string; data: string; format: 'hpgl2' | 'gcode' | 'gpgl' | 'raster'; priority: number }): Promise<boolean>;
        cancelJob(jobId: string): Promise<{ success: boolean; cancelled?: boolean; unavailable?: boolean; error?: string }>;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        getQueueStatus(): Promise<{ success: boolean; status?: { queueLength: number; currentJob: any }; unavailable?: boolean; error?: string }>;
        sendData(data: string): Promise<{ success: boolean; bytesSent?: number; unavailable?: boolean; error?: string }>;
      };
      engine: {
        getEngineVersions(): Promise<{ success: boolean; versions?: Record<string, string> }>;
      };
      plotter: {
        verifyGcode(data: string): Promise<{ success: boolean; result?: { valid?: boolean; errors?: string[]; warnings?: string[] }; unavailable?: boolean; error?: string }>;
        verifyHpgl2(data: string): Promise<{ success: boolean; result?: { valid?: boolean; errors?: string[]; warnings?: string[] }; unavailable?: boolean; error?: string }>;
        verifyGpgl(data: string): Promise<{ success: boolean; result?: { valid?: boolean; errors?: string[]; warnings?: string[] }; unavailable?: boolean; error?: string }>;
      };
      fs: {
        readFile(path: string): Promise<string>;
        writeFile(path: string, content: string): Promise<boolean>;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        openDialog(options: any): Promise<string[] | null>;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        saveDialog(options: any): Promise<string | null>;
      };
      benchmark: {
        run(operation: string, iterations: number): Promise<{ success: boolean; timeMs?: number; unavailable?: boolean; error?: string }>;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        getResults(): Promise<{ success: boolean; results?: any }>;
        clear(): Promise<{ success: boolean }>;
      };
      memory: {
        getBufferStats(): Promise<{ success: boolean; stats?: Record<string, unknown>; unavailable?: boolean; error?: string }>;
        detectLeaks(): Promise<{ success: boolean; leakInfo?: { hasLeaks?: boolean }; unavailable?: boolean; error?: string }>;
        resetStats(): Promise<{ success: boolean }>;
      };
      devicesync: {
        startStream(): Promise<unknown>;
        stopStream(): Promise<unknown>;
        listDevices(): Promise<unknown>;
        getCutterProfile(profileId: string): Promise<unknown>;
        onStreamUpdate(cb: (device: unknown) => void): () => void;
        onStreamError(cb: (error: { message: string; code?: number }) => void): () => void;
      };
    };
  }
}

export function App() {
  const [version, setVersion] = useState('v0.1.0');
  const [actionRequest, setActionRequest] = useState<{ id: number; action: StudioAction } | null>(null);
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const [cutterSetupOpen, setCutterSetupOpen] = useState(false);
  const [hardwareModalOpen, setHardwareModalOpen] = useState(false);
  const setTool = useCanvasStore((state) => state.setTool);
  const activeToolId = useCanvasStore((state) => state.activeToolId);
  const documentName = useCanvasStore((state) => state.documentName);

  useEffect(() => {
    window.titanPlotsync?.app.getVersion().then((v) => setVersion(`v${v.version}`));
  }, []);

  useEffect(() => {
    const hardware = window.titanPlotsync?.hardware;
    if (!hardware) return;
    try {
      const settings = JSON.parse(window.localStorage.getItem('titan-plotsync.cutter-settings.v1') ?? '{}') as {
        autoConnect?: boolean;
        connectionType?: 'serial' | 'network';
        port?: string;
        baudRate?: number;
        host?: string;
        portNumber?: number;
        timeout?: number;
      };
      if (!settings.autoConnect || !settings.connectionType) return;
      void hardware.connect({
        type: settings.connectionType,
        port: settings.port,
        baudRate: settings.baudRate,
        host: settings.host,
        portNumber: settings.portNumber,
        timeout: settings.timeout,
      });
    } catch {
      // Invalid persisted cutter settings are ignored; Cutter Setup remains the source of truth.
    }
  }, []);

  const requestAction = useCallback((action: StudioAction) => {
    setActionRequest((current) => ({ id: (current?.id ?? 0) + 1, action }));
    if (action === 'plot') {
      setHardwareModalOpen(true);
    }
  }, []);

  const dockerTabs = usePlotSyncDockerTabs();

  /** Apply a driver-profile connection chosen in the Hardware Connection Modal. */
  const handleHardwareConnect = useCallback(async (config: HardwarePortConfig) => {
    try {
      const current = JSON.parse(window.localStorage.getItem('titan-plotsync.cutter-settings.v1') ?? '{}') as Record<string, unknown>;
      const next = {
        ...current,
        vendor: config.brand,
        model: config.model,
        deviceName: `${config.brand} ${config.model}`,
        connectionType: 'serial' as const,
        port: config.port,
        baudRate: config.baudRate,
        protocol: toDispatchProtocol(config.protocol as Parameters<typeof toDispatchProtocol>[0]),
        registrationMethod: config.supportsOpticalEye ? ('optical' as const) : ('manual' as const),
      };
      window.localStorage.setItem('titan-plotsync.cutter-settings.v1', JSON.stringify(next));
    } catch {
      // Invalid persisted cutter settings are ignored; the modal selection still applies.
    }
    if (config.port && window.titanPlotsync?.hardware) {
      // USB00x ports are usbprint RAW devices; COMx are CDC serial.
      const isUsbPrintPort = /^USB\d{3}$/i.test(config.port);
      await window.titanPlotsync.hardware.connect({
        type: isUsbPrintPort ? 'usb-print' : 'serial',
        port: config.port,
        baudRate: config.baudRate,
      });
    }
  }, []);

  return (
    <>
      <PlotSyncShell
      workspace="studio"
      header={
        <TitleBar
          title={`${documentName} — PlotSync`}
          onImport={() => requestAction('import')}
          onContour={() => requestAction('contour')}
          onNest={() => requestAction('nest')}
          onPlotCut={() => requestAction('plot')}
          onPreferences={() => setPreferencesOpen(true)}
          onCutterSetup={() => setCutterSetupOpen(true)}
        />
      }
      documentTabs={<DocumentTabsBar />}
      quickActions={
        <QuickActionsBar
          activeToolId={activeToolId}
          onToolSelect={setTool}
          onImport={() => requestAction('import')}
          onContour={() => requestAction('contour')}
          onRegistrationMarks={() => requestAction('regMarks')}
          onNest={() => requestAction('nest')}
          onPlotCut={() => requestAction('plot')}
          onHardwareConnect={() => setHardwareModalOpen(true)}
        />
      }
      propertyBar={<PropertyActionBar />}
      footer={<WorkspaceFooter />}
      statusBar={<ProductionStatusBar />}
      toolGroups={getFullPlotSyncToolGroups()}
      activeToolId={activeToolId}
      onToolSelect={setTool}
      dockerTabs={dockerTabs}
    >
      <DesignStudio actionRequest={actionRequest} version={version} />
      </PlotSyncShell>
      <PreferencesDialog
        visible={preferencesOpen}
        onClose={() => setPreferencesOpen(false)}
        onOpenCutterSetup={() => { setPreferencesOpen(false); setCutterSetupOpen(true); }}
      />
      <HardwareConnectionModal
        isOpen={hardwareModalOpen}
        onClose={() => setHardwareModalOpen(false)}
        onConnect={handleHardwareConnect}
      />
      {cutterSetupOpen && (
        <div className="ps-modal-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setCutterSetupOpen(false); }}>
          <div className="ps-modal ps-cutter-setup-modal" role="dialog" aria-modal="true" aria-labelledby="cutter-setup-title">
            <div className="ps-modal-header">
              <div><strong id="cutter-setup-title">Cutter Setup</strong><span>Hardware profile and dispatch preferences</span></div>
              <button type="button" className="ps-modal-close" onClick={() => setCutterSetupOpen(false)} aria-label="Close cutter setup">×</button>
            </div>
            <CutterSetupDocker dialog />
          </div>
        </div>
      )}
    </>
  );
}
