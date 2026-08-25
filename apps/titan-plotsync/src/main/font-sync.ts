// ─────────────────────────────────────────────────────────────────────────────
// PlotSync — FontSync Main-Process Bridge
// Whitelisted system-font discovery + lazy glyph metadata parsing.
// ─────────────────────────────────────────────────────────────────────────────
import { ipcMain } from 'electron';
import fs from 'fs';
import os from 'os';
import path from 'path';

export type FontFileFormat = 'ttf' | 'otf' | 'woff' | 'woff2' | 'ttc';

export interface FontSummary {
  /** Family name — parsed from the font file when opentype.js is available, otherwise derived from the filename. */
  family: string;
  styleName: string;
  fontWeight?: number;
  format: FontFileFormat;
  absolutePath: string;
  glyphs?: number;
  unitsPerEm?: number;
  /** True when family/style came from an opentype.js parse rather than filename heuristics. */
  metadataParsed: boolean;
}

const FONT_EXTENSIONS = new Set(['.ttf', '.otf', '.woff', '.woff2', '.ttc']);
const MAX_SCAN_DEPTH = 4;
const MAX_FONT_PARSE_BYTES = 32 * 1024 * 1024;

// ── Path whitelist ───────────────────────────────────────────────────────────

function systemFontRoots(): string[] {
  switch (process.platform) {
    case 'win32': {
      const roots = [path.join(process.env['windir'] ?? 'C:\\Windows', 'Fonts')];
      if (process.env['LOCALAPPDATA']) {
        roots.push(path.join(process.env['LOCALAPPDATA'], 'Microsoft', 'Windows', 'Fonts'));
      }
      return roots;
    }
    case 'darwin':
      return [
        '/System/Library/Fonts',
        '/Library/Fonts',
        path.join(os.homedir(), 'Library', 'Fonts'),
      ];
    default:
      return [
        '/usr/share/fonts',
        '/usr/local/share/fonts',
        path.join(os.homedir(), '.fonts'),
        path.join(os.homedir(), '.local', 'share', 'fonts'),
      ];
  }
}

let cachedRoots: string[] | null = null;

function allowedRoots(): string[] {
  if (cachedRoots === null) {
    cachedRoots = [];
    for (const root of systemFontRoots()) {
      try {
        cachedRoots.push(fs.realpathSync(root));
      } catch {
        // Root not present on this machine.
      }
    }
  }
  return cachedRoots;
}

/**
 * Resolves `candidate` through the filesystem (defeating `..`, symlinks and
 * junction tricks) and returns its realpath only when it lives inside a
 * whitelisted font directory. Returns null otherwise.
 */
export function resolveIfWhitelisted(candidate: string): string | null {
  let real: string;
  try {
    real = fs.realpathSync(candidate);
  } catch {
    return null;
  }
  for (const root of allowedRoots()) {
    if (real === root || real.startsWith(root + path.sep)) {
      return real;
    }
  }
  return null;
}

// ── Discovery ────────────────────────────────────────────────────────────────

function familyFromFilename(filename: string): string {
  const stem = filename.replace(/\.(ttf|otf|woff2?|ttc)$/i, '');
  const family = (stem.split(/[-_]/)[0] ?? '').trim();
  return family || stem;
}

function formatFromExtension(ext: string): FontFileFormat {
  const lower = ext.toLowerCase().slice(1);
  return (lower === 'ttc' ? 'ttc' : lower === 'otf' ? 'otf' : lower === 'woff' ? 'woff' : lower === 'woff2' ? 'woff2' : 'ttf') as FontFileFormat;
}

function* walkFontFiles(dir: string, depth: number): Generator<string> {
  if (depth > MAX_SCAN_DEPTH) return;
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    // Symlinks are skipped: only realpath-verified regular files may surface.
    if (entry.isSymbolicLink()) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      yield* walkFontFiles(full, depth + 1);
    } else if (entry.isFile() && FONT_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
      yield full;
    }
  }
}

