// ─────────────────────────────────────────────────────────────────────────────
// Titan FontSync — Cloud Sync View
// ─────────────────────────────────────────────────────────────────────────────
import React, { useEffect, useState } from 'react';
import { useFontSyncStore } from '../store/fontsync-store.js';

interface SyncConfig {
  cloudEndpoint: string;
  teamId: string;
  syncIntervalMs: number;
  autoSync: boolean;
}

export function SyncView() {
  const {
    syncEnabled, setSyncEnabled, lastSyncAt, setLastSyncAt,
    syncStatus, setSyncStatus, syncError, fonts,
  } = useFontSyncStore();

  const [config, setConfig] = useState<SyncConfig>({
    cloudEndpoint: 'https://api.titan-suite.com/sync/fonts',
    teamId: '',
    syncIntervalMs: 30_000,
    autoSync: true,
  });
  const [isConfigLoaded, setIsConfigLoaded] = useState(false);

  useEffect(() => {
    async function loadConfig() {
      try {
        const cfg = await window.fontsync.sync.getConfig();
        setConfig(cfg);
        setSyncEnabled(cfg.autoSync);
      } catch (e) {
        console.error('Failed to load sync config:', e);
      }
      setIsConfigLoaded(true);
    }
    loadConfig();
  }, []);

  const handleSaveConfig = async () => {
    const updated = await window.fontsync.sync.setConfig(config);
    setConfig(updated);
    setSyncEnabled(updated.autoSync);
  };

  const handlePush = async () => {
    setSyncStatus('syncing');
    try {
      const result = await window.fontsync.sync.pushFonts();
      if (result.error) {
        setSyncStatus('error', result.error);
      } else {
        setSyncStatus('idle');
        const now = new Date().toISOString();
        setLastSyncAt(now);
      }
    } catch (e) {
      setSyncStatus('error', e instanceof Error ? e.message : String(e));
    }
  };

  const handlePull = async () => {
    setSyncStatus('syncing');
    try {
      const result = await window.fontsync.sync.pullFonts();
      if (result.error) {
        setSyncStatus('error', result.error);
      } else {
        setSyncStatus('idle');
        const now = new Date().toISOString();
        setLastSyncAt(now);
      }
    } catch (e) {
      setSyncStatus('error', e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <div>
          <h2 style={styles.title}>Cloud Sync</h2>
          <p style={styles.subtitle}>Sync your font library across team workstations</p>
        </div>
      </div>

      {/* Status banner */}
      <div style={{
        ...styles.statusBanner,
        ...(syncStatus === 'syncing' ? styles.statusSyncing :
          syncStatus === 'error' ? styles.statusError : styles.statusIdle),
      }}>
        <div style={styles.statusIndicator}>
          {syncStatus === 'syncing' ? '⟳' : syncStatus === 'error' ? '✕' : '●'}
        </div>
        <div>
          <div style={styles.statusText}>
            {syncStatus === 'syncing' ? 'Syncing...' :
              syncStatus === 'error' ? `Sync failed: ${syncError}` :
                lastSyncAt ? `Last synced: ${new Date(lastSyncAt).toLocaleString()}` :
                  'Not yet synced'}
          </div>
        </div>
      </div>

      {/* Sync actions */}
      <div style={styles.actions}>
        <button
          onClick={handlePush}
          disabled={syncStatus === 'syncing'}
          style={styles.actionBtn}
        >
          {syncStatus === 'syncing' ? 'Syncing...' : 'Push to Cloud'}
        </button>
        <button
          onClick={handlePull}
          disabled={syncStatus === 'syncing'}
          style={styles.actionBtn}
        >
          {syncStatus === 'syncing' ? 'Syncing...' : 'Pull from Cloud'}
        </button>
      </div>

      {/* Stats */}
      <div style={styles.stats}>
        <div style={styles.statCard}>
          <div style={styles.statValue}>{fonts.length}</div>
          <div style={styles.statLabel}>Fonts in Library</div>
        </div>
        <div style={styles.statCard}>
          <div style={styles.statValue}>{syncEnabled ? 'On' : 'Off'}</div>
          <div style={styles.statLabel}>Auto Sync</div>
        </div>
        <div style={styles.statCard}>
          <div style={styles.statValue}>{config.teamId ? 'Connected' : 'Not Set'}</div>
          <div style={styles.statLabel}>Team</div>
        </div>
      </div>

      {/* Config */}
      <div style={styles.configSection}>
        <h3 style={styles.sectionTitle}>Configuration</h3>

        <div style={styles.formGroup}>
          <label style={styles.label}>Cloud Endpoint</label>
          <input
            type="text"
            value={config.cloudEndpoint}
            onChange={e => setConfig({ ...config, cloudEndpoint: e.target.value })}
            style={styles.input}
          />
        </div>

        <div style={styles.formGroup}>
          <label style={styles.label}>Team ID</label>
          <input
            type="text"
            value={config.teamId}
            onChange={e => setConfig({ ...config, teamId: e.target.value })}
            placeholder="Enter your team ID"
            style={styles.input}
          />
        </div>

        <div style={styles.formGroup}>
          <label style={styles.label}>Sync Interval (ms)</label>
          <input
            type="number"
            value={config.syncIntervalMs}
            onChange={e => setConfig({ ...config, syncIntervalMs: Number(e.target.value) })}
            style={styles.input}
          />
        </div>

        <div style={styles.formGroup}>
          <label style={styles.checkboxLabel}>
            <input
              type="checkbox"
              checked={config.autoSync}
              onChange={e => setConfig({ ...config, autoSync: e.target.checked })}
            />
            Enable automatic sync
          </label>
        </div>

        <button onClick={handleSaveConfig} style={styles.saveBtn}>Save Configuration</button>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: { display: 'flex', flexDirection: 'column', height: '100%', overflow: 'auto' },
  header: { padding: '20px 24px 8px' },
  title: { fontSize: 20, fontWeight: 700, margin: 0, color: '#FFF' },
  subtitle: { fontSize: 12, color: '#666', marginTop: 4 },
  statusBanner: {
    display: 'flex', alignItems: 'center', gap: 12, margin: '12px 24px',
    padding: '12px 16px', borderRadius: 8,
  },
  statusIdle: { backgroundColor: 'rgba(76, 175, 80, 0.1)', border: '1px solid #2A4A2A' },
  statusSyncing: { backgroundColor: 'rgba(108, 99, 255, 0.1)', border: '1px solid #3A3A6A' },
  statusError: { backgroundColor: 'rgba(255, 68, 68, 0.1)', border: '1px solid #4A2020' },
  statusIndicator: { fontSize: 16 },
  statusText: { fontSize: 13, color: '#CCC' },
  actions: { display: 'flex', gap: 8, padding: '0 24px 16px' },
  actionBtn: {
    padding: '10px 20px', border: 'none', borderRadius: 6,
    backgroundColor: '#6C63FF', color: '#FFF', fontSize: 13, fontWeight: 600, cursor: 'pointer',
  },
  stats: { display: 'flex', gap: 12, padding: '0 24px 20px' },
  statCard: {
    flex: 1, padding: '14px 16px', border: '1px solid #1E1E3A', borderRadius: 8,
    backgroundColor: '#12122A',
  },
  statValue: { fontSize: 18, fontWeight: 700, color: '#FFF' },
  statLabel: { fontSize: 11, color: '#666', marginTop: 4 },
  configSection: { padding: '0 24px 24px' },
  sectionTitle: { fontSize: 14, fontWeight: 600, color: '#FFF', margin: '0 0 12px' },
  formGroup: { marginBottom: 12 },
  label: { display: 'block', fontSize: 11, color: '#666', marginBottom: 4, textTransform: 'uppercase' },
  input: {
    width: '100%', padding: '8px 12px', border: '1px solid #2A2A4A', borderRadius: 6,
    backgroundColor: '#1A1A30', color: '#E0E0E0', fontSize: 13, outline: 'none',
    boxSizing: 'border-box',
  },
  checkboxLabel: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#CCC', cursor: 'pointer' },
  saveBtn: {
    marginTop: 8, padding: '8px 16px', border: 'none', borderRadius: 6,
    backgroundColor: '#2A2A4A', color: '#E0E0E0', fontSize: 12, cursor: 'pointer',
  },
};
