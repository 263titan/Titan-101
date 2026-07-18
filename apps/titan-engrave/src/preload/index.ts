// ─────────────────────────────────────────────────────────────────────────────
// Titan Engrave — Preload Script
// ─────────────────────────────────────────────────────────────────────────────
import { contextBridge, ipcRenderer } from 'electron';

export interface TitanEngraveBridge {
  app: {
    getVersion(): Promise<{ version: string; name: string }>;
    getPlatform(): Promise<string>;
    getAuthToken(): Promise<{ token: string | null; devMode: boolean }>;
  };
  service: {
    checkHealth(serviceName: string): Promise<{ healthy: boolean; port?: number; error?: string }>;
  };
}

const api: TitanEngraveBridge = {
  app: {
    getVersion:     () => ipcRenderer.invoke('app:version'),
    getPlatform:    () => ipcRenderer.invoke('app:platform'),
    getAuthToken:   () => ipcRenderer.invoke('app:auth-token'),
  },
  service: {
    checkHealth: (name) => ipcRenderer.invoke('service:health', name),
  },
};

contextBridge.exposeInMainWorld('titanEngrave', api);
export type { TitanEngraveBridge };
