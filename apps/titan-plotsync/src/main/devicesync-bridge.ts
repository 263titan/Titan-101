import { BrowserWindow, ipcMain } from 'electron';
import { createLogger, SERVICE_PORTS } from '@titan/common';
import {
  DeviceSyncClient,
  ConnectionType,
  type DeviceStatusResponse,
  type CutterProfileResponse,
} from '@titan/networking';

const log = createLogger('plotsync:devicesync');

export interface DeviceSnapshot {
  deviceId: string;
  brand: string;
  model: string;
  portAddress: string;
  connectionType: 'serial-usb' | 'tcpip' | 'bluetooth' | 'unknown';
  isConnected: boolean;
  baudRate: number;
  state: string;
  lastSeenAt: number;
}

function toSnapshot(d: DeviceStatusResponse): DeviceSnapshot {
  return {
    deviceId: d.deviceId,
    brand: d.brand,
    model: d.model,
    portAddress: d.portAddress,
    connectionType:
      d.connectionType === ConnectionType.CONNECTION_TYPE_SERIAL_USB ? 'serial-usb'
      : d.connectionType === ConnectionType.CONNECTION_TYPE_TCPIP ? 'tcpip'
      : d.connectionType === ConnectionType.CONNECTION_TYPE_BLUETOOTH ? 'bluetooth'
      : 'unknown',
    isConnected: d.isConnected,
    baudRate: d.baudRate,
    state: d.state.toString(),
    lastSeenAt: Number(d.lastSeenAt),
  };
}

interface BridgeState {
  client: DeviceSyncClient | null;
  cancelStream: (() => void) | null;
  snapshot: Map<string, DeviceSnapshot>;
  senders: Set<Electron.WebContents>;
  reconnectTimer: NodeJS.Timeout | null;
}

const state: BridgeState = {
  client: null,
  cancelStream: null,
  snapshot: new Map(),
  senders: new Set(),
  reconnectTimer: null,
};

function getClient(): DeviceSyncClient {
  if (!state.client) {
    state.client = DeviceSyncClient.connect('localhost', SERVICE_PORTS.DEVICESYNC);
  }
  return state.client;
}

function broadcast(channel: string, payload: unknown): void {
  for (const sender of state.senders) {
    if (!sender.isDestroyed()) sender.send(channel, payload);
  }
}

function startDeviceStream(): void {
  if (state.cancelStream) return;

  const client = getClient();
  log.info('Subscribing to DeviceSync auto-detection stream', { port: SERVICE_PORTS.DEVICESYNC });

  const scheduleReconnect = () => {
    if (state.reconnectTimer || state.senders.size === 0) return;
    state.cancelStream = null;
    state.reconnectTimer = setTimeout(() => {
      state.reconnectTimer = null;
      if (state.senders.size > 0) startDeviceStream();
    }, 3000);
  };

  state.cancelStream = client.streamConnectedDevices(
    { includeOffline: false, pollIntervalMs: 1000 },
    {
      onDevice: (device) => {
        const snapshot = toSnapshot(device);
        state.snapshot.set(snapshot.deviceId, snapshot);
        broadcast('devicesync:stream-update', snapshot);
      },
      onError: (error) => {
        log.error('Device stream error', new Error(error.message), { code: error.code });
        broadcast('devicesync:stream-error', { message: error.message, code: error.code });
      },
      onEnd: () => {
        log.warn('Device stream ended — scheduling reconnect');
        scheduleReconnect();
      },
    },
  );
}

function stopDeviceStream(): void {
  if (state.reconnectTimer) { clearTimeout(state.reconnectTimer); state.reconnectTimer = null; }
  state.cancelStream?.();
  state.cancelStream = null;
}

export function registerDevicesyncBridge(): void {
  ipcMain.handle('devicesync:start-stream', (event) => {
    state.senders.add(event.sender);
    event.sender.once('destroyed', () => state.senders.delete(event.sender));
    startDeviceStream();
    // Immediately replay current snapshot so UI isn't empty on first paint
    return { ok: true, devices: Array.from(state.snapshot.values()) };
  });

  ipcMain.handle('devicesync:stop-stream', (event) => {
    state.senders.delete(event.sender);
    if (state.senders.size === 0) stopDeviceStream();
    return { ok: true };
  });

  ipcMain.handle('devicesync:list-devices', () => ({
    ok: true,
    devices: Array.from(state.snapshot.values()),
  }));

  ipcMain.handle('devicesync:get-cutter-profile', async (_event, profileId: string) => {
    try {
      const profile: CutterProfileResponse | null = await getClient().getCutterProfile(profileId);
      return { ok: true, profile };
    } catch (error) {
      log.error('GetCutterProfile failed', error instanceof Error ? error : undefined);
      return { ok: false, error: error instanceof Error ? error.message : 'Failed' };
    }
  });
}
