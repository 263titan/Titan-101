// ─────────────────────────────────────────────────────────────────────────────
// TitanDaemon Bridge — Electron Main Process IPC Wiring
// Bridges DaemonCore pipeline events directly to UI renderer layers via
// Electron IPC, allowing real-time monitoring of daemon processing status.
// ─────────────────────────────────────────────────────────────────────────────
import { ipcMain, BrowserWindow } from 'electron';

export interface DaemonBridgeConfig {
  windowRef: BrowserWindow;
  onSubmitFile?: (filePath: string, metadata?: Record<string, string>) => Promise<{ id: string }>;
  onCancelJob?: (jobId: string) => boolean;
  onGetStats?: () => DaemonStats;
  onGetActiveJobs?: () => DaemonJobInfo[];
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

  const { windowRef } = config;
  const safeSend = (channel: string, data: unknown) => {
    if (!windowRef.isDestroyed()) {
      windowRef.webContents.send(channel, data);
    }
  };

  // ── Daemon → Renderer telemetry push ─────────────────────────────────────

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
    // Returns a snapshot — real implementation would query TitanDaemon
    return {
      uptime: Math.round(process.uptime() * 1000),
      memoryMB: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
      timestamp: new Date().toISOString(),
    };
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
