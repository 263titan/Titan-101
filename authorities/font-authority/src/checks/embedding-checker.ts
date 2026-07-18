import * as fs from 'fs/promises';
import * as path from 'path';
import { createLogger } from '@titan/common';
import type { FontEmbeddingPermission } from '@titan/common';

const log = createLogger('font-authority/embedding-checker');

export interface EmbeddingCheck {
  allowed: boolean;
  fsType: number;
  description: string;
  restrictions: string[];
}

export class EmbeddingChecker {
  async checkFile(fontFilePath: string): Promise<EmbeddingCheck> {
    const fsType = await this.getEmbeddingBits(fontFilePath);
    const description = this.describeBits(fsType);
    const allowed = (fsType & 0x0002) === 0;
    const restrictions: string[] = [];

    if (fsType & 0x0001) restrictions.push('Restricted License');
    if (fsType & 0x0002) restrictions.push('No Embedding');
    if (fsType & 0x0004) restrictions.push('Read Only Embedding');
    if (fsType & 0x0008) restrictions.push('Printable Embedding');
    if (fsType & 0x0010) restrictions.push('Editable Embedding');

    log.debug('Embedding check complete', {
      font: path.basename(fontFilePath),
      fsType,
      allowed,
    });

    return { allowed, fsType, description, restrictions };
  }

  async getEmbeddingBits(fontFilePath: string): Promise<number> {
    const header = await fs.readFile(fontFilePath);
    return this.parseFsType(header);
  }

  private parseFsType(data: Buffer): number {
    const tag = data.toString('ascii', 0, 4);

    if (tag === 'OTTO') {
      return this.parseOpenTypeFsType(data);
    }

    if (tag === '\x00\x01\x00\x00' || tag === 'true') {
      return this.parseTrueTypeFsType(data);
    }

    const woffTag = data.toString('ascii', 0, 4);
    if (woffTag === 'wOFF') {
      return this.parseWoffFsType(data);
    }

    if (woffTag === 'wOF2') {
      return this.parseWoff2FsType(data);
    }

    log.warn('Unknown font format, attempting TrueType parse', { tag: woffTag });
    return this.parseTrueTypeFsType(data);
  }

  private parseTrueTypeFsType(data: Buffer): number {
    const numTables = data.readUInt16BE(4);
    const os2Offset = this.findTableOffset(data, numTables, 'OS/2');
    if (os2Offset === null) {
      log.warn('OS/2 table not found in TrueType font');
      return 0;
    }
    return data.readUInt16LE(os2Offset + 8);
  }

  private parseOpenTypeFsType(data: Buffer): number {
    const numTables = data.readUInt16BE(4);
    const os2Offset = this.findTableOffset(data, numTables, 'OS/2');
    if (os2Offset === null) {
      log.warn('OS/2 table not found in OpenType font');
      return 0;
    }
    return data.readUInt16LE(os2Offset + 8);
  }

  private parseWoffFsType(data: Buffer): number {
    const numTables = data.readUInt16BE(12);
    const woffDirOffset = 44;
    return this.findWoffTableFsType(data, woffDirOffset, numTables);
  }

  private parseWoff2FsType(data: Buffer): number {
    const numTables = data.readUInt16BE(12);
    const woffDirOffset = 48;
    return this.findWoffTableFsType(data, woffDirOffset, numTables);
  }

  private findWoffTableFsType(data: Buffer, dirOffset: number, numTables: number): number {
    for (let i = 0; i < numTables; i++) {
      const recordOffset = dirOffset + i * 20;
      const tag = data.toString('ascii', recordOffset, recordOffset + 4);
      if (tag === 'OS/2') {
        const compLength = data.readUInt32BE(recordOffset + 4);
        const origLength = data.readUInt32BE(recordOffset + 12);
        const dataOffset = recordOffset + 20;
        const tableData = data.subarray(dataOffset, dataOffset + Math.min(compLength, origLength));
        if (tableData.length >= 10) {
          return tableData.readUInt16LE(8);
        }
      }
    }
    log.warn('OS/2 table not found in WOFF directory');
    return 0;
  }

  private findTableOffset(data: Buffer, numTables: number, targetTag: string): number | null {
    for (let i = 0; i < numTables; i++) {
      const recordOffset = 12 + i * 16;
      const tag = data.toString('ascii', recordOffset, recordOffset + 4);
      if (tag === targetTag) {
        return data.readUInt32BE(recordOffset + 8);
      }
    }
    return null;
  }

  describeBits(bits: number): string {
    if (bits === 0) return 'Installable Embedding';

    const parts: string[] = [];

    if (bits & 0x0001) parts.push('Restricted License');
    if (bits & 0x0002) parts.push('No Embedding');
    if (bits & 0x0004) parts.push('Preview & Print');
    if (bits & 0x0008) parts.push('Editable');
    if (bits & 0x0010) parts.push('Installable');

    return parts.length > 0 ? parts.join(', ') : 'Installable Embedding';
  }

  getPermissionFromBits(bits: number): FontEmbeddingPermission {
    if ((bits & 0x0002) !== 0) return 'restricted';
    if ((bits & 0x0010) !== 0) return 'installable';
    if ((bits & 0x0008) !== 0) return 'editable';
    if ((bits & 0x0004) !== 0) return 'print-and-preview';
    return 'installable';
  }
}
