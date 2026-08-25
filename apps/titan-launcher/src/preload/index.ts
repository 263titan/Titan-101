// ─────────────────────────────────────────────────────────────────────────────
// Titan Launcher — Preload Script
// Exposes a typed, minimal API to the renderer via contextBridge.
// The renderer NEVER has access to Node.js or Electron APIs directly.
// ─────────────────────────────────────────────────────────────────────────────
import { contextBridge, ipcRenderer } from 'electron';

// ── Type-safe API exposed to renderer ────────────────────────────────────────
export interface TitanBridgeApi {
  auth: {
    openLogin():          Promise<{ opened: boolean }>;
    getToken():           Promise<{ token: string | null }>;
    logout():             Promise<{ success: boolean }>;
    isAuthenticated():    Promise<{ isAuthenticated: boolean }>;
    onCallbackSuccess(handler: (data: { expiresAt: string }) => void): () => void;
    onCallbackError(handler: (data: { error: string }) => void): () => void;
  };
  system: {
    getInfo(): Promise<{
      version: string; platform: string; arch: string;
      nodeVersion: string; electronVersion: string; devMode?: boolean;
    }>;
    openExternal(url: string): Promise<{ success: boolean; error?: string }>;
    notify(title: string, body: string): Promise<{ sent: boolean }>;
  };
  theme: {
    get(): Promise<{ shouldUseDark: boolean; themeSource: string }>;
    set(source: 'system' | 'light' | 'dark'): Promise<{ themeSource: string }>;
  };
  window: {
    minimize():    Promise<void>;
    maximize():    Promise<void>;
    close():       Promise<void>;
    isMaximized(): Promise<{ isMaximized: boolean }>;
  };
  app: {
    launch(id: string):    Promise<{ success: boolean; pid?: number; alreadyRunning?: boolean; error?: string }>;
    close(id: string):     Promise<{ success: boolean; error?: string }>;
    status(id: string):    Promise<{ running: boolean; pid?: number }>;
    onExited(handler: (data: { appId: string; code: number | null }) => void): () => void;
    onLaunchError(handler: (data: { appId: string; error: string }) => void): () => void;
  };
}

// ── Helper: safe one-time listener that returns unsubscribe ──────────────────
function onEvent<T>(channel: string, handler: (data: T) => void): () => void {
  const listener = (_event: Electron.IpcRendererEvent, data: T) => handler(data);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

// ── Build the bridge ──────────────────────────────────────────────────────────
const titanApi: TitanBridgeApi = {
  auth: {
    openLogin:         ()      => ipcRenderer.invoke('auth:open-login') as Promise<{ opened: boolean }>,
    getToken:          ()      => ipcRenderer.invoke('auth:get-token')  as Promise<{ token: string | null }>,
    logout:            ()      => ipcRenderer.invoke('auth:logout')     as Promise<{ success: boolean }>,
    isAuthenticated:   ()      => ipcRenderer.invoke('auth:is-authenticated') as Promise<{ isAuthenticated: boolean }>,
    onCallbackSuccess: (h)     => onEvent('auth:callback-success', h),
    onCallbackError:   (h)     => onEvent('auth:callback-error', h),
  },
  system: {
    getInfo:       () => ipcRenderer.invoke('system:get-info') as Promise<{
      version: string; platform: string; arch: string; nodeVersion: string; electronVersion: string; devMode?: boolean;
    }>,
    openExternal:  (url) => ipcRenderer.invoke('system:open-external', url) as Promise<{ success: boolean; error?: string }>,
    notify:        (title, body) => ipcRenderer.invoke('system:notify', { title, body }) as Promise<{ sent: boolean }>,
  },
  theme: {
    get: () => ipcRenderer.invoke('theme:get') as Promise<{ shouldUseDark: boolean; themeSource: string }>,
    set: (source) => ipcRenderer.invoke('theme:set', source) as Promise<{ themeSource: string }>,
  },
  window: {
    minimize:    () => ipcRenderer.invoke('window:minimize') as Promise<void>,
    maximize:    () => ipcRenderer.invoke('window:maximize') as Promise<void>,
    close:       () => ipcRenderer.invoke('window:close')    as Promise<void>,
    isMaximized: () => ipcRenderer.invoke('window:is-maximized') as Promise<{ isMaximized: boolean }>,
  },
  app: {
    launch: (id) => ipcRenderer.invoke('app:launch', id) as Promise<{ success: boolean; pid?: number; alreadyRunning?: boolean; error?: string }>,
    close:  (id) => ipcRenderer.invoke('app:close', id)  as Promise<{ success: boolean; error?: string }>,
    status: (id) => ipcRenderer.invoke('app:status', id) as Promise<{ running: boolean; pid?: number }>,
    onExited:        (h) => onEvent<{ appId: string; code: number | null }>('app:exited', h),
    onLaunchError:   (h) => onEvent<{ appId: string; error: string }>('app:launch-error', h),
  },
};

// Expose to renderer under window.titan
contextBridge.exposeInMainWorld('titan', titanApi);

// Types available via window.titan at runtime (no re-export needed)
