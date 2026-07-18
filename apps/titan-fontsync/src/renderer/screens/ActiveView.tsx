// ─────────────────────────────────────────────────────────────────────────────
// Titan FontSync — Active Fonts View
// ─────────────────────────────────────────────────────────────────────────────
import React from 'react';
import { useFontSyncStore } from '../store/fontsync-store.js';

export function ActiveView() {
  const { activeFonts, setActiveFonts } = useFontSyncStore();

  const handleRefresh = async () => {
    const result = await window.fontsync.font.listActive();
    setActiveFonts(result.fonts);
  };

  const handleDeactivate = async (activationId: string) => {
    const result = await window.fontsync.font.deactivate(activationId);
    if (result.success) {
      const updated = activeFonts.filter(f => f.activationId !== activationId);
      setActiveFonts(updated);
    }
  };

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <div>
          <h2 style={styles.title}>Active Fonts</h2>
          <p style={styles.subtitle}>Fonts currently activated for network use</p>
        </div>
        <button onClick={handleRefresh} style={styles.refreshBtn}>Refresh</button>
      </div>

      <div style={styles.list}>
        {activeFonts.length === 0 ? (
          <div style={styles.emptyState}>
            <p style={styles.emptyIcon}>⚡</p>
            <p style={styles.emptyText}>No active fonts</p>
            <p style={styles.emptyHint}>Activate fonts from the Library to make them available network-wide</p>
          </div>
        ) : (
          activeFonts.map(font => (
            <div key={font.activationId} style={styles.card}>
              <div style={styles.cardInfo}>
                <div style={styles.cardPath}>{font.fontPath.split(/[/\\]/).pop()}</div>
                <div style={styles.cardMeta}>
                  <span style={styles.cardPathFull}>{font.fontPath}</span>
                  <span style={styles.cardDate}>Activated: {new Date(font.activatedAt).toLocaleDateString()}</span>
                </div>
              </div>
              <button
                onClick={() => handleDeactivate(font.activationId)}
                style={styles.deactivateBtn}
              >
                Deactivate
              </button>
            </div>
          ))
        )}
      </div>

      <div style={styles.footer}>
        <span style={styles.footerText}>
          {activeFonts.length} font{activeFonts.length !== 1 ? 's' : ''} active
        </span>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: { display: 'flex', flexDirection: 'column', height: '100%' },
  header: {
    display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between',
    padding: '20px 24px 12px',
  },
  title: { fontSize: 20, fontWeight: 700, margin: 0, color: '#FFF' },
  subtitle: { fontSize: 12, color: '#666', marginTop: 4 },
  refreshBtn: {
    padding: '6px 14px', border: '1px solid #2A2A4A', borderRadius: 6,
    backgroundColor: 'transparent', color: '#AAA', fontSize: 12, cursor: 'pointer',
  },
  list: { flex: 1, overflow: 'auto', padding: '0 24px' },
  emptyState: { textAlign: 'center', paddingTop: 80 },
  emptyIcon: { fontSize: 48, margin: 0 },
  emptyText: { fontSize: 16, color: '#555', marginTop: 16 },
  emptyHint: { fontSize: 12, color: '#444', marginTop: 8 },
  card: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    padding: '12px 16px', border: '1px solid #1E1E3A', borderRadius: 8,
    marginBottom: 6, backgroundColor: '#12122A',
  },
  cardInfo: { flex: 1, minWidth: 0 },
  cardPath: { fontSize: 13, fontWeight: 600, color: '#E0E0E0' },
  cardMeta: { display: 'flex', gap: 12, marginTop: 4 },
  cardPathFull: { fontSize: 11, color: '#555', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 400 },
  cardDate: { fontSize: 11, color: '#555' },
  deactivateBtn: {
    padding: '4px 10px', border: '1px solid #3A2020', borderRadius: 4,
    backgroundColor: 'transparent', color: '#FF6B6B', fontSize: 11, cursor: 'pointer',
  },
  footer: { padding: '12px 24px', borderTop: '1px solid #1E1E3A' },
  footerText: { fontSize: 11, color: '#555' },
};
