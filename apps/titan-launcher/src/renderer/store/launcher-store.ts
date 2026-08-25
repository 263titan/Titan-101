// ─────────────────────────────────────────────────────────────────────────────
// Titan Launcher — Zustand Store
// ─────────────────────────────────────────────────────────────────────────────
import { create } from 'zustand';
import type { TitanApp } from '../shared/types.js';
import { TITAN_APPS } from '../shared/types.js';

// ── Auth slice ────────────────────────────────────────────────────────────────
interface AuthState {
  isAuthenticated: boolean;
  isCheckingAuth:  boolean;
  userEmail?:      string;
  userName?:       string;
  expiresAt?:      string;
  loginError?:     string;
}

// ── System slice ──────────────────────────────────────────────────────────────
interface SystemInfo {
  version:         string;
  platform:        string;
  arch:            string;
  nodeVersion:     string;
  electronVersion: string;
  devMode?:        boolean;
}

// ── Combined store ────────────────────────────────────────────────────────────
interface LauncherStore {
  // Auth
  auth:             AuthState;
  setAuth:          (auth: Partial<AuthState>) => void;
  checkAuth:        () => Promise<void>;
  logout:           () => Promise<void>;

  // System
  systemInfo:       SystemInfo | null;
  loadSystemInfo:   () => Promise<void>;

  // Apps
  apps:             TitanApp[];
  selectedAppId:    string | null;
  selectApp:        (id: string | null) => void;
  launchApp:        (id: string) => Promise<void>;
  launchingAppId:   string | null;
  runningApps:      Set<string>;

  // Theme
  theme:            'light' | 'dark' | 'system';
  resolvedTheme:    'light' | 'dark';
  setTheme:         (t: 'light' | 'dark' | 'system') => Promise<void>;

  // Notifications
  notifications:    Array<{ id: string; message: string; type: 'info' | 'success' | 'warning' | 'error' }>;
  addNotification:  (msg: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
  dismissNotification: (id: string) => void;
}

export const useLauncherStore = create<LauncherStore>((set, get) => ({
  // ── Auth ──────────────────────────────────────────────────────────────────
  auth: { isAuthenticated: false, isCheckingAuth: true },

  setAuth: (auth) =>
    set(state => ({ auth: { ...state.auth, ...auth } })),

  checkAuth: async () => {
    set(state => ({ auth: { ...state.auth, isCheckingAuth: true } }));
    try {
      const { isAuthenticated } = await window.titan.auth.isAuthenticated();
      set(state => ({
        auth: { ...state.auth, isAuthenticated, isCheckingAuth: false },
      }));
      if (isAuthenticated) {
        const { token } = await window.titan.auth.getToken();
        if (token) {
          try {
            const payload = JSON.parse(atob(token.split('.')[1]!)) as {
              email?: string; name?: string; exp?: number;
            };
            set(state => ({
              auth: {
                ...state.auth,
                userEmail: payload.email,
                userName:  payload.name,
                expiresAt: payload.exp ? new Date(payload.exp * 1000).toISOString() : undefined,
              },
            }));
          } catch { /* payload decode failure is non-fatal */ }
        }
      }
    } catch {
      set(state => ({ auth: { ...state.auth, isCheckingAuth: false, isAuthenticated: false } }));
    }
  },

  logout: async () => {
    await window.titan.auth.logout();
    set(state => ({
      auth: { ...state.auth, isAuthenticated: false, userEmail: undefined, userName: undefined },
    }));
  },

  // ── System ────────────────────────────────────────────────────────────────
  systemInfo: null,

  loadSystemInfo: async () => {
    const info = await window.titan.system.getInfo();
    set({ systemInfo: info });
  },

  // ── Apps ──────────────────────────────────────────────────────────────────
  apps: TITAN_APPS,
  selectedAppId: null,
  launchingAppId: null,
  runningApps: new Set(),

  selectApp: (id) => set({ selectedAppId: id }),

  launchApp: async (id) => {
    const app = get().apps.find(a => a.id === id);
    if (!app) return;

    // Don't re-launch if already running
    if (get().runningApps.has(id)) {
      return;
    }

    // Don't launch if currently launching another app
    if (get().launchingAppId) return;

    set({ launchingAppId: id });

    try {
      const result = await window.titan.app.launch(id);
      if (result.success) {
        if (result.alreadyRunning) {
          set(state => {
            const next = new Set(state.runningApps);
            next.add(id);
            return { runningApps: next, launchingAppId: null };
          });
        } else {
          // App launched — mark as running, clear loading after brief delay
          set(state => {
            const next = new Set(state.runningApps);
            next.add(id);
            return { runningApps: next };
          });
          // Clear loading indicator after a moment
          setTimeout(() => set({ launchingAppId: null }), 800);
        }
      } else {
        set({ launchingAppId: null });
        get().addNotification(`Failed to launch ${app.name}: ${result.error}`, 'error');
      }
    } catch {
      set({ launchingAppId: null });
      get().addNotification(`Failed to launch ${app.name}`, 'error');
    }
  },

  // ── Theme ─────────────────────────────────────────────────────────────────
  theme: 'system',
  resolvedTheme: 'light',

  setTheme: async (t) => {
    await window.titan.theme.set(t);
    const { shouldUseDark } = await window.titan.theme.get();
    set({ theme: t, resolvedTheme: shouldUseDark ? 'dark' : 'light' });
  },

  // ── Notifications ─────────────────────────────────────────────────────────
  notifications: [],

  addNotification: (message, type = 'info') =>
    set(state => ({
      notifications: [
        ...state.notifications,
        { id: Math.random().toString(36).slice(2), message, type },
      ],
    })),

  dismissNotification: (id) =>
    set(state => ({
      notifications: state.notifications.filter(n => n.id !== id),
    })),
}));

// ── IPC listeners (app lifecycle) ─────────────────────────────────────────────
// Set up once so runningApps stays in sync with actual child process state.
if (typeof window !== 'undefined' && typeof window.titan?.app?.onExited === 'function') {
  const unsubExit   = window.titan.app.onExited(({ appId }) => {
    useLauncherStore.setState(state => {
      const next = new Set(state.runningApps);
      next.delete(appId);
      return { runningApps: next };
    });
  });
  const unsubError  = window.titan.app.onLaunchError(({ appId }) => {
    useLauncherStore.setState(state => {
      const next = new Set(state.runningApps);
      next.delete(appId);
      return { runningApps: next, launchingAppId: null };
    });
  });
  // Cleanup on HMR / unmount (though renderer lifetime == window lifetime)
  if (import.meta.hot) {
    import.meta.hot.dispose(() => { unsubExit(); unsubError(); });
  }
}
