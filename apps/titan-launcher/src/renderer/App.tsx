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

  useEffect(() => { void checkAuth(); }, [checkAuth]);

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

export default function App() {
  return (
    <ThemeProvider defaultTheme="dark" storageKey="titan-theme">
      <div className="h-screen w-screen overflow-hidden" style={{ background: 'var(--titan-bg-base)' }}>
        <AppRouter />
      </div>
    </ThemeProvider>
  );
}
