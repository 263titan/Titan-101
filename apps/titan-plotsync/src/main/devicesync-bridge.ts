import { ipcMain } from 'electron';
import { createLogger, SERVICE_PORTS } from '@titan/common';
import {
  DeviceSyncClient,
  ConnectionType,
  type DeviceStatusResponse,
  type CutterProfileResponse,
} from '@titan/networking';
import { getProfile, registerProfile, type ExtendedProfile } from '@titan/device-profiles';
import { getAllExtendedProfiles } from '@titan/motion-hal';

const log = createLogger('plotsync:devicesync');

let profilesSeeded = false;
/** Seed the shared device-profiles registry from the motion-hal catalog once. */
function seedDeviceProfiles(): void {
  if (profilesSeeded) return;
  profilesSeeded = true;
  try {
    for (const p of getAllExtendedProfiles()) {
      const profile: ExtendedProfile = {
        profileId: p.profileId,
        brand: p.brand,
        models: [...p.models],
        protocol: p.protocol,
        defaultBaudRate: p.defaultBaudRate,
        maxBedWidthMm: p.maxBedWidthMm,
        maxBedLengthMm: p.maxBedLengthMm,
        capabilities: {
          protocols: [...p.capabilities.protocols],
          supportsArms: p.capabilities.supportsArms,
          supportsCut: true,
          supportsPrint: false,
          cutModes: [...p.capabilities.cutModes],
          maxSpeedMms: p.capabilities.maxSpeedMms,
          maxPressureGrams: p.capabilities.maxPressureGrams,
          maxToolPositions: p.capabilities.maxToolPositions,
        },
      };
      registerProfile(profile);
    }
  } catch (err) {
    log.warn('Device profile seeding failed', { error: err instanceof Error ? err.message : String(err) });
  }
}

/** Offline fallback: build a cutter profile from the local registry. */
function toFallbackCutterProfile(model: string): CutterProfileResponse | null {
  const profile = getProfile(model);
  if (!profile) return null;
  return {
    profileId: profile.profileId,
    brand: profile.brand,
    model: profile.models[0] ?? model,
    protocol: profile.protocol,
    stepResolutionPerMm: 0,
    maxBedWidthMm: profile.maxBedWidthMm,
    maxBedLengthMm: profile.maxBedLengthMm,
    supportsArms: profile.capabilities.supportsArms,
    defaultBladeOffsetMm: 0,
    defaultOvercutMm: 0,
    registrationDefaults: undefined,
    capabilities: {
      protocols: [...profile.capabilities.protocols],
      cutModes: [...profile.capabilities.cutModes],
      supportsArms: profile.capabilities.supportsArms,
      supportsOvercut: false,
      supportsWeedingLines: false,
      maxSpeedMms: profile.capabilities.maxSpeedMms,
      maxPressureGrams: profile.capabilities.maxPressureGrams,
      maxToolPositions: profile.capabilities.maxToolPositions,
    },
    supportedMedia: [],
  };
}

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
  seedDeviceProfiles();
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
      if (profile) return { ok: true, profile };
    } catch (error) {
      log.error('GetCutterProfile failed, trying local registry', error instanceof Error ? error : undefined);
    }
    const fallback = toFallbackCutterProfile(profileId);
    if (fallback) return { ok: true, profile: fallback, source: 'local-registry' };
    return { ok: false, error: `Profile '${profileId}' not found` };
  });
}
