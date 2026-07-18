import { createLogger } from '@titan/common';
import type { FontFormat } from '@titan/common';
import type { FontReference } from './missing-font-detector.js';

const log = createLogger('font-authority/substitute-finder');

export interface SubstituteMatch {
  font: FontReference;
  score: number;
  reasons: string[];
}

export interface SubstituteOptions {
  maxResults?: number;
  minScore?: number;
  format?: FontFormat;
}

const WEIGHT_NAMES: Record<number, string> = {
  100: 'Thin',
  200: 'ExtraLight',
  300: 'Light',
  400: 'Regular',
  500: 'Medium',
  600: 'SemiBold',
  700: 'Bold',
  800: 'ExtraBold',
  900: 'Black',
};

export class SubstituteFinder {
  findSubstitute(
    targetFont: FontReference,
    availableFonts: FontReference[],
    options: SubstituteOptions = {},
  ): SubstituteMatch[] {
    const { maxResults = 5, minScore = 0, format } = options;

    const matches: SubstituteMatch[] = [];

    for (const font of availableFonts) {
      const result = this.scoreSimilarity(targetFont, font, format);
      if (result.score >= minScore) {
        matches.push(result);
      }
    }

    matches.sort((a, b) => b.score - a.score);

    log.debug('Substitute search complete', {
      target: targetFont.family,
      candidates: availableFonts.length,
      matches: matches.length,
    });

    return matches.slice(0, maxResults);
  }

  scoreSimilarity(
    fontA: FontReference,
    fontB: FontReference,
    format?: FontFormat,
  ): SubstituteMatch {
    let score = 0;
    const reasons: string[] = [];
    const maxScore = 100;

    const familyASimple = this.simplifyFamily(fontA.family);
    const familyBSimple = this.simplifyFamily(fontB.family);

    if (familyASimple === familyBSimple) {
      score += 100;
      reasons.push('Same font family');
    } else {
      const dist = this.levenshteinDistance(familyASimple, familyBSimple);
      const maxLen = Math.max(familyASimple.length, familyBSimple.length);
      const familyScore = maxLen > 0 ? Math.round((1 - dist / maxLen) * 80) : 0;
      score += familyScore;
      if (familyScore > 50) {
        reasons.push(`Similar family name (score: ${familyScore})`);
      }
    }

    if (fontA.style.toLowerCase() === fontB.style.toLowerCase()) {
      score += 10;
      reasons.push('Same font style');
    }

    const weightDiff = Math.abs(fontA.weight - fontB.weight);
    const weightPenalty = Math.round(weightDiff / 10);
    score -= weightPenalty;
    if (weightDiff === 0) {
      reasons.push('Exact weight match');
    } else if (weightDiff <= 100) {
      reasons.push(`Close weight (${WEIGHT_NAMES[fontA.weight] ?? fontA.weight} vs ${WEIGHT_NAMES[fontB.weight] ?? fontB.weight})`);
    }

    if (format !== undefined) {
      const formatScore = this.getFormatScore(fontA, fontB, format);
      score += formatScore;
      if (formatScore > 0) {
        reasons.push('Preferred format match');
      }
    }

    const clampedScore = Math.max(0, Math.min(maxScore, score));

    return { font: fontB, score: clampedScore, reasons };
  }

  private getFormatScore(fontA: FontReference, fontB: FontReference, preferredFormat: FontFormat): number {
    const formatA = this.guessFormat(fontA);
    const formatB = this.guessFormat(fontB);

    if (formatA === preferredFormat && formatB === preferredFormat) return 5;
    if (formatB === preferredFormat) return 5;
    return 0;
  }

  private guessFormat(font: FontReference): FontFormat {
    const family = font.family.toLowerCase();
    if (family.includes('variable')) return 'otf';
    return 'ttf';
  }

  private simplifyFamily(family: string): string {
    return family
      .toLowerCase()
      .replace(/[\s-]/g, '')
      .replace(/regular|bold|italic|light|medium|black|thin|condensed|extended/g, '')
      .trim();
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