export function listSystemFonts(): FontSummary[] {
  const seen = new Set<string>();
  const fonts: FontSummary[] = [];
  for (const root of allowedRoots()) {
    for (const file of walkFontFiles(root, 0)) {
      if (seen.has(file)) continue;
      seen.add(file);
      fonts.push({
        family: familyFromFilename(path.basename(file)),
        styleName: 'Regular',
        format: formatFromExtension(path.extname(file)),
        absolutePath: file,
        metadataParsed: false,
      });
    }
  }
  fonts.sort((a, b) => a.family.localeCompare(b.family) || a.absolutePath.localeCompare(b.absolutePath));
  return fonts;
}

// ── Lazy opentype.js parsing ─────────────────────────────────────────────────
// Loaded on first use and optional at runtime/build time: without the package,
// listing still works and parse results simply keep filename heuristics.

let opentypePromise: Promise<Record<string, unknown> | null> | null = null;

function loadOpentype(): Promise<Record<string, unknown> | null> {
  if (opentypePromise === null) {
    const specifier = 'opentype.js';
    opentypePromise = import(/* @vite-ignore */ specifier)
      .then((mod) => (mod as Record<string, unknown>) ?? null)
      .catch(() => null);
  }
  return opentypePromise;
}

interface ParsedMetadata {
  family?: string;
  styleName?: string;
  fontWeight?: number;
  glyphs?: number;
  unitsPerEm?: number;
}

async function parseFontMetadata(realPath: string): Promise<ParsedMetadata> {
  try {
    const stat = fs.statSync(realPath);
    if (!stat.isFile() || stat.size > MAX_FONT_PARSE_BYTES) return {};
  } catch {
    return {};
  }

  const opentype = await loadOpentype();
  if (opentype === null || typeof opentype.parse !== 'function') return {};

  try {
    const buffer = fs.readFileSync(realPath);
    const arrayBuffer = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const font = (opentype.parse as (b: ArrayBuffer) => any)(arrayBuffer);
    if (!font || typeof font !== 'object') return {};

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const names = (font as any).names ?? {};
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const os2 = (font as any).tables?.os2 ?? {};
    return {
      family: names.fontFamily?.en,
      styleName: names.fontSubfamily?.en,
      fontWeight: typeof os2.usWeightClass === 'number' ? os2.usWeightClass : undefined,
      glyphs: typeof font.numGlyphs === 'number' ? font.numGlyphs : undefined,
      unitsPerEm: typeof font.unitsPerEm === 'number' ? font.unitsPerEm : undefined,
    };
  } catch {
    return {};
  }
}

export async function describeFont(candidatePath: string): Promise<FontSummary | { error: string }> {
  const real = resolveIfWhitelisted(candidatePath);
  if (real === null) {
    return { error: 'Path is outside the whitelisted font directories.' };
  }
  if (!FONT_EXTENSIONS.has(path.extname(real).toLowerCase())) {
    return { error: 'Unsupported font file extension.' };
  }

  const base: FontSummary = {
    family: familyFromFilename(path.basename(real)),
    styleName: 'Regular',
    format: formatFromExtension(path.extname(real)),
    absolutePath: real,
    metadataParsed: false,
  };

  const parsed = await parseFontMetadata(real);
  if (parsed.family) base.metadataParsed = true;
  return {
    ...base,
    ...parsed,
    absolutePath: real,
    metadataParsed: parsed.family !== undefined,
  };
}

// ── IPC registration ─────────────────────────────────────────────────────────

export function registerFontSyncIpc(): void {
  ipcMain.handle('fonts:list', (): FontSummary[] => listSystemFonts());
  ipcMain.handle('fonts:parse', (_event, candidatePath: unknown): Promise<FontSummary | { error: string }> => {
    if (typeof candidatePath !== 'string' || candidatePath.length === 0) {
      return Promise.resolve({ error: 'A non-empty font path string is required.' });
    }
    return describeFont(candidatePath);
  });
}
