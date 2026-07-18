import { createLogger } from '@titan/common';

const log = createLogger('import-authority:pdf');

export interface PdfScanResult {
  valid: boolean;
  warnings: ScanWarning[];
  errors: ScanError[];
  metadata: PdfMetadata;
}

export interface ScanWarning {
  code: string;
  message: string;
  severity: 'low' | 'medium' | 'high';
}

export interface ScanError {
  code: string;
  message: string;
  fatal: boolean;
}

export interface PdfMetadata {
  version: string;
  pageCount: number;
  hasJavaScript: boolean;
  hasLaunchActions: boolean;
  hasEmbeddedFiles: boolean;
  hasUriActions: boolean;
  fileSizeBytes: number;
  title?: string;
  author?: string;
}

export class PdfScanner {
  async scanFile(filePath: string, fileBuffer: Buffer): Promise<PdfScanResult> {
    const warnings: ScanWarning[] = [];
    const errors: ScanError[] = [];

    // Check PDF header
    const header = fileBuffer.subarray(0, 1024).toString('ascii');
    if (!header.startsWith('%PDF-')) {
      errors.push({ code: 'INVALID_HEADER', message: 'File does not start with %PDF- header', fatal: true });
      return { valid: false, warnings, errors, metadata: this.emptyMetadata(fileBuffer.length) };
    }

    const version = header.substring(5, 8);

    // Check for JavaScript
    const content = fileBuffer.toString('latin1');
    const hasJavaScript = /\/JavaScript\b/.test(content) || /\/JS\b/.test(content);
    if (hasJavaScript) {
      warnings.push({ code: 'HAS_JAVASCRIPT', message: 'PDF contains embedded JavaScript', severity: 'high' });
    }

    // Check for launch actions
    const hasLaunchActions = /\/Launch\b/.test(content);
    if (hasLaunchActions) {
      errors.push({ code: 'HAS_LAUNCH_ACTIONS', message: 'PDF contains launch actions (potential malware vector)', fatal: true });
    }

    // Check for URI actions
    const hasUriActions = /\/URI\b/.test(content);
    if (hasUriActions) {
      warnings.push({ code: 'HAS_URI_ACTIONS', message: 'PDF contains URI actions', severity: 'medium' });
    }

    // Check for embedded files
    const hasEmbeddedFiles = /\/EmbeddedFiles?\b/.test(content) || /\/Names\b.*\/EmbeddedFiles/.test(content);
    if (hasEmbeddedFiles) {
      warnings.push({ code: 'HAS_EMBEDDED_FILES', message: 'PDF contains embedded files', severity: 'medium' });
    }

    // Count pages (rough heuristic)
    const pageCount = (content.match(/\/Type\s*\/Page[^s]/g) ?? []).length || 1;

    // Check file size
    if (fileBuffer.length > 1_073_741_824) {
      errors.push({ code: 'FILE_TOO_LARGE', message: `File size ${fileBuffer.length} exceeds 1GB limit`, fatal: true });
    }

    // Check for excessive page count
    if (pageCount > 10000) {
      warnings.push({ code: 'EXCESSIVE_PAGES', message: `PDF has ${pageCount} pages, may cause performance issues`, severity: 'medium' });
    }

    const metadata: PdfMetadata = {
      version,
      pageCount,
      hasJavaScript,
      hasLaunchActions,
      hasEmbeddedFiles,
      hasUriActions,
      fileSizeBytes: fileBuffer.length,
    };

    const valid = errors.filter(e => e.fatal).length === 0;
    if (valid) {
      log.info('PDF scan passed', { filePath, pageCount, warnings: warnings.length });
    } else {
      log.warn('PDF scan failed', { filePath, errors: errors.length });
    }

    return { valid, warnings, errors, metadata };
  }

  private emptyMetadata(size: number): PdfMetadata {
    return { version: 'unknown', pageCount: 0, hasJavaScript: false, hasLaunchActions: false, hasEmbeddedFiles: false, hasUriActions: false, fileSizeBytes: size };
  }
}
