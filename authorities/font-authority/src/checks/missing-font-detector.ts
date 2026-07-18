import * as fs from 'fs/promises';
import { createLogger } from '@titan/common';

const log = createLogger('font-authority/missing-font-detector');

export interface FontReference {
  family: string;
  style: string;
  weight: number;
}

export interface MissingFontReport {
  missing: FontReference[];
  installed: FontReference[];
  substituteCandidates: Map<string, FontReference[]>;
}

export class MissingFontDetector {
  async detect(
    requiredFonts: FontReference[],
    installedFonts: FontReference[],
  ): Promise<MissingFontReport> {
    const installedFamilies = new Set(
      installedFonts.map((f) => f.family.toLowerCase()),
    );

    const missing: FontReference[] = [];
    const installed: FontReference[] = [];
    const substituteCandidates = new Map<string, FontReference[]>();

    for (const required of requiredFonts) {
      const key = required.family.toLowerCase();
      if (installedFamilies.has(key)) {
        installed.push(required);
      } else {
        missing.push(required);
        const candidates = this.findCandidates(required, installedFonts);
        if (candidates.length > 0) {
          substituteCandidates.set(required.family, candidates);
        }
      }
    }

    log.info('Missing font detection complete', {
      total: requiredFonts.length,
      missing: missing.length,
      installed: installed.length,
      candidatesFound: substituteCandidates.size,
    });

    return { missing, installed, substituteCandidates };
  }

  async parsePdfFonts(pdfPath: string): Promise<FontReference[]> {
    try {
      await fs.access(pdfPath);
    } catch {
      log.warn('PDF file not accessible', { path: pdfPath });
    }
    return [];
  }

  async parseAIFonts(aiPath: string): Promise<FontReference[]> {
    try {
      await fs.access(aiPath);
    } catch {
      log.warn('AI file not accessible', { path: aiPath });
    }
    return [];
  }

  private findCandidates(
    target: FontReference,
    installedFonts: FontReference[],
  ): FontReference[] {
    const targetLower = target.family.toLowerCase();

    return installedFonts
      .filter((f) => {
        const familyLower = f.family.toLowerCase();
        return (
          familyLower.includes(targetLower) ||
          targetLower.includes(familyLower) ||
          this.levenshteinDistance(familyLower, targetLower) <= 3
        );
      })
      .sort((a, b) => {
        const distA = this.levenshteinDistance(a.family.toLowerCase(), targetLower);
        const distB = this.levenshteinDistance(b.family.toLowerCase(), targetLower);
        return distA - distB;
      })
      .slice(0, 5);
  }

  private levenshteinDistance(a: string, b: string): number {
    if (a.length === 0) return b.length;
    if (b.length === 0) return a.length;

    const matrix: number[][] = [];

    for (let i = 0; i <= b.length; i++) {
      matrix[i] = [i];
    }
    for (let j = 0; j <= a.length; j++) {
      matrix[0]![j] = j;
    }

    for (let i = 1; i <= b.length; i++) {
      for (let j = 1; j <= a.length; j++) {
        const cost = b.charAt(i - 1) === a.charAt(j - 1) ? 0 : 1;
        matrix[i]![j] = Math.min(
          matrix[i - 1]![j]! + 1,
          matrix[i]![j - 1]! + 1,
          matrix[i - 1]![j - 1]! + cost,
        );
      }
    }

    return matrix[b.length]![a.length]!;
  }
}
