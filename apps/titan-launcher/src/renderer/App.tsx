import React, { useEffect } from 'react';
import { motion } from 'framer-motion';
import { Hexagon, Loader2 } from 'lucide-react';
import { ThemeProvider } from '@titan/ui';
import { useLauncherStore } from './store/launcher-store.js';
import { LoginScreen } from './screens/LoginScreen.js';
import { DashboardScreen } from './screens/DashboardScreen.js';

// ─────────────────────────────────────────────────────────────────────────────
// Root App — handles auth routing: Loading → Login → Dashboard
// ─────────────────────────────────────────────────────────────────────────────

function AppRouter() {
  const { auth, checkAuth } = useLauncherStore();

  // The renderer is also reachable from the Vite URL for development. A raw
  // browser tab does not have Electron's preload bridge, so calling
  // window.titan here would throw before React can paint anything. Render a
  // useful diagnostic instead of leaving a white page; in Electron this also
  // makes a failed preload immediately visible.
  const bridgeAvailable = typeof window !== 'undefined'
    && typeof window.titan?.auth?.isAuthenticated === 'function';

  useEffect(() => {
    if (bridgeAvailable) void checkAuth();
  }, [bridgeAvailable, checkAuth]);

  if (!bridgeAvailable) return <DesktopBridgeRequired />;

  if (auth.isCheckingAuth) {
    return (
      <div className="titan-command-center">
        <div className="titan-aurora" />
        <motion.div
          className="relative z-10 flex flex-col items-center justify-center"
          style={{ gridColumn: '1 / -1', gridRow: '1 / -1' }}
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.4 }}
        >
          <div className="relative">
            <div
              className="w-14 h-14 rounded-2xl flex items-center justify-center"
              style={{
                background: 'linear-gradient(135deg, rgba(31,138,109,0.15) 0%, rgba(31,138,109,0.05) 100%)',
                border: '1px solid rgba(31,138,109,0.2)',
              }}
            >
              <Hexagon size={28} style={{ color: '#92d7bd' }} strokeWidth={1.5} />
            </div>
            <div
              className="absolute -inset-1 rounded-2xl opacity-40 blur-sm"
              style={{ background: 'linear-gradient(135deg, rgba(31,138,109,0.3), transparent)' }}
            />
          </div>
          <div className="flex items-center gap-2.5 mt-4">
            <Loader2 size={14} className="animate-spin" style={{ color: 'var(--titan-emerald)' }} />
            <p className="text-[13px] font-medium" style={{ color: 'var(--titan-text-muted)' }}>
              Starting Titan…
            </p>
          </div>
        </motion.div>
      </div>
    );
  }

  return auth.isAuthenticated ? <DashboardScreen /> : <LoginScreen />;
}

function DesktopBridgeRequired() {
  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: '#0a0b12',
      color: '#e2e8f0',
      fontFamily: 'Inter, system-ui, sans-serif',
      padding: 32,
      textAlign: 'center',
    }}>
      <div style={{ maxWidth: 560 }}>
        <div style={{ fontSize: 34, marginBottom: 16 }}>⚠</div>
        <h1 style={{ margin: '0 0 10px', fontSize: 22 }}>Titan Launcher desktop bridge unavailable</h1>
        <p style={{ margin: '0 auto 18px', color: '#94a3b8', lineHeight: 1.6 }}>
          This Vite page is running outside Electron, so it cannot launch Titan
          applications. Start the launcher with <code>launch-dev.bat</code> to
          load the Electron preload bridge.
        </p>
        <p style={{ margin: 0, color: '#64748b', fontSize: 12 }}>
          If this message appears inside the desktop window, the preload script
          did not load. Check the launcher terminal for its preload path.
        </p>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider defaultTheme="dark" storageKey="titan-theme">
      <div className="h-screen w-screen overflow-hidden" style={{ background: 'var(--titan-bg-base)' }}>
        <AppRouter />
      </div>
    </ThemeProvider>
  );
}
