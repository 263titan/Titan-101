// ─────────────────────────────────────────────────────────────────────────────
// Titan MobileSync — Preload (Context Bridge)
// ─────────────────────────────────────────────────────────────────────────────
import { contextBridge, ipcRenderer } from 'electron';

export interface MobileSyncBridgeApi {
  device: {
    discover: () => Promise<{ devices: Array<{ deviceId: string; name: string; type: string; osVersion: string; appVersion: string; lastSeenAt: string; isConnected: boolean; capabilities: string[] }>; discoveredAt: string }>;
    list: () => Promise<{ devices: Array<{ deviceId: string; name: string; type: string; osVersion: string; appVersion: string; lastSeenAt: string; isConnected: boolean; capabilities: string[] }> }>;
    connect: (deviceId: string) => Promise<{ success: boolean; device?: Record<string, unknown>; error?: string }>;
    disconnect: (deviceId: string) => Promise<{ success: boolean; error?: string }>;
    remove: (deviceId: string) => Promise<{ success: boolean }>;
  };
  printer: {
    list: () => Promise<{ printers: Array<{ printerId: string; name: string; model: string; status: string; connectedVia: string; queueDepth: number; inkLevels: Record<string, number>; lastJobAt: string | null }> }>;
    status: (printerId: string) => Promise<{ printer?: Record<string, unknown>; error?: string }>;
    sendJob: (opts: { printerId: string; deviceId: string; jobName: string }) => Promise<{ job?: Record<string, unknown>; error?: string }>;
    cancelJob: (jobId: string) => Promise<{ success: boolean; error?: string }>;
    jobHistory: () => Promise<{ jobs: Array<Record<string, unknown>> }>;
    clearHistory: () => Promise<{ success: boolean }>;
  };
  qr: {
    generate: () => Promise<{ qrUrl: string; expiresIn: number }>;
  };
  settings: {
    get: () => Promise<{ autoDiscoveryEnabled: boolean }>;
    set: (settings: { autoDiscoveryEnabled?: boolean }) => Promise<{ success: boolean }>;
  };
  system: {
    getInfo: () => Promise<{ version: string; platform: string; arch: string }>;
    openExternal: (url: string) => Promise<{ success: boolean }>;
  };
  window: {
    minimize: () => Promise<void>;
    maximize: () => Promise<void>;
    close: () => Promise<void>;
  };
}

const api: MobileSyncBridgeApi = {
  device: {
    discover: () => ipcRenderer.invoke('device:discover'),
    list: () => ipcRenderer.invoke('device:list'),
    connect: (deviceId) => ipcRenderer.invoke('device:connect', deviceId),
    disconnect: (deviceId) => ipcRenderer.invoke('device:disconnect', deviceId),
    remove: (deviceId) => ipcRenderer.invoke('device:remove', deviceId),
  },
  printer: {
    list: () => ipcRenderer.invoke('printer:list'),
    status: (printerId) => ipcRenderer.invoke('printer:status', printerId),
    sendJob: (opts) => ipcRenderer.invoke('printer:send-job', opts),
    cancelJob: (jobId) => ipcRenderer.invoke('printer:cancel-job', jobId),
    jobHistory: () => ipcRenderer.invoke('printer:job-history'),
    clearHistory: () => ipcRenderer.invoke('printer:clear-history'),
  },
  qr: {
    generate: () => ipcRenderer.invoke('qr:generate'),
  },
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    set: (settings) => ipcRenderer.invoke('settings:set', settings),
  },
  system: {
    getInfo: () => ipcRenderer.invoke('system:get-info'),
    openExternal: (url) => ipcRenderer.invoke('system:open-external', url),
  },
  window: {
    minimize: () => ipcRenderer.invoke('window:minimize'),
    maximize: () => ipcRenderer.invoke('window:maximize'),
    close: () => ipcRenderer.invoke('window:close'),
  },
};

contextBridge.exposeInMainWorld('mobilesync', api);
