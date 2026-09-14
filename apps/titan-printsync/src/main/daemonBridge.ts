// ─────────────────────────────────────────────────────────────────────────────
// TitanDaemon Bridge — Electron Main Process IPC Wiring
// Bridges DaemonCore pipeline events directly to UI renderer layers via
// Electron IPC, allowing real-time monitoring of daemon processing status.
// Integrates @titan/devicesync for hardware device discovery and management.
// ─────────────────────────────────────────────────────────────────────────────
import { ipcMain, BrowserWindow } from 'electron';
import {
  DeviceSyncClient,
  DaemonLifecycleClient,
  type DeviceStatusResponse,
  type DeviceStreamRequest,
} from '@titan/networking';
import { getProfile, isSupported } from '@titan/device-profiles';

export interface DaemonBridgeConfig {
  windowRef: BrowserWindow;
  onSubmitFile?: (filePath: string, metadata?: Record<string, string>) => Promise<{ id: string }>;
  onCancelJob?: (jobId: string) => boolean;
  onGetStats?: () => DaemonStats;
  onGetActiveJobs?: () => DaemonJobInfo[];
  devicesyncClient?: DeviceSyncClient;
  titandaemonClient?: DaemonLifecycleClient;
}

export interface DaemonStats {
  activeJobs: number;
  queuedJobs: number;
  totalProcessed: number;
  totalFailed: number;
  allocatedMemoryBytes: number;
  maxMemoryBytes: number;
  memoryUtilizationPercent: number;
}

export interface DaemonJobInfo {
  id: string;
  fileName: string;
  stage: string;
  vectorsCount: number;
  fileSizeBytes: number;
}

let setupDone = false;

