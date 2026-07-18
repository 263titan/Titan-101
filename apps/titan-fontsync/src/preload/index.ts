// ─────────────────────────────────────────────────────────────────────────────
// Titan FontSync — Preload (Context Bridge)
// ─────────────────────────────────────────────────────────────────────────────
import { contextBridge, ipcRenderer } from 'electron';

export interface FontSyncBridgeApi {
  font: {
    scanSystem: () => Promise<{ fonts: Array<{ family: string; style: string; weight: number; format: string; filePath: string; checksum: string }>; count: number; error?: string }>;
    scanDirectory: (dirPath: string) => Promise<{ fonts: Array<{ family: string; style: string; weight: number; format: string; filePath: string; checksum: string }>; count: number; error?: string }>;
    activate: (fontPath: string) => Promise<{ activationId: string; fontPath: string; activatedAt: string } | { error: string }>;
    deactivate: (activationId: string) => Promise<{ success: boolean; error?: string }>;
    listActive: () => Promise<{ fonts: Array<{ activationId: string; fontPath: string; activatedAt: string }>; error?: string }>;
    analyzeJob: (jobFilePath: string) => Promise<{ missing: Array<{ family: string; style: string; weight: number; substitutes: Array<{ family: string; style: string; weight: number; filePath: string }>; sourceJob: string }>; totalChecked: number; error?: string }>;
    findSubstitutes: (fontFamily: string) => Promise<{ substitutes: Array<{ family: string; style: string; weight: number; filePath: string }>; error?: string }>;
    getLibrary: () => Promise<{ fonts: Array<{ family: string; style: string; weight: number; format: string; filePath: string; checksum: string }>; missingFonts: Array<{ family: string; style: string; weight: number; substitutes: Array<{ family: string; style: string; weight: number; filePath: string }>; sourceJob: string }> }>;
    getInfo: (filePath: string) => Promise<{ family: string; style: string; weight: number; format: string; filePath: string; checksum: string } | null>;
    import: () => Promise<{ imported: number; total: number; error?: string }>;
    packageForExport: (opts: { fontPaths: string[]; outputPath: string }) => Promise<{ success: boolean; fontCount: number; outputPath: string; error?: string }>;
  };
  sync: {
    getConfig: () => Promise<{ cloudEndpoint: string; teamId: string; syncIntervalMs: number; autoSync: boolean }>;
    setConfig: (config: Partial<{ cloudEndpoint: string; teamId: string; syncIntervalMs: number; autoSync: boolean }>) => Promise<{ cloudEndpoint: string; teamId: string; syncIntervalMs: number; autoSync: boolean }>;
    pushFonts: () => Promise<{ synced: number; conflicts: number; error?: string }>;
    pullFonts: () => Promise<{ pulled: number; missingLocal: string[]; newRemote: string[]; error?: string }>;
    getStatus: () => Promise<{ cloudSyncEnabled: boolean; lastSyncAt: string | null; fontCount: number; activeCount: number }>;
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
  theme: {
    get: () => Promise<{ shouldUseDark: boolean; themeSource: string }>;
    set: (source: 'system' | 'light' | 'dark') => Promise<{ themeSource: string }>;
  };
}

const api: FontSyncBridgeApi = {
  font: {
    scanSystem: () => ipcRenderer.invoke('font:scan-system'),
    scanDirectory: (dirPath) => ipcRenderer.invoke('font:scan-directory', dirPath),
    activate: (fontPath) => ipcRenderer.invoke('font:activate', fontPath),
    deactivate: (activationId) => ipcRenderer.invoke('font:deactivate', activationId),
    listActive: () => ipcRenderer.invoke('font:list-active'),
    analyzeJob: (jobFilePath) => ipcRenderer.invoke('font:analyze-job', jobFilePath),
    findSubstitutes: (fontFamily) => ipcRenderer.invoke('font:find-substitutes', fontFamily),
    getLibrary: () => ipcRenderer.invoke('font:get-library'),
    getInfo: (filePath) => ipcRenderer.invoke('font:get-info', filePath),
    import: () => ipcRenderer.invoke('font:import'),
    packageForExport: (opts) => ipcRenderer.invoke('font:package-for-export', opts),
  },
  sync: {
    getConfig: () => ipcRenderer.invoke('sync:get-config'),
    setConfig: (config) => ipcRenderer.invoke('sync:set-config', config),
    pushFonts: () => ipcRenderer.invoke('sync:push-fonts'),
    pullFonts: () => ipcRenderer.invoke('sync:pull-fonts'),
    getStatus: () => ipcRenderer.invoke('sync:get-status'),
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
  theme: {
    get: () => ipcRenderer.invoke('theme:get'),
    set: (source) => ipcRenderer.invoke('theme:set', source),
  },
};

contextBridge.exposeInMainWorld('fontsync', api);
