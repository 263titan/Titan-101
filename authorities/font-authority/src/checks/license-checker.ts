import * as fs from 'fs/promises';
import * as path from 'path';
import { createLogger } from '@titan/common';
import type { FontEmbeddingPermission } from '@titan/common';
import { EmbeddingChecker } from './embedding-checker.js';

const log = createLogger('font-authority/license-checker');

export interface LicenseValidation {
  isValid: boolean;
  embeddingPermission: FontEmbeddingPermission;
  licenseText?: string;
  warnings: string[];
}

const LICENSE_NAME_IDS = [0x1001, 0x1002];

export class LicenseChecker {
  private readonly embeddingChecker = new EmbeddingChecker();

  async validateLicense(fontFilePath: string): Promise<LicenseValidation> {
    const warnings: string[] = [];
    let licenseText: string | undefined;

    try {
      const data = await fs.readFile(fontFilePath);
      const nameTableOffset = this.findNameTableOffset(data);

      if (nameTableOffset === null) {
        warnings.push('Name table not found in font file');
      } else {
        const licenseEntries = this.readLicenseEntries(data, nameTableOffset);
        if (licenseEntries.length > 0) {
          licenseText = licenseEntries.join('\n');
        }
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      log.error('Failed to read font file for license check', new Error(msg), {
        font: path.basename(fontFilePath),
      });
      warnings.push(`Could not read font file: ${msg}`);
    }

    const embeddingPermission = await this.embeddingChecker.getPermissionFromBits(
      await this.embeddingChecker.getEmbeddingBits(fontFilePath),
    );

    const embeddingCheck = await this.embeddingChecker.checkFile(fontFilePath);

    if (!embeddingCheck.allowed) {
      warnings.push('Font embedding is restricted or prohibited');
    }

    const isValid = warnings.length === 0 || licenseText !== undefined;

    log.debug('License validation complete', {
      font: path.basename(fontFilePath),
      isValid,
      embeddingPermission,
      hasLicense: licenseText !== undefined,
      warnings: warnings.length,
    });

    return { isValid, embeddingPermission, licenseText, warnings };
  }

  async getEmbeddingFlags(fontFilePath: string): Promise<number> {
    return this.embeddingChecker.getEmbeddingBits(fontFilePath);
  }

  async isEmbeddingAllowed(fontFilePath: string): Promise<boolean> {
    const bits = await this.embeddingChecker.getEmbeddingBits(fontFilePath);
    return (bits & 0x0002) === 0;
  }

  private findNameTableOffset(data: Buffer): number | null {
    const tag = data.toString('ascii', 0, 4);

    if (tag === 'wOFF') {
      return this.findWoffTableNameTable(data);
    }

    if (tag === 'wOF2') {
      return this.findWoff2TableNameTable(data);
    }

    const numTables = data.readUInt16BE(4);
    return this.findTableOffsetInDirectory(data, numTables, 'name');
  }

  private findTableOffsetInDirectory(data: Buffer, numTables: number, targetTag: string): number | null {
    for (let i = 0; i < numTables; i++) {
      const recordOffset = 12 + i * 16;
      const tag = data.toString('ascii', recordOffset, recordOffset + 4);
      if (tag === targetTag) {
        return data.readUInt32BE(recordOffset + 8);
      }
    }
    return null;
  }

  private findWoffTableNameTable(data: Buffer): number | null {
    const numTables = data.readUInt16BE(12);
    const dirOffset = 44;

    for (let i = 0; i < numTables; i++) {
      const recordOffset = dirOffset + i * 20;
      const tag = data.toString('ascii', recordOffset, recordOffset + 4);
      if (tag === 'name') {
        return data.readUInt32BE(recordOffset + 8);
      }
    }
    return null;
  }

  private findWoff2TableNameTable(data: Buffer): number | null {
    const numTables = data.readUInt16BE(12);
    const dirOffset = 48;

    for (let i = 0; i < numTables; i++) {
      const recordOffset = dirOffset + i * 20;
      const tag = data.toString('ascii', recordOffset, recordOffset + 4);
      if (tag === 'name') {
        return data.readUInt32BE(recordOffset + 8);
      }
    }
    return null;
  }

  private readLicenseEntries(data: Buffer, nameTableOffset: number): string[] {
    const count = data.readUInt16BE(nameTableOffset + 2);
    const entries: string[] = [];

    for (let i = 0; i < count; i++) {
      const recordOffset = nameTableOffset + 6 + i * 12;
      const nameId = data.readUInt16BE(recordOffset + 6);

      if (LICENSE_NAME_IDS.includes(nameId)) {
        const storageOffset = data.readUInt16BE(nameTableOffset + 4);
        const strLength = data.readUInt16BE(recordOffset + 8);
        const strOffset = data.readUInt16BE(recordOffset + 10);
        const absoluteOffset = nameTableOffset + storageOffset + strOffset;

        if (absoluteOffset + strLength <= data.length) {
          const platformId = data.readUInt16BE(recordOffset);
          const encodingId = data.readUInt16BE(recordOffset + 2);
          const text = this.decodeNameString(data, absoluteOffset, strLength, platformId, encodingId);
          if (text.length > 0) {
            entries.push(text);
          }
        }
      }
    }

    return entries;
  }

  private decodeNameString(
    data: Buffer,
    offset: number,
    length: number,
    platformId: number,
    encodingId: number,
  ): string {
    if (platformId === 3 || (platformId === 1 && encodingId === 0)) {
      return data.toString('utf16le', offset, offset + length);
    }

    return data.toString('ascii', offset, offset + length);
  }
}
