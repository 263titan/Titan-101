// ─────────────────────────────────────────────────────────────────────────────
// TitanDaemon Bridge — Electron Main Process IPC Wiring
// Bridges DaemonCore pipeline events directly to UI renderer layers via
// Electron IPC, allowing real-time monitoring of daemon processing status.
// Integrates @titan/devicesync for hardware device discovery and management.
// ─────────────────────────────────────────────────────────────────────────────
import { ipcMain, BrowserWindow } from 'electron';

export interface DaemonBridgeConfig {
  windowRef: BrowserWindow;
  onSubmitFile?: (filePath: string, metadata?: Record<string, string>) => Promise<{ id: string }>;
  onCancelJob?: (jobId: string) => boolean;
  onGetStats?: () => DaemonStats;
  onGetActiveJobs?: () => DaemonJobInfo[];
  devicesyncClient?: DeviceSyncClient;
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

export interface DeviceSyncClient {
  listDevices: () => Promise<Array<{ deviceId: string; vendor: string; model: string; type: string; connected: boolean }>>;
  getDeviceStatus: (deviceId: string) => Promise<Record<string, unknown>>;
  watchDevice: (deviceId: string) => Promise<void>;
  sendJob: (deviceId: string, jobId: string, data: Uint8Array) => Promise<{ success: boolean; jobId: string }>;
  cancelJob: (jobId: string) => Promise<{ success: boolean }>;
  streamConnectedDevices: () => Promise<void>;
}

let setupDone = false;

export function setupDaemonBridge(config: DaemonBridgeConfig): void {
  if (setupDone) return;
  setupDone = true;

  const { windowRef, devicesyncClient } = config;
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

  // ── DeviceSync Integration ──────────────────────────────────────

  ipcMain.handle('daemon:list-devices', async () => {
    if (!devicesyncClient) return { devices: [] };
    try {
      const devices = await devicesyncClient.listDevices();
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
      safeSend('daemon:device-status', { deviceId, status });
      return { status };
    } catch (err) {
      return { status: {}, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle('daemon:send-job-to-device', async (_event, deviceId: string, jobId: string, data: Uint8Array) => {
    if (!devicesyncClient) return { success: false, error: 'DeviceSync not connected' };
    try {
      const result = await devicesyncClient.sendJob(deviceId, jobId, data);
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
    } catch (err) {
      return { success: false };
    }
  });

  ipcMain.handle('daemon:discover-devices', async () => {
    if (!devicesyncClient) return { devices: [] };
    try {
      await devicesyncClient.streamConnectedDevices();
      return { success: true };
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