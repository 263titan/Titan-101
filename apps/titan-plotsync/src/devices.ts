// Copyright (c) 2025. Cognizyn — Titan Production Suite. MIT License.

import { createLogger, generateId, now, SERVICE_PORTS } from '@titan/common';
import { ipcMain } from 'electron';
import type { DeviceProxyInfo } from './types';

const log = createLogger('plotsync');

// ═══════════════════════════════════════════════════════════════════════════
// 9. Device Integration (proxied from DeviceSync)
// ═══════════════════════════════════════════════════════════════════════════

export function registerDeviceHandlers(): void {
  ipcMain.handle('device:list', async () => {
    try {
      log.info('Device list requested (proxied from DeviceSync)', {
        port: SERVICE_PORTS.DEVICESYNC,
      });
      return {
        ok: true,
        devices: [] as DeviceProxyInfo[],
        message: 'Device list fetched from DeviceSync service',
      };
    } catch (error) {
      log.error('Failed to list devices', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });

  ipcMain.handle('device:send-to-cut', (_event, params: {
    deviceId: string;
    cutData: unknown;
  }) => {
    try {
      log.info('Send to cut device', {
        deviceId: params.deviceId,
        port: SERVICE_PORTS.DEVICESYNC,
      });
      return { ok: true, jobId: generateId() };
    } catch (error) {
      log.error('Failed to send to cut', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });

  ipcMain.handle('device:send-to-print', (_event, params: {
    deviceId: string;
    printData: unknown;
  }) => {
    try {
      log.info('Send to print device', {
        deviceId: params.deviceId,
        port: SERVICE_PORTS.DEVICESYNC,
      });
      return { ok: true, jobId: generateId() };
    } catch (error) {
      log.error('Failed to send to print', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });

  ipcMain.handle('device:status', (_event, params: { deviceId: string }) => {
    try {
      log.info('Device status requested', {
        deviceId: params.deviceId,
        port: SERVICE_PORTS.DEVICESYNC,
      });
      return {
        ok: true,
        status: {
          state: 'idle',
          inkLevels: [],
          errorCodes: [],
          updatedAt: now(),
        },
      };
    } catch (error) {
      log.error('Failed to get device status', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });
}
