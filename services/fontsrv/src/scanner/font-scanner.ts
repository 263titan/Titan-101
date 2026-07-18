import * as fs from 'fs/promises';
import * as path from 'path';
import * as crypto from 'crypto';
import { createLogger } from '@titan/common';

const log = createLogger('fontsrv:scanner');

const FONT_EXTENSIONS = new Set(['.ttf', '.otf', '.woff2']);

const SYSTEM_FONT_DIRS: string[] = [
  '/usr/share/fonts',
  '/System/Library/Fonts',
  'C:\\Windows\\Fonts',
];

export interface FontMetadata {
  family: string;
  style: string;
  weight: number;
  format: string;
  filePath: string;
  checksum: string;
}

export class FontScanner {
  private fonts = new Map<string, FontMetadata>();

  async scanDirectory(dirPath: string): Promise<FontMetadata[]> {
    const results: FontMetadata[] = [];
    try {
      const entries = await fs.readdir(dirPath, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = path.join(dirPath, entry.name);
        if (entry.isDirectory()) {
          const sub = await this.scanDirectory(fullPath);
          results.push(...sub);
        } else if (entry.isFile()) {
          const ext = path.extname(entry.name).toLowerCase();
          if (FONT_EXTENSIONS.has(ext)) {
            const meta = await this.processFontFile(fullPath, ext);
            if (meta) {
              results.push(meta);
              this.fonts.set(fullPath, meta);
            }
          }
        }
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      log.warn('Failed to scan directory', { dirPath, error: msg });
    }
    return results;
  }

  async scanSystemFonts(): Promise<FontMetadata[]> {
    const results: FontMetadata[] = [];
    for (const dir of SYSTEM_FONT_DIRS) {
      const found = await this.scanDirectory(dir);
      results.push(...found);
    }
    log.info('System fonts scanned', { count: results.length });
    return results;
  }

  async getFontInfo(filePath: string): Promise<FontMetadata | null> {
    if (this.fonts.has(filePath)) {
      return this.fonts.get(filePath)!;
    }
    try {
      const ext = path.extname(filePath).toLowerCase();
      if (!FONT_EXTENSIONS.has(ext)) return null;
      const meta = await this.processFontFile(filePath, ext);
      if (meta) this.fonts.set(filePath, meta);
      return meta;
    } catch {
      return null;
    }
  }

  listAll(): FontMetadata[] {
    return Array.from(this.fonts.values());
  }

  getCount(): number {
    return this.fonts.size;
  }

  findDuplicates(): FontMetadata[][] {
    const byChecksum = new Map<string, FontMetadata[]>();
    for (const meta of this.fonts.values()) {
      const group = byChecksum.get(meta.checksum);
      if (group) {
        group.push(meta);
      } else {
        byChecksum.set(meta.checksum, [meta]);
      }
    }
    const dupes: FontMetadata[][] = [];
    for (const group of byChecksum.values()) {
      if (group.length > 1) dupes.push(group);
    }
    return dupes;
  }

  private async processFontFile(filePath: string, ext: string): Promise<FontMetadata | null> {
    try {
      const data = await fs.readFile(filePath);
      const checksum = crypto.createHash('sha256').update(data).digest('hex');
      const header = data.subarray(0, 1024);
      const info = this.parseFontHeader(header);
      return {
        family: info.family,
        style: info.style,
        weight: info.weight,
        format: extToFormat(ext),
        filePath,
        checksum,
      };
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      log.warn('Failed to read font file', { filePath, error: msg });
      return null;
    }
  }

  private parseFontHeader(header: Buffer): { family: string; style: string; weight: number } {
    let family = 'Unknown';
    let style = 'Regular';
    const weight = 400;

    if (header.length < 12) return { family, style, weight };

    const numTables = header.readUInt16BE(4);

    let nameOffset = -1;
    for (let i = 0; i < numTables; i++) {
      const base = 12 + i * 16;
      if (base + 16 > header.length) break;
      const tag = header.toString('ascii', base, base + 4);
      if (tag === 'name') {
        nameOffset = header.readUInt32BE(base + 8);
        break;
      }
    }

    if (nameOffset < 0 || nameOffset >= header.length) return { family, style, weight };

    try {
      const count = header.readUInt16BE(nameOffset + 2);
      const stringOffset = header.readUInt16BE(nameOffset + 4);

      for (let i = 0; i < count; i++) {
        const recBase = nameOffset + 6 + i * 12;
        if (recBase + 12 > header.length) break;
        const platformID = header.readUInt16BE(recBase);
        const nameID = header.readUInt16BE(recBase + 2);
        const offset = header.readUInt16BE(recBase + 8);

        const absOffset = nameOffset + stringOffset + offset;

        if (nameID === 1 && absOffset < header.length) {
          family = readNameString(header, absOffset, 64, platformID);
        } else if (nameID === 2 && absOffset < header.length) {
          style = readNameString(header, absOffset, 64, platformID);
        }
      }
    } catch {
      // fall through with defaults
    }

    return { family, style, weight };
  }
}

function extToFormat(ext: string): string {
  switch (ext) {
    case '.ttf': return 'truetype';
    case '.otf': return 'opentype';
    case '.woff2': return 'woff2';
    default: return 'unknown';
  }
}

function readNameString(buf: Buffer, offset: number, maxLen: number, platformID: number): string {
  if (platformID === 3) {
    let str = '';
    for (let i = 0; i < maxLen && offset + i * 2 + 2 <= buf.length; i += 2) {
      const ch = buf.readUInt16BE(offset + i);
      if (ch === 0) break;
      str += String.fromCharCode(ch);
    }
    return str.trim();
  }
  let str = '';
  for (let i = 0; i < maxLen && offset + i < buf.length; i++) {
    const ch = buf[offset + i]!;
    if (ch === 0) break;
    str += String.fromCharCode(ch);
  }
  return str.trim();
}
