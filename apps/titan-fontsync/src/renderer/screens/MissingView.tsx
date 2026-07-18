// ─────────────────────────────────────────────────────────────────────────────
// Titan FontSync — Missing Fonts View
// ─────────────────────────────────────────────────────────────────────────────
import React, { useState } from 'react';
import { useFontSyncStore } from '../store/fontsync-store.js';
import type { MissingFont } from '../../shared/types.js';

export function MissingView() {
  const { missingFonts, setMissingFonts } = useFontSyncStore();
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [selectedMissing, setSelectedMissing] = useState<MissingFont | null>(null);

  const handleAnalyzeJob = async () => {
    // In production, would use dialog.showOpenDialog
    // For now, trigger analysis and refresh
    setIsAnalyzing(true);
    try {
      const lib = await window.fontsync.font.getLibrary();
      setMissingFonts(lib.missingFonts);
    } catch (e) {
      console.error('Analysis failed:', e);
    }
    setIsAnalyzing(false);
  };

  const handleFindSubstitutes = async (family: string) => {
    const result = await window.fontsync.font.findSubstitutes(family);
    return result.substitutes;
  };

  const handleApplySubstitute = async (missing: MissingFont, substitutePath: string) => {
    const result = await window.fontsync.font.activate(substitutePath);
    if ('activationId' in result) {
      console.log('Substitute activated:', result.activationId);
    }
  };

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <div>
          <h2 style={styles.title}>Missing Fonts</h2>
          <p style={styles.subtitle}>Fonts referenced in jobs but not found on this system</p>
        </div>
        <button onClick={handleAnalyzeJob} disabled={isAnalyzing} style={styles.analyzeBtn}>
          {isAnalyzing ? 'Analyzing...' : 'Analyze Job File'}
        </button>
      </div>

      <div style={styles.list}>
        {missingFonts.length === 0 ? (
          <div style={styles.emptyState}>
            <p style={styles.emptyIcon}>✓</p>
            <p style={styles.emptyText}>No missing fonts</p>
            <p style={styles.emptyHint}>All fonts referenced in your jobs are available on this system</p>
          </div>
        ) : (
          missingFonts.map((missing, i) => (
            <div
              key={`${missing.family}-${i}`}
              onClick={() => setSelectedMissing(missing)}
              style={{
                ...styles.card,
                ...(selectedMissing?.family === missing.family && selectedMissing?.style === missing.style
                  ? styles.cardSelected : {}),
              }}
            >
              <div style={styles.cardHeader}>
                <div style={styles.cardFamily}>{missing.family}</div>
                <div style={styles.cardMeta}>
                  {missing.style} · Weight {missing.weight} · from {missing.sourceJob}
                </div>
              </div>

              {missing.substitutes.length > 0 ? (
                <div style={styles.substitutes}>
                  <span style={styles.subLabel}>{missing.substitutes.length} substitute(s) found:</span>
                  {missing.substitutes.map((sub, j) => (
                    <div key={j} style={styles.subItem}>
                      <span style={styles.subName}>{sub.family} {sub.style}</span>
                      <button
                        onClick={e => {
                          e.stopPropagation();
                          handleApplySubstitute(missing, sub.filePath);
                        }}
                        style={styles.applyBtn}
                      >
                        Use This
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={styles.noSubstitutes}>
                  <span style={styles.noSubText}>No substitutes found</span>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {selectedMissing && (
        <div style={styles.detailPanel}>
          <h3 style={styles.detailTitle}>{selectedMissing.family} {selectedMissing.style}</h3>
          <div style={styles.detailGrid}>
            <div style={styles.detailItem}>
              <span style={styles.detailLabel}>Weight</span>
              <span style={styles.detailValue}>{selectedMissing.weight}</span>
            </div>
            <div style={styles.detailItem}>
              <span style={styles.detailLabel}>Source Job</span>
              <span style={styles.detailValue}>{selectedMissing.sourceJob}</span>
            </div>
            <div style={styles.detailItem}>
              <span style={styles.detailLabel}>Substitutes</span>
              <span style={styles.detailValue}>{selectedMissing.substitutes.length}</span>
            </div>
          </div>
        </div>
      )}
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
  analyzeBtn: {
    padding: '8px 16px', border: 'none', borderRadius: 6,
    backgroundColor: '#6C63FF', color: '#FFF', fontSize: 12, fontWeight: 600, cursor: 'pointer',
  },
  list: { flex: 1, overflow: 'auto', padding: '0 24px' },
  emptyState: { textAlign: 'center', paddingTop: 80 },
  emptyIcon: { fontSize: 48, color: '#4CAF50', margin: 0 },
  emptyText: { fontSize: 16, color: '#555', marginTop: 16 },
  emptyHint: { fontSize: 12, color: '#444', marginTop: 8 },
  card: {
    padding: '14px 16px', border: '1px solid #1E1E3A', borderRadius: 8,
    marginBottom: 8, cursor: 'pointer', transition: 'all 0.12s',
  },
  cardSelected: { borderColor: '#6C63FF', backgroundColor: 'rgba(108, 99, 255, 0.08)' },
  cardHeader: {},
  cardFamily: { fontSize: 14, fontWeight: 600, color: '#E0E0E0' },
  cardMeta: { fontSize: 11, color: '#666', marginTop: 4 },
  substitutes: { marginTop: 10, paddingTop: 8, borderTop: '1px solid #1E1E3A' },
  subLabel: { fontSize: 11, color: '#FF9800', fontWeight: 600 },
  subItem: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    padding: '6px 0',
  },
  subName: { fontSize: 12, color: '#AAA' },
  applyBtn: {
    padding: '3px 8px', border: '1px solid #2A4A2A', borderRadius: 4,
    backgroundColor: 'transparent', color: '#4CAF50', fontSize: 11, cursor: 'pointer',
  },
  noSubstitutes: { marginTop: 8, padding: '6px 0' },
  noSubText: { fontSize: 11, color: '#555', fontStyle: 'italic' },
  detailPanel: {
    borderTop: '1px solid #1E1E3A', padding: '16px 24px', backgroundColor: '#12122A',
  },
  detailTitle: { fontSize: 16, fontWeight: 600, margin: 0, color: '#FFF' },
  detailGrid: { display: 'flex', gap: 24, marginTop: 12 },
  detailItem: { display: 'flex', flexDirection: 'column', gap: 2 },
  detailLabel: { fontSize: 10, color: '#555', textTransform: 'uppercase', letterSpacing: 0.5 },
  detailValue: { fontSize: 13, color: '#CCC' },
};
