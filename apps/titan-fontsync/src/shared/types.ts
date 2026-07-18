// ─────────────────────────────────────────────────────────────────────────────
// Titan FontSync — Shared Types
// ─────────────────────────────────────────────────────────────────────────────

export interface FontMeta {
  family: string;
  style: string;
  weight: number;
  format: string;
  filePath: string;
  checksum: string;
}

export interface ActiveFont {
  activationId: string;
  fontPath: string;
  activatedAt: string;
}

export interface MissingFont {
  family: string;
  style: string;
  weight: number;
  substitutes: Array<{ family: string; style: string; weight: number; filePath: string }>;
  sourceJob: string;
}

export type NavView = 'library' | 'active' | 'missing' | 'sync';

export const FONT_FORMATS = ['otf', 'ttf', 'woff2', 'type1'] as const;

export const FONT_WEIGHTS: Record<number, string> = {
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

export function formatWeight(w: number): string {
  return FONT_WEIGHTS[w] ?? String(w);
}
