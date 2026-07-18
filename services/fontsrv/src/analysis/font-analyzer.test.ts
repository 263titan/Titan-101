// Copyright (c) 2025. Cognizyn — Titan Production Suite. MIT License.
import { FontAnalyzer } from './font-analyzer';

describe('FontAnalyzer', () => {
  let analyzer: FontAnalyzer;

  beforeEach(() => {
    analyzer = new FontAnalyzer();
  });

  describe('analyzeJobFonts', () => {
    it('returns a JobFontAnalysis structure', () => {
      const result = analyzer.analyzeJobFonts('/path/to/job.prn');
      expect(result).toHaveProperty('fonts');
      expect(result).toHaveProperty('missingFonts');
      expect(result).toHaveProperty('substituteSuggestions');
      expect(Array.isArray(result.fonts)).toBe(true);
      expect(Array.isArray(result.missingFonts)).toBe(true);
      expect(Array.isArray(result.substituteSuggestions)).toBe(true);
    });

    it('returns empty arrays for stub implementation', () => {
      const result = analyzer.analyzeJobFonts('/any/file');
      expect(result.fonts).toHaveLength(0);
      expect(result.missingFonts).toHaveLength(0);
    });
  });

  describe('compareFontMetrics', () => {
    it('returns a FontComparison structure', () => {
      const result = analyzer.compareFontMetrics('FontA.ttf', 'FontB.ttf');
      expect(result).toHaveProperty('similarity');
      expect(result).toHaveProperty('glyphCoverage');
      expect(typeof result.similarity).toBe('number');
      expect(typeof result.glyphCoverage).toBe('number');
    });

    it('returns zero values for stub implementation', () => {
      const result = analyzer.compareFontMetrics('A', 'B');
      expect(result.similarity).toBe(0);
      expect(result.glyphCoverage).toBe(0);
    });
  });
});
