import fs from 'fs';
import { createLogger, generateId, now } from '@titan/common';
import { PdfScanner } from './scanner/pdf-scanner.js';
import { FormatScanner } from './scanner/format-scanner.js';

const log = createLogger('import-authority');

export interface ScanRequest {
  filePath: string;
  jobId?: string;
}

export interface ScanResponse {
  scanId: string;
  valid: boolean;
  format: string;
  warnings: Array<{ code: string; message: string; severity: string }>;
  errors: Array<{ code: string; message: string; fatal: boolean }>;
  metadata: Record<string, unknown>;
  scannedAt: string;
}

export class ImportAuthority {
  private readonly pdfScanner = new PdfScanner();
  private readonly formatScanner = new FormatScanner();

  async scanFile(filePath: string, jobId?: string): Promise<ScanResponse> {
    const scanId = generateId();
    log.info('Starting scan', { scanId, filePath, jobId });

    if (!fs.existsSync(filePath)) {
      return {
        scanId,
        valid: false,
        format: 'unknown',
        warnings: [],
        errors: [{ code: 'FILE_NOT_FOUND', message: `File not found: ${filePath}`, fatal: true }],
        metadata: {},
        scannedAt: now(),
      };
    }

    const fileBuffer = fs.readFileSync(filePath);
    const formatResult = this.formatScanner.scan(filePath, fileBuffer);

    let pdfResult = undefined;
    if (formatResult.format === 'pdf') {
      pdfResult = await this.pdfScanner.scanFile(filePath, fileBuffer);
    }

    const allWarnings = [
      ...formatResult.warnings,
      ...(pdfResult?.warnings ?? []),
    ];
    const allErrors = [
      ...formatResult.errors,
      ...(pdfResult?.errors ?? []),
    ];

    const metadata: Record<string, unknown> = {
      format: formatResult.format,
      fileSizeBytes: fileBuffer.length,
      ...(pdfResult?.metadata ?? {}),
    };

    const valid = formatResult.valid && (pdfResult?.valid ?? true);

    log.info('Scan complete', { scanId, format: formatResult.format, valid, warnings: allWarnings.length, errors: allErrors.length });

    return {
      scanId,
      valid,
      format: formatResult.format,
      warnings: allWarnings.map(w => ({ ...w, severity: w.severity })),
      errors: allErrors,
      metadata,
      scannedAt: now(),
    };
  }
}

export default ImportAuthority;
