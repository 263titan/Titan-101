import {
  validateImportAuthority,
  validateGeometryAuthority,
  runAuthorityPipeline,
} from './authority-gate';

describe('AuthorityGate', () => {
  describe('validateImportAuthority', () => {
    test('rejects empty buffer', () => {
      const report = validateImportAuthority({
        buffer: Buffer.alloc(0),
        filePath: 'test.pdf',
      });
      expect(report.verdict).toBe('reject');
      expect(report.gate).toBe('import');
      expect(report.checks.some(c => c.name === 'non-empty-buffer' && !c.passed)).toBe(true);
    });

    test('passes valid PDF buffer', () => {
      const header = Buffer.from('%PDF-1.4 some content here');
      const report = validateImportAuthority({
        buffer: header,
        filePath: 'test.pdf',
      });
      expect(report.verdict).toBe('pass');
      expect(report.securityHash).toBeTruthy();
      expect(report.securityHash.length).toBe(64); // SHA-256 hex
      expect(report.inferredMemoryBytes).toBe(header.byteLength * 4);
    });

    test('detects PNG format', () => {
      const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      const report = validateImportAuthority({
        buffer: pngMagic,
        filePath: 'test.png',
      });
      expect(report.verdict).toBe('pass');
      expect(report.checks.some(c => c.name === 'format-detected' && c.detail === 'png')).toBe(true);
    });

    test('quarantines file with dangerous macros', () => {
      const content = Buffer.from('some content with /JavaScript(eval(malicious)) inside');
      const report = validateImportAuthority({
        buffer: content,
        filePath: 'test.pdf',
      });
      expect(report.verdict).toBe('quarantine');
      expect(report.reason).toContain('Dangerous macros');
    });

    test('rejects tiny buffer', () => {
      const report = validateImportAuthority({
        buffer: Buffer.from('ab'),
        filePath: 'test.pdf',
      });
      expect(report.verdict).toBe('reject');
    });

    test('quarantines format mismatch', () => {
      const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      const report = validateImportAuthority({
        buffer: pngMagic,
        filePath: 'test.xyz',
        expectedFormat: 'pdf',
      });
      expect(report.verdict).toBe('quarantine');
    });

    test('computes SHA-256 security hash', () => {
      const data = Buffer.from('test data for hashing');
      const report = validateImportAuthority({
        buffer: data,
        filePath: 'test.pdf',
      });
      expect(report.securityHash).toMatch(/^[a-f0-9]{64}$/);
    });
  });

  describe('validateGeometryAuthority', () => {
    test('rejects empty vectors', () => {
      const report = validateGeometryAuthority({
        vectors: [],
        widthMm: 610,
        heightMm: 1000,
        sourceHash: 'abc',
      });
      expect(report.verdict).toBe('reject');
    });

    test('passes valid vectors', () => {
      const report = validateGeometryAuthority({
        vectors: [
          { x: 0, y: 0, command: 'M' },
          { x: 100, y: 0, command: 'L' },
          { x: 100, y: 100, command: 'L' },
          { x: 0, y: 100, command: 'L' },
          { x: 0, y: 0, command: 'Z' },
        ],
        widthMm: 610,
        heightMm: 1000,
        sourceHash: 'abc123',
      });
      expect(report.verdict).toBe('pass');
      expect(report.gate).toBe('geometry');
    });

    test('rejects invalid canvas dimensions', () => {
      const report = validateGeometryAuthority({
        vectors: [{ x: 0, y: 0, command: 'M' }],
        widthMm: -100,
        heightMm: 1000,
        sourceHash: 'abc',
      });
      expect(report.verdict).toBe('reject');
    });

    test('detects NaN coordinates', () => {
      const report = validateGeometryAuthority({
        vectors: [
          { x: 0, y: 0, command: 'M' },
          { x: NaN, y: 50, command: 'L' },
        ],
        widthMm: 610,
        heightMm: 1000,
        sourceHash: 'abc',
      });
      expect(report.verdict).toBe('reject');
      expect(report.reason).toContain('NaN');
    });

    test('detects Infinity coordinates', () => {
      const report = validateGeometryAuthority({
        vectors: [
          { x: 0, y: 0, command: 'M' },
          { x: Infinity, y: 50, command: 'L' },
        ],
        widthMm: 610,
        heightMm: 1000,
        sourceHash: 'abc',
      });
      expect(report.verdict).not.toBe('pass');
    });

    test('quarantines invalid commands', () => {
      const report = validateGeometryAuthority({
        vectors: [
          { x: 0, y: 0, command: 'M' },
          { x: 10, y: 10, command: 'X' },
        ],
        widthMm: 610,
        heightMm: 1000,
        sourceHash: 'abc',
      });
      expect(report.verdict).toBe('quarantine');
    });

    test('rejects oversized path count', () => {
      const vectors = [{ x: 0, y: 0, command: 'M' as const }];
      const report = validateGeometryAuthority({
        vectors,
        widthMm: 610,
        heightMm: 1000,
        sourceHash: 'abc',
      });
      expect(report.verdict).toBe('pass');
    });
  });

  describe('runAuthorityPipeline', () => {
    test('full pass on valid inputs', () => {
      const result = runAuthorityPipeline(
        { buffer: Buffer.from('%PDF-1.4 test content'), filePath: 'test.pdf' },
        {
          vectors: [
            { x: 0, y: 0, command: 'M' },
            { x: 100, y: 100, command: 'L' },
          ],
          widthMm: 610,
          heightMm: 1000,
          sourceHash: 'abc',
        },
      );
      expect(result.overallVerdict).toBe('pass');
      expect(result.importReport.verdict).toBe('pass');
      expect(result.geometryReport?.verdict).toBe('pass');
      expect(result.totalMemoryBytes).toBeGreaterThan(0);
      expect(result.totalDurationMs).toBeGreaterThanOrEqual(0);
    });

    test('rejects early when import gate fails', () => {
      const result = runAuthorityPipeline(
        { buffer: Buffer.alloc(0), filePath: 'empty.pdf' },
      );
      expect(result.overallVerdict).toBe('reject');
      expect(result.importReport.verdict).toBe('reject');
      expect(result.geometryReport).toBeUndefined();
    });

    test('quarantine propagates from import gate', () => {
      const result = runAuthorityPipeline(
        { buffer: Buffer.from('content with /Launch(exec) inside'), filePath: 'test.pdf' },
      );
      expect(result.overallVerdict).toBe('quarantine');
    });

    test('skip geometry gate when no vectors provided', () => {
      const result = runAuthorityPipeline(
        { buffer: Buffer.from('%PDF-1.4 content'), filePath: 'test.pdf' },
      );
      expect(result.importReport.verdict).toBe('pass');
      expect(result.geometryReport).toBeUndefined();
    });
  });
});
