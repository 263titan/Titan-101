// ─────────────────────────────────────────────────────────────────────────────
// Titan Web — Preload Script
// ─────────────────────────────────────────────────────────────────────────────
import { contextBridge, ipcRenderer } from 'electron';

export interface TitanWebBridge {
  app: {
    getVersion(): Promise<{ version: string; name: string }>;
    getPlatform(): Promise<string>;
    getAuthToken(): Promise<{ token: string | null; devMode: boolean }>;
  };
  service: {
    checkHealth(serviceName: string): Promise<{ healthy: boolean; port?: number; error?: string }>;
  };
}

const api: TitanWebBridge = {
  app: {
    getVersion:     () => ipcRenderer.invoke('app:version'),
    getPlatform:    () => ipcRenderer.invoke('app:platform'),
    getAuthToken:   () => ipcRenderer.invoke('app:auth-token'),
  },
  service: {
    checkHealth: (name) => ipcRenderer.invoke('service:health', name),
  },
};

contextBridge.exposeInMainWorld('titanWeb', api);
export type { TitanWebBridge };