export function setupDaemonBridge(config: DaemonBridgeConfig): void {
  if (setupDone) return;
  setupDone = true;

  const { windowRef, devicesyncClient, titandaemonClient } = config;
  const safeSend = (channel: string, data: unknown) => {
    if (!windowRef.isDestroyed()) {
      windowRef.webContents.send(channel, data);
    }
  };

  // ── Daemon → Renderer telemetry push ─────────────────────────────

  // These would be called from TitanDaemon event listeners in production
  // For now, they serve as the bridge interface

  ipcMain.handle('daemon:submit-file', async (_event, filePath: string, metadata?: Record<string, string>) => {
    if (!config.onSubmitFile) return { success: false, error: 'DaemonCore not connected' };
    try {
      const result = await config.onSubmitFile(filePath, metadata ?? {});
      safeSend('daemon:telemetry-update', {
        status: 'SUBMITTED',
        payload: { id: result.id, file: filePath },
      });
      return { success: true, id: result.id };
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle('daemon:cancel-job', (_event, jobId: string) => {
    if (!config.onCancelJob) return { success: false };
    return { success: config.onCancelJob(jobId) };
  });

  ipcMain.handle('daemon:get-stats', () => {
    if (!config.onGetStats) return { activeJobs: 0, queuedJobs: 0, totalProcessed: 0, totalFailed: 0, allocatedMemoryBytes: 0, maxMemoryBytes: 0, memoryUtilizationPercent: 0 };
    return config.onGetStats();
  });

  ipcMain.handle('daemon:get-active-jobs', () => {
    if (!config.onGetActiveJobs) return [];
    return config.onGetActiveJobs();
  });

  ipcMain.handle('daemon:get-health', () => {
    return {
      uptime: Math.round(process.uptime() * 1000),
      memoryMB: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
      timestamp: new Date().toISOString(),
    };
  });

  // ── TitanDaemon Lifecycle ─────────────────────────────────────────

  ipcMain.handle('daemon:daemon-ping', async () => {
    if (!titandaemonClient) return { pong: false, error: 'TitanDaemon not connected' };
    try {
      const res = await titandaemonClient.ping();
      return { pong: res.pong, timestamp: res.timestamp };
    } catch (err) {
      return { pong: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle('daemon:daemon-status', async () => {
    if (!titandaemonClient) return { status: null, error: 'TitanDaemon not connected' };
    try {
      const status = await titandaemonClient.getSystemStats();
      safeSend('daemon:daemon-status', { status });
      return { status };
    } catch (err) {
      return { status: null, error: err instanceof Error ? err.message : String(err) };
    }
  });

  let unsubscribeTelemetry: (() => void) | null = null;

  ipcMain.handle('daemon:daemon-subscribe', async () => {
    if (!titandaemonClient) return { subscribed: false, error: 'TitanDaemon not connected' };
    try {
      unsubscribeTelemetry?.();
      unsubscribeTelemetry = titandaemonClient.subscribeEvents({
        onEvent: (event) => safeSend('daemon:telemetry-event', { event }),
        onError: (err) => safeSend('daemon:telemetry-event', { error: err.message }),
      });
      return { subscribed: true };
    } catch (err) {
      return { subscribed: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle('daemon:daemon-unsubscribe', async () => {
    unsubscribeTelemetry?.();
    unsubscribeTelemetry = null;
    return { subscribed: false };
  });

  // ── Device Health Pipeline Integration ──────────────────────────

  let unsubscribeDeviceHealth: (() => void) | null = null;
  let unsubscribeDeviceRul: (() => void) | null = null;
  let unsubscribeNozzle: (() => void) | null = null;
  let unsubscribeAlerts: (() => void) | null = null;
  let unsubscribeConsumables: (() => void) | null = null;
  let unsubscribeMaintenance: (() => void) | null = null;

  ipcMain.handle('daemon:device-health-subscribe', async () => {
    if (!titandaemonClient) return { subscribed: false, error: 'TitanDaemon not connected' };
    try {
      unsubscribeDeviceHealth?.();
      unsubscribeDeviceHealth = titandaemonClient.subscribeDeviceHealth({
        onEvent: (event) => safeSend('daemon:device-health-event', { event }),
        onError: (err) => safeSend('daemon:device-health-event', { error: err.message }),
      });
      unsubscribeDeviceRul?.();
      unsubscribeDeviceRul = titandaemonClient.subscribeDeviceRulForecasts({
        onEvent: (event) => safeSend('daemon:device-rul-forecast', { event }),
        onError: (err) => safeSend('daemon:device-rul-forecast', { error: err.message }),
      });
      unsubscribeNozzle?.();
      unsubscribeNozzle = titandaemonClient.subscribeDeviceNozzleHealth({
        onEvent: (event) => safeSend('daemon:device-nozzle-health', { event }),
        onError: (err) => safeSend('daemon:device-nozzle-health', { error: err.message }),
      });
      unsubscribeAlerts?.();
      unsubscribeAlerts = titandaemonClient.subscribeDeviceAlerts({
        onEvent: (event) => safeSend('daemon:device-alert', { event }),
        onError: (err) => safeSend('daemon:device-alert', { error: err.message }),
      });
      unsubscribeConsumables?.();
      unsubscribeConsumables = titandaemonClient.subscribeDeviceConsumables({
        onEvent: (event) => safeSend('daemon:consumable-state', { event }),
        onError: (err) => safeSend('daemon:consumable-state', { error: err.message }),
      });
      unsubscribeMaintenance?.();
      unsubscribeMaintenance = titandaemonClient.subscribeMaintenanceRecommendations({
        onEvent: (event) => safeSend('daemon:maintenance-recommendation', { event }),
        onError: (err) => safeSend('daemon:maintenance-recommendation', { error: err.message }),
      });
      return { subscribed: true };
    } catch (err) {
      return { subscribed: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle('daemon:device-health-unsubscribe', async () => {
    unsubscribeDeviceHealth?.();
    unsubscribeDeviceRul?.();
    unsubscribeNozzle?.();
    unsubscribeAlerts?.();
    unsubscribeConsumables?.();
    unsubscribeMaintenance?.();
    unsubscribeDeviceHealth = null;
    unsubscribeDeviceRul = null;
    unsubscribeNozzle = null;
    unsubscribeAlerts = null;
    unsubscribeConsumables = null;
    unsubscribeMaintenance = null;
    return { subscribed: false };
  });

  // ── Device Health History / Alerts / Consumables / Maintenance RPCs ───

  ipcMain.handle('daemon:get-device-health-history', async (_event, opts: { deviceId?: string; sinceMs?: number; limit?: number }) => {
    if (!titandaemonClient) return { deviceId: opts?.deviceId ?? '', sinceMs: opts?.sinceMs ?? 0, observations: [], rulForecasts: [], nozzleHistory: [], error: 'TitanDaemon not connected' };
    try {
      return await titandaemonClient.getDeviceHealthHistory(opts ?? {});
    } catch (err) {
      return { deviceId: opts?.deviceId ?? '', sinceMs: opts?.sinceMs ?? 0, observations: [], rulForecasts: [], nozzleHistory: [], error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle('daemon:get-device-alerts', async (_event, opts: { deviceId?: string; sinceMs?: number; limit?: number }) => {
    if (!titandaemonClient) return { alerts: [], error: 'TitanDaemon not connected' };
    try {
      return await titandaemonClient.getDeviceAlerts(opts ?? {});
    } catch (err) {
      return { alerts: [], error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle('daemon:get-consumables', async (_event, deviceId?: string) => {
    if (!titandaemonClient) return { deviceId: deviceId ?? '', consumables: [], forecasts: [], error: 'TitanDaemon not connected' };
    try {
      return await titandaemonClient.getConsumableState(deviceId);
    } catch (err) {
      return { deviceId: deviceId ?? '', consumables: [], forecasts: [], error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle('daemon:get-maintenance', async (_event, deviceId?: string) => {
    if (!titandaemonClient) return { deviceId: deviceId ?? '', tasks: [], history: [], error: 'TitanDaemon not connected' };
    try {
      return await titandaemonClient.getMaintenanceSchedule(deviceId);
    } catch (err) {
      return { deviceId: deviceId ?? '', tasks: [], history: [], error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle('daemon:record-maintenance-complete', async (_event, opts: { deviceId: string; component?: string; taskType: string; title: string; intervalHours?: number; note?: string }) => {
    if (!titandaemonClient) return { success: false, error: 'TitanDaemon not connected' };
    try {
      return await titandaemonClient.recordMaintenanceCompletion(opts);
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  // ── DeviceSync Integration ──────────────────────────────────────

  ipcMain.handle('daemon:list-devices', async () => {
    if (!devicesyncClient) return { devices: [] };
    try {
      const result = await devicesyncClient.listDevices();
      const devices = (result.devices ?? []).map((d) => ({
        ...d,
        profileId: getProfile(d.model)?.profileId ?? null,
        supported: isSupported(d.model),
      }));
      safeSend('daemon:device-list', { devices });
      return { devices };
    } catch (err) {
      return { devices: [], error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle('daemon:get-device-status', async (_event, deviceId: string) => {
    if (!devicesyncClient) return { status: {} };
    try {
      const status = await devicesyncClient.getDeviceStatus(deviceId);
      if (!status) return { status: {}, error: `Device '${deviceId}' not found` };
      safeSend('daemon:device-status', { deviceId, status });
      return { status };
    } catch (err) {
      return { status: {}, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle('daemon:send-job-to-device', async (_event, deviceId: string, jobId: string, data: Uint8Array) => {
    if (!devicesyncClient) return { success: false, error: 'DeviceSync not connected' };
    try {
      const result = await devicesyncClient.sendJob({
        deviceId,
        jobId,
        data: Buffer.from(data).toString('base64'),
      });
      safeSend('daemon:device-job', { deviceId, jobId, status: 'SENT' });
      return result;
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle('daemon:cancel-device-job', async (_event, deviceId: string, jobId: string) => {
    if (!devicesyncClient) return { success: false };
    try {
      const result = await devicesyncClient.cancelJob(jobId);
      safeSend('daemon:device-cancel', { deviceId, jobId });
      return result;
    } catch {
      return { success: false };
    }
  });

  ipcMain.handle('daemon:discover-devices', async () => {
    if (!devicesyncClient) return { devices: [] };
    try {
      const devices: DeviceStatusResponse[] = [];
      const request: DeviceStreamRequest = { includeOffline: false, pollIntervalMs: 1000 };
      await new Promise<void>((resolve) => {
        let cancel: (() => void) | undefined;
        const timer = setTimeout(() => { cancel?.(); resolve(); }, 2000);
        const done = () => { clearTimeout(timer); cancel?.(); resolve(); };
        try {
          cancel = devicesyncClient.streamConnectedDevices(request, {
            onDevice: (device) => {
              devices.push(device);
              safeSend('daemon:device-status', { deviceId: device.deviceId, status: device });
            },
            onError: done,
            onEnd: done,
          });
        } catch {
          done();
        }
      });
      return { devices };
    } catch (err) {
      return { devices: [], error: err instanceof Error ? err.message : String(err) };
    }
  });
}

export function pushDaemonTelemetry(
  windowRef: BrowserWindow,
  data: { status: string; payload: unknown },
): void {
  if (!windowRef.isDestroyed()) {
    windowRef.webContents.send('daemon:telemetry-update', data);
  }
}

export function pushDaemonStageUpdate(
  windowRef: BrowserWindow,
  data: { jobId: string; stage: string; file: string },
): void {
  if (!windowRef.isDestroyed()) {
    windowRef.webContents.send('daemon:stage-update', data);
  }
}