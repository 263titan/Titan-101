import { createLogger } from '@titan/common';
import path from 'path';

const log = createLogger('import-authority:format');

export type FileFormat = 'pdf' | 'svg' | 'eps' | 'ai' | 'dxf' | 'jpeg' | 'png' | 'tiff' | 'unknown';

export interface FormatScanResult {
  format: FileFormat;
  valid: boolean;
  warnings: Array<{ code: string; message: string; severity: 'low' | 'medium' | 'high' }>;
  errors: Array<{ code: string; message: string; fatal: boolean }>;
}

export class FormatScanner {
  detectFormat(filePath: string, header: Buffer): FileFormat {
    const ext = path.extname(filePath).toLowerCase();
    const magic = header.subarray(0, 8).toString('ascii');

    if (magic.startsWith('%PDF-') || ext === '.pdf') return 'pdf';
    if (magic.startsWith('<?xml') && ext === '.svg') return 'svg';
    if (magic.startsWith('%!') || magic.startsWith('%!PS') || ext === '.eps') return 'eps';
    if (magic.startsWith('%!PS-Adobe') || ext === '.ai') return 'ai';
    if (magic.startsWith('0 ') || ext === '.dxf') return 'dxf';
    if (magic.startsWith('\xFF\xD8\xFF') || ext === '.jpg' || ext === '.jpeg') return 'jpeg';
    if (magic.startsWith('\x89PNG') || ext === '.png') return 'png';
    if (magic.startsWith('II\x2A\x00') || magic.startsWith('MM\x00\x2A') || ext === '.tiff' || ext === '.tif') return 'tiff';

    return 'unknown';
  }

  scan(filePath: string, fileBuffer: Buffer): FormatScanResult {
    const format = this.detectFormat(filePath, fileBuffer);
    const warnings: FormatScanResult['warnings'] = [];
    const errors: FormatScanResult['errors'] = [];

    if (format === 'unknown') {
      errors.push({ code: 'UNKNOWN_FORMAT', message: `File format not recognized for '${path.basename(filePath)}'`, fatal: true });
    }

    if (fileBuffer.length === 0) {
      errors.push({ code: 'EMPTY_FILE', message: 'File is empty', fatal: true });
    }

    const valid = errors.filter(e => e.fatal).length === 0;
    log.info('Format scan', { filePath: path.basename(filePath), format, valid });

    return { format, valid, warnings, errors };
  }
}
