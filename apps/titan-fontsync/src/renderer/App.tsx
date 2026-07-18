// ─────────────────────────────────────────────────────────────────────────────
// Titan FontSync — Root App
// ─────────────────────────────────────────────────────────────────────────────
import React, { useEffect, useState } from 'react';
import { useFontSyncStore } from './store/fontsync-store.js';
import { LibraryView } from './screens/LibraryView.js';
import { ActiveView } from './screens/ActiveView.js';
import { MissingView } from './screens/MissingView.js';
import { SyncView } from './screens/SyncView.js';
import type { NavView } from '../shared/types.js';

const NAV_ITEMS: { id: NavView; label: string; icon: string }[] = [
  { id: 'library', label: 'Font Library', icon: 'Aa' },
  { id: 'active', label: 'Active Fonts', icon: '⚡' },
  { id: 'missing', label: 'Missing', icon: '⚠' },
  { id: 'sync', label: 'Cloud Sync', icon: '☁' },
];

export default function App() {
  const [isLoaded, setIsLoaded] = useState(false);
  const {
    currentView, setCurrentView,
    setFonts, setActiveFonts, setMissingFonts, setSystemInfo,
    setSyncEnabled, setLastSyncAt, fonts, isScanning, setIsScanning,
  } = useFontSyncStore();

  // Initialize on mount
  useEffect(() => {
    async function init() {
      try {
        const [libResult, syncStatus, sysInfo] = await Promise.all([
          window.fontsync.font.getLibrary(),
          window.fontsync.sync.getStatus(),
          window.fontsync.system.getInfo(),
        ]);

        setFonts(libResult.fonts);
        setMissingFonts(libResult.missingFonts);
        setSyncEnabled(syncStatus.cloudSyncEnabled);
        setLastSyncAt(syncStatus.lastSyncAt);
        setSystemInfo(sysInfo);

        const activeResult = await window.fontsync.font.listActive();
        setActiveFonts(activeResult.fonts);
      } catch (e) {
        console.error('FontSync init failed:', e);
      }
      setIsLoaded(true);
    }
    init();
  }, []);

  const handleScanSystem = async () => {
    setIsScanning(true);
    try {
      const result = await window.fontsync.font.scanSystem();
      setFonts(result.fonts);
    } catch (e) {
      console.error('Scan failed:', e);
    }
    setIsScanning(false);
  };

  const handleImport = async () => {
    const result = await window.fontsync.font.import();
    if (result.imported > 0) {
      const lib = await window.fontsync.font.getLibrary();
      setFonts(lib.fonts);
    }
  };

  if (!isLoaded) {
    return (
      <div style={styles.loadingContainer}>
        <div style={styles.loadingSpinner} />
        <p style={styles.loadingText}>Loading FontSync...</p>
      </div>
    );
  }

  return (
    <div style={styles.root}>
      {/* Sidebar */}
      <aside style={styles.sidebar}>
        <div style={styles.sidebarHeader}>
          <h1 style={styles.logo}>FontSync</h1>
          <span style={styles.versionBadge}>v0.1.0</span>
        </div>

        <nav style={styles.nav}>
          {NAV_ITEMS.map(item => (
            <button
              key={item.id}
              onClick={() => setCurrentView(item.id)}
              style={{
                ...styles.navItem,
                ...(currentView === item.id ? styles.navItemActive : {}),
              }}
            >
              <span style={styles.navIcon}>{item.icon}</span>
              {item.label}
              {item.id === 'missing' && (
                <span style={styles.badge}>{fonts.length > 0 ? '!' : ''}</span>
              )}
            </button>
          ))}
        </nav>

        <div style={styles.sidebarActions}>
          <button
            onClick={handleScanSystem}
            disabled={isScanning}
            style={styles.scanButton}
          >
            {isScanning ? 'Scanning...' : 'Scan System Fonts'}
          </button>
          <button onClick={handleImport} style={styles.importButton}>
            Import Fonts
          </button>
        </div>

        <div style={styles.sidebarFooter}>
          <span style={styles.footerText}>{fonts.length} fonts in library</span>
        </div>
      </aside>

      {/* Main content */}
      <main style={styles.main}>
        {currentView === 'library' && <LibraryView />}
        {currentView === 'active' && <ActiveView />}
        {currentView === 'missing' && <MissingView />}
        {currentView === 'sync' && <SyncView />}
      </main>
    </div>
  );
}

// ── Styles ───────────────────────────────────────────────────────────────────
const styles: Record<string, React.CSSProperties> = {
  root: {
    display: 'flex',
    height: '100vh',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    backgroundColor: '#0D0D1A',
    color: '#E0E0E0',
  },
  loadingContainer: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    height: '100vh',
    backgroundColor: '#0D0D1A',
    color: '#E0E0E0',
  },
  loadingSpinner: {
    width: 32,
    height: 32,
    border: '3px solid rgba(255,255,255,0.1)',
    borderTopColor: '#6C63FF',
    borderRadius: '50%',
    animation: 'spin 0.8s linear infinite',
  },
  loadingText: {
    marginTop: 16,
    fontSize: 14,
    color: '#888',
  },
  sidebar: {
    width: 220,
    backgroundColor: '#12122A',
    borderRight: '1px solid #1E1E3A',
    display: 'flex',
    flexDirection: 'column',
    flexShrink: 0,
  },
  sidebarHeader: {
    padding: '20px 16px 12px',
    borderBottom: '1px solid #1E1E3A',
  },
  logo: {
    fontSize: 18,
    fontWeight: 700,
    margin: 0,
    color: '#FFFFFF',
  },
  versionBadge: {
    fontSize: 11,
    color: '#6C63FF',
    marginTop: 4,
    display: 'block',
  },
  nav: {
    flex: 1,
    padding: '8px 8px',
    display: 'flex',
    flexDirection: 'column',
    gap: 2,
  },
  navItem: {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    padding: '10px 12px',
    border: 'none',
    borderRadius: 6,
    backgroundColor: 'transparent',
    color: '#AAA',
    fontSize: 13,
    cursor: 'pointer',
    textAlign: 'left',
    transition: 'all 0.15s',
  },
  navItemActive: {
    backgroundColor: 'rgba(108, 99, 255, 0.15)',
    color: '#6C63FF',
    fontWeight: 600,
  },
  navIcon: {
    fontSize: 14,
    width: 20,
    textAlign: 'center',
  },
  badge: {
    marginLeft: 'auto',
    backgroundColor: '#FF4444',
    color: '#FFF',
    fontSize: 10,
    padding: '1px 6px',
    borderRadius: 8,
    fontWeight: 700,
  },
  sidebarActions: {
    padding: '12px 8px',
    borderTop: '1px solid #1E1E3A',
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
  },
  scanButton: {
    padding: '8px 12px',
    border: 'none',
    borderRadius: 6,
    backgroundColor: '#6C63FF',
    color: '#FFF',
    fontSize: 12,
    fontWeight: 600,
    cursor: 'pointer',
  },
  importButton: {
    padding: '8px 12px',
    border: '1px solid #2A2A4A',
    borderRadius: 6,
    backgroundColor: 'transparent',
    color: '#AAA',
    fontSize: 12,
    cursor: 'pointer',
  },
  sidebarFooter: {
    padding: '12px 16px',
    borderTop: '1px solid #1E1E3A',
  },
  footerText: {
    fontSize: 11,
    color: '#555',
  },
  main: {
    flex: 1,
    overflow: 'auto',
    padding: 0,
  },
};
