// ─────────────────────────────────────────────────────────────────────────────
// Titan FontSync — Library View (font browser with search & filtering)
// ─────────────────────────────────────────────────────────────────────────────
import React, { useState } from 'react';
import { useFontSyncStore } from '../store/fontsync-store.js';
import type { FontMeta } from '../../shared/types.js';
import { formatWeight, FONT_FORMATS } from '../../shared/types.js';

export function LibraryView() {
  const { filteredFonts, searchQuery, setSearchQuery, filterFormat, setFilterFormat, setSelectedFont, selectedFont } = useFontSyncStore();
  const [sortBy, setSortBy] = useState<'family' | 'format' | 'weight'>('family');

  const fonts = filteredFonts();
  const sorted = [...fonts].sort((a, b) => {
    if (sortBy === 'family') return a.family.localeCompare(b.family);
    if (sortBy === 'format') return a.format.localeCompare(b.format);
    return a.weight - b.weight;
  });

  const handleActivate = async (font: FontMeta) => {
    const result = await window.fontsync.font.activate(font.filePath);
    if ('activationId' in result) {
      console.warn('Activated:', result.activationId);
    }
  };

  return (
    <div style={styles.container}>
      {/* Header */}
      <div style={styles.header}>
        <h2 style={styles.title}>Font Library</h2>
        <span style={styles.count}>{fonts.length} fonts</span>
      </div>

      {/* Search & filters */}
      <div style={styles.toolbar}>
        <input
          type="text"
          placeholder="Search fonts..."
          value={searchQuery}
          onChange={e => setSearchQuery(e.target.value)}
          style={styles.searchInput}
        />

        <div style={styles.filterRow}>
          <select
            value={filterFormat ?? ''}
            onChange={e => setFilterFormat(e.target.value || null)}
            style={styles.select}
          >
            <option value="">All formats</option>
            {FONT_FORMATS.map(f => (
              <option key={f} value={f}>.{f}</option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={e => setSortBy(e.target.value as 'family' | 'format' | 'weight')}
            style={styles.select}
          >
            <option value="family">Sort by Family</option>
            <option value="format">Sort by Format</option>
            <option value="weight">Sort by Weight</option>
          </select>
        </div>
      </div>

      {/* Font list */}
      <div style={styles.fontList}>
        {sorted.length === 0 ? (
          <div style={styles.emptyState}>
            <p style={styles.emptyIcon}>Aa</p>
            <p style={styles.emptyText}>No fonts found</p>
            <p style={styles.emptyHint}>Click "Scan System Fonts" or "Import Fonts" to get started</p>
          </div>
        ) : (
          sorted.map((font, i) => (
            <div
              key={`${font.filePath}-${i}`}
              onClick={() => setSelectedFont(font)}
              style={{
                ...styles.fontCard,
                ...(selectedFont?.filePath === font.filePath ? styles.fontCardSelected : {}),
              }}
            >
              <div style={styles.fontPreview}>
                <span style={styles.fontPreviewText}>Ag</span>
              </div>
              <div style={styles.fontInfo}>
                <div style={styles.fontFamily}>{font.family}</div>
                <div style={styles.fontMeta}>
                  {font.style} · {formatWeight(font.weight)} · .{font.format}
                </div>
              </div>
              <button
                onClick={e => { e.stopPropagation(); handleActivate(font); }}
                style={styles.activateBtn}
              >
                Activate
              </button>
            </div>
          ))
        )}
      </div>

      {/* Detail panel */}
      {selectedFont && (
        <div style={styles.detailPanel}>
          <h3 style={styles.detailTitle}>{selectedFont.family}</h3>
          <div style={styles.detailGrid}>
            <div style={styles.detailItem}>
              <span style={styles.detailLabel}>Style</span>
              <span style={styles.detailValue}>{selectedFont.style}</span>
            </div>
            <div style={styles.detailItem}>
              <span style={styles.detailLabel}>Weight</span>
              <span style={styles.detailValue}>{formatWeight(selectedFont.weight)}</span>
            </div>
            <div style={styles.detailItem}>
              <span style={styles.detailLabel}>Format</span>
              <span style={styles.detailValue}>.{selectedFont.format}</span>
            </div>
            <div style={styles.detailItem}>
              <span style={styles.detailLabel}>Path</span>
              <span style={styles.detailValueSmall}>{selectedFont.filePath}</span>
            </div>
            <div style={styles.detailItem}>
              <span style={styles.detailLabel}>Checksum</span>
              <span style={styles.detailValueSmall}>{selectedFont.checksum.slice(0, 16)}...</span>
            </div>
          </div>
          <button onClick={() => handleActivate(selectedFont)} style={styles.detailActivateBtn}>
            Activate Font
          </button>
        </div>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: { display: 'flex', flexDirection: 'column', height: '100%' },
  header: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '20px 24px 8px' },
  title: { fontSize: 20, fontWeight: 700, margin: 0, color: '#FFF' },
  count: { fontSize: 12, color: '#666' },
  toolbar: { padding: '8px 24px 12px', display: 'flex', flexDirection: 'column', gap: 8 },
  searchInput: {
    width: '100%', padding: '10px 14px', border: '1px solid #2A2A4A',
    borderRadius: 6, backgroundColor: '#1A1A30', color: '#E0E0E0', fontSize: 13,
    outline: 'none', boxSizing: 'border-box',
  },
  filterRow: { display: 'flex', gap: 8 },
  select: {
    padding: '6px 10px', border: '1px solid #2A2A4A', borderRadius: 6,
    backgroundColor: '#1A1A30', color: '#AAA', fontSize: 12,
  },
  fontList: { flex: 1, overflow: 'auto', padding: '0 24px 24px' },
  emptyState: { textAlign: 'center', paddingTop: 80 },
  emptyIcon: { fontSize: 48, color: '#333', margin: 0 },
  emptyText: { fontSize: 16, color: '#555', marginTop: 16 },
  emptyHint: { fontSize: 12, color: '#444', marginTop: 8 },
  fontCard: {
    display: 'flex', alignItems: 'center', gap: 14, padding: '10px 14px',
    border: '1px solid transparent', borderRadius: 8, cursor: 'pointer',
    transition: 'all 0.12s', marginBottom: 4,
  },
  fontCardSelected: {
    backgroundColor: 'rgba(108, 99, 255, 0.1)',
    borderColor: '#6C63FF',
  },
  fontPreview: {
    width: 44, height: 44, borderRadius: 8, backgroundColor: '#1A1A30',
    display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  fontPreviewText: { fontSize: 20, fontWeight: 700, color: '#888' },
  fontInfo: { flex: 1, minWidth: 0 },
  fontFamily: { fontSize: 13, fontWeight: 600, color: '#E0E0E0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' },
  fontMeta: { fontSize: 11, color: '#666', marginTop: 2 },
  activateBtn: {
    padding: '4px 10px', border: '1px solid #2A2A4A', borderRadius: 4,
    backgroundColor: 'transparent', color: '#6C63FF', fontSize: 11, cursor: 'pointer',
  },
  detailPanel: {
    borderTop: '1px solid #1E1E3A', padding: '16px 24px', backgroundColor: '#12122A',
  },
  detailTitle: { fontSize: 16, fontWeight: 600, margin: 0, color: '#FFF' },
  detailGrid: { display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, marginTop: 12 },
  detailItem: { display: 'flex', flexDirection: 'column', gap: 2 },
  detailLabel: { fontSize: 10, color: '#555', textTransform: 'uppercase', letterSpacing: 0.5 },
  detailValue: { fontSize: 13, color: '#CCC' },
  detailValueSmall: { fontSize: 11, color: '#777', wordBreak: 'break-all' },
  detailActivateBtn: {
    marginTop: 12, padding: '8px 16px', border: 'none', borderRadius: 6,
    backgroundColor: '#6C63FF', color: '#FFF', fontSize: 12, fontWeight: 600, cursor: 'pointer',
  },
};
