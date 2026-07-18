import * as fs from 'fs/promises';
import * as path from 'path';
import { createLogger, generateId, sha256 } from '@titan/common';
import type { FontFormat } from '@titan/common';
import { LicenseChecker, type LicenseValidation } from './checks/license-checker.js';
import { EmbeddingChecker, type EmbeddingCheck } from './checks/embedding-checker.js';
import { MissingFontDetector, type FontReference, type MissingFontReport } from './checks/missing-font-detector.js';
import { SubstituteFinder, type SubstituteMatch, type SubstituteOptions } from './checks/substitute-finder.js';

const log = createLogger('font-authority');

export interface FontValidationResult {
  validationId: string;
  filePath: string;
  fileName: string;
  valid: boolean;
  format: FontFormat;
  license: LicenseValidation;
  embedding: EmbeddingCheck;
  checksum: string;
  warnings: string[];
}

export interface JobFontValidationResult {
  jobId: string;
  results: FontValidationResult[];
  totalFonts: number;
  validFonts: number;
  invalidFonts: number;
  warnings: string[];
}

export type { LicenseValidation, EmbeddingCheck, FontReference, MissingFontReport, SubstituteMatch, SubstituteOptions };

export class FontAuthority {
  private readonly licenseChecker = new LicenseChecker();
  private readonly embeddingChecker = new EmbeddingChecker();
  private readonly missingFontDetector = new MissingFontDetector();
  private readonly substituteFinder = new SubstituteFinder();

  async validateFont(fontPath: string): Promise<FontValidationResult> {
    const validationId = generateId();
    const fileName = path.basename(fontPath);
    const warnings: string[] = [];

    log.info('Starting font validation', { validationId, fileName });

    let fileBuffer: Buffer;
    try {
      fileBuffer = await fs.readFile(fontPath);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      log.error('Failed to read font file', new Error(msg), { fontPath });
      return {
        validationId,
        filePath: fontPath,
        fileName,
        valid: false,
        format: 'otf',
        license: { isValid: false, embeddingPermission: 'restricted', warnings: [`File read error: ${msg}`] },
        embedding: { allowed: false, fsType: 0, description: 'Unknown', restrictions: ['Could not read file'] },
        checksum: '',
        warnings: [`File read error: ${msg}`],
      };
    }

    const checksum = sha256(fileBuffer);
    const format = this.detectFormat(fontPath, fileBuffer);

    const [license, embedding] = await Promise.all([
      this.licenseChecker.validateLicense(fontPath),
      this.embeddingChecker.checkFile(fontPath),
    ]);

    if (!embedding.allowed) {
      warnings.push('Font embedding is not permitted');
    }

    if (!license.isValid) {
      warnings.push('License validation failed or no license information found');
    }

    if (license.warnings.length > 0) {
      warnings.push(...license.warnings);
    }

    const valid = embedding.allowed;

    log.info('Font validation complete', {
      validationId,
      fileName,
      format,
      valid,
      warnings: warnings.length,
    });

    return {
      validationId,
      filePath: fontPath,
      fileName,
      valid,
      format,
      license,
      embedding,
      checksum,
      warnings,
    };
  }

  async validateJobFonts(
    jobFontList: Array<{ filePath: string; jobId: string }>,
  ): Promise<JobFontValidationResult> {
    const jobId = jobFontList[0]?.jobId ?? generateId();
    const results: FontValidationResult[] = [];
    const allWarnings: string[] = [];

    log.info('Starting job font validation', { jobId, fontCount: jobFontList.length });

    for (const item of jobFontList) {
      const result = await this.validateFont(item.filePath);
      results.push(result);
      allWarnings.push(...result.warnings);
    }

    const validFonts = results.filter((r) => r.valid).length;
    const invalidFonts = results.filter((r) => !r.valid).length;

    log.info('Job font validation complete', {
      jobId,
      totalFonts: results.length,
      validFonts,
      invalidFonts,
    });

    return {
      jobId,
      results,
      totalFonts: results.length,
      validFonts,
      invalidFonts,
      warnings: allWarnings,
    };
  }

  async checkEmbeddingPermission(fontPath: string): Promise<EmbeddingCheck> {
    return this.embeddingChecker.checkFile(fontPath);
  }

  async findMissingFonts(
    requiredFonts: FontReference[],
    installedFonts: FontReference[],
  ): Promise<MissingFontReport> {
    return this.missingFontDetector.detect(requiredFonts, installedFonts);
  }

  async suggestSubstitutes(
    missingFont: FontReference,
    availableFonts: FontReference[],
    options?: SubstituteOptions,
  ): Promise<SubstituteMatch[]> {
    return this.substituteFinder.findSubstitute(missingFont, availableFonts, options);
  }

  private detectFormat(filePath: string, data: Buffer): FontFormat {
    const ext = path.extname(filePath).toLowerCase();

    if (ext === '.woff2') return 'woff2';
    if (ext === '.woff') return 'otf';
    if (ext === '.type1' || ext === '.pfb') return 'type1';

    const magic = data.toString('ascii', 0, 4);

    if (magic === 'OTTO') return 'otf';
    if (magic === 'wOF2') return 'woff2';
    if (magic === 'wOFF') return 'otf';
    if (magic === '\x00\x01\x00\x00' || magic === 'true') return 'ttf';

    return 'ttf';
  }
}

export default FontAuthority;
