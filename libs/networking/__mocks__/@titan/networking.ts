// Consolidated @titan/networking mock for test suites across all services.
// Keep named exports in sync with libs/networking/src/index.ts.

export class DeviceSyncClient {
  constructor(_opts: { host?: string; port: number }) {}

  static connect(_host: string, _port: number): DeviceSyncClient {
    return new DeviceSyncClient({ port: _port });
  }

  streamConnectedDevices(_request: unknown, _handlers: unknown): () => void {
    return () => {};
  }

  async getDeviceStatus(_deviceId: string): Promise<null> {
    return null;
  }

  async listDevices(): Promise<{ devices: unknown[] }> {
    return { devices: [] };
  }

  dispose(): void {}
}

export const ConnectionType = {
  CONNECTION_TYPE_UNSPECIFIED: 0,
  CONNECTION_TYPE_SERIAL_USB: 1,
  CONNECTION_TYPE_TCPIP: 2,
} as const;

export const DeviceState = {
  DEVICE_STATE_UNSPECIFIED: 0,
  DEVICE_STATE_OFFLINE: 1,
  DEVICE_STATE_BUSY: 2,
  DEVICE_STATE_IDLE: 3,
  DEVICE_STATE_ERROR: 4,
} as const;