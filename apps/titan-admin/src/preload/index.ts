// ─────────────────────────────────────────────────────────────────────────────
// Titan Admin — Preload Script
// ─────────────────────────────────────────────────────────────────────────────
import { contextBridge, ipcRenderer } from 'electron';

export interface TitanAdminBridge {
  app: {
    getVersion(): Promise<{ version: string; name: string }>;
    getPlatform(): Promise<string>;
    getAuthToken(): Promise<{ token: string | null; devMode: boolean }>;
  };
  service: {
    checkHealth(serviceName: string): Promise<{ healthy: boolean; port?: number; error?: string }>;
  };
}

const api: TitanAdminBridge = {
  app: {
    getVersion:     () => ipcRenderer.invoke('app:version'),
    getPlatform:    () => ipcRenderer.invoke('app:platform'),
    getAuthToken:   () => ipcRenderer.invoke('app:auth-token'),
  },
  service: {
    checkHealth: (name) => ipcRenderer.invoke('service:health', name),
  },
};

contextBridge.exposeInMainWorld('titanAdmin', api);
export type { TitanAdminBridge };
