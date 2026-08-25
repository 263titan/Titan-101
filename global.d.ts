declare module '*.css';

interface ImportMeta {
  hot?: {
    dispose(cb: () => void): void;
    accept(cb?: () => void): void;
  };
}

type TitanFontFormat = 'ttf' | 'otf' | 'woff' | 'woff2' | 'ttc';

interface TitanFontSummary {
  family: string;
  styleName: string;
  fontWeight?: number;
  format: TitanFontFormat;
  absolutePath: string;
  glyphs?: number;
  unitsPerEm?: number;
  metadataParsed: boolean;
}

interface Window {
  titanFonts?: {
    list: () => Promise<TitanFontSummary[]>;
    parse: (absolutePath: string) => Promise<TitanFontSummary | { error: string }>;
  };
}
