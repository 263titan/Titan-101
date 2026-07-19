// ─────────────────────────────────────────────────────────────────────────────
// TitanDaemon — Authority Gate Validation Pipeline
// Two-gate sequential validation: Import Authority (file integrity, format,
// macros) → Geometry Authority (vector validity, bounds, degeneracies).
// Blocks corrupted vectors from reaching the Rust/C++ engines.
// ─────────────────────────────────────────────────────────────────────────────
import crypto from 'crypto';



// ── Helpers ──────────────────────────────────────────────────────────────────
function now(): string {
  return new Date().toISOString();
}



// ── Types ────────────────────────────────────────────────────────────────────

export type AuthorityGateName = 'import' | 'geometry';

export type AuthorityVerdict = 'pass' | 'reject' | 'quarantine';

export interface AuthorityReport {
  gate: AuthorityGateName;
  verdict: AuthorityVerdict;
  securityHash: string;
  checks: AuthorityCheck[];
  inferredMemoryBytes: number;
  timestamp: string;
  durationMs: number;
  reason?: string;
}

export interface AuthorityCheck {
  name: string;
  passed: boolean;
  detail?: string;
}

export interface ImportAuthorityInput {
  buffer: Buffer;
  filePath: string;
  expectedFormat?: FileFormat;
}

export interface GeometryAuthorityInput {
  vectors: Array<{ x: number; y: number; command: string }>;
  widthMm: number;
  heightMm: number;
  sourceHash: string;
}

export type FileFormat = 'pdf' | 'ai' | 'eps' | 'svg' | 'dxf' | 'tiff' | 'png' | 'jpg' | 'bmp' | 'unknown';

// ── Format Signatures ────────────────────────────────────────────────────────

const FORMAT_SIGNATURES: Record<string, { magic: Buffer; offset: number }[]> = {
  pdf: [{ magic: Buffer.from('%PDF'), offset: 0 }],
  ai: [{ magic: Buffer.from('%!PS-Adobe'), offset: 0 }],
  eps: [{ magic: Buffer.from('%!PS-Adobe'), offset: 0 }],
  svg: [{ magic: Buffer.from('<?xml'), offset: 0 }, { magic: Buffer.from('<svg'), offset: 0 }],
  dxf: [{ magic: Buffer.from('  0\r\nSECTION\r\n'), offset: 0 }],
  png: [{ magic: Buffer.from([0x89, 0x50, 0x4e, 0x47]), offset: 0 }],
  jpg: [{ magic: Buffer.from([0xff, 0xd8, 0xff]), offset: 0 }],
  tiff: [{ magic: Buffer.from([0x49, 0x49, 0x2a, 0x00]), offset: 0 }, { magic: Buffer.from([0x4d, 0x4d, 0x00, 0x2a]), offset: 0 }],
};

// ── Dangerous Macro Patterns ─────────────────────────────────────────────────
const MACRO_PATTERNS: Array<{ pattern: RegExp; name: string }> = [
  { pattern: /\/JavaScript\s*\(.*eval\s*\(/i, name: 'embedded-eval-javascript' },
  { pattern: /\/JavaScript\s*.*\bexec\s*\(/i, name: 'embedded-exec-javascript' },
  { pattern: /\/Launch\s*\(/i, name: 'launch-command' },
  { pattern: /\/FileSpec\s*<<.*\/F\s*\(.*http/i, name: 'remote-file-reference' },
  { pattern: /<script\b[^>]*>/i, name: 'embedded-html-script' },
  { pattern: /\/Import\s*<<.*\/F\s*\(/i, name: 'import-file-spec' },
];

// ── Geometry Sanity Constants ────────────────────────────────────────────────
const MAX_PATH_POINTS = 50_000_000;
const MAX_PATH_LENGTH_MM = 500_000;
const MAX_PATH_COMMANDS = ['M', 'L', 'C', 'Q', 'Z', 'm', 'l', 'c', 'q', 'z', 'A', 'a'];

// ── Import Authority ─────────────────────────────────────────────────────────

export function validateImportAuthority(input: ImportAuthorityInput): AuthorityReport {
  const start = Date.now();
  const checks: AuthorityCheck[] = [];
  let verdict: AuthorityVerdict = 'pass';
  let reason: string | undefined;

  // 1. Non-empty buffer
  const hasContent = input.buffer.byteLength > 0;
  checks.push({ name: 'non-empty-buffer', passed: hasContent });
  if (!hasContent) {
    verdict = 'reject';
    reason = 'Empty file buffer';
  }

  // 2. Minimum size (header must be at least 4 bytes)
  const hasMinSize = input.buffer.byteLength >= 4;
  checks.push({ name: 'minimum-size', passed: hasMinSize });
  if (!hasMinSize && verdict !== 'reject') {
    verdict = 'reject';
    reason = 'File too small to contain valid header';
  }

  // 3. Format signature detection
  const detectedFormat = detectFormat(input.buffer);
  checks.push({ name: 'format-detected', passed: detectedFormat !== 'unknown', detail: detectedFormat });

  if (input.expectedFormat && input.expectedFormat !== 'unknown' && detectedFormat !== input.expectedFormat && detectedFormat !== 'unknown') {
    checks.push({
      name: 'format-mismatch',
      passed: false,
      detail: `Expected ${input.expectedFormat}, detected ${detectedFormat}`,
    });
    verdict = 'quarantine';
    reason = `Format mismatch: expected ${input.expectedFormat}, detected ${detectedFormat}`;
  } else {
    checks.push({ name: 'format-match', passed: true });
  }

  // 4. Security: scan for dangerous macros
  const macroScan = scanForMacros(input.buffer);
  checks.push({ name: 'macro-scan', passed: macroScan.clean, detail: macroScan.found.join(', ') || 'clean' });
  if (!macroScan.clean) {
    verdict = 'quarantine';
    reason = `Dangerous macros detected: ${macroScan.found.join(', ')}`;
  }

  // 5. File size sanity (reject absurdly large files)
  const MAX_FILE_SIZE = 4 * 1024 * 1024 * 1024; // 4 GB
  const sizeOk = input.buffer.byteLength <= MAX_FILE_SIZE;
  checks.push({ name: 'size-sanity', passed: sizeOk, detail: `${(input.buffer.byteLength / 1024 / 1024).toFixed(1)} MB` });
  if (!sizeOk && verdict !== 'reject') {
    verdict = 'reject';
    reason = 'File exceeds maximum allowed size (4 GB)';
  }

  // 6. Security hash
  const securityHash = crypto.createHash('sha256').update(input.buffer).digest('hex');

  // 7. Memory allocation estimate (4x uncompressed for RGBA processing)
  const inferredMemoryBytes = input.buffer.byteLength * 4;

  return {
    gate: 'import',
    verdict,
    securityHash,
    checks,
    inferredMemoryBytes,
    timestamp: now(),
    durationMs: Date.now() - start,
    reason,
  };
}

// ── Geometry Authority ───────────────────────────────────────────────────────

export function validateGeometryAuthority(input: GeometryAuthorityInput): AuthorityReport {
  const start = Date.now();
  const checks: AuthorityCheck[] = [];
  let verdict: AuthorityVerdict = 'pass';
  let reason: string | undefined;

  // 1. Non-empty vectors
  const hasVectors = input.vectors.length > 0;
  checks.push({ name: 'non-empty-vectors', passed: hasVectors });
  if (!hasVectors) {
    verdict = 'reject';
    reason = 'No vector paths to validate';
  }

  // 2. Path count sanity
  const pathCountOk = input.vectors.length <= MAX_PATH_POINTS;
  checks.push({ name: 'path-count-sanity', passed: pathCountOk, detail: `${input.vectors.length} points` });
  if (!pathCountOk) {
    verdict = 'reject';
    reason = `Too many path points: ${input.vectors.length} > ${MAX_PATH_POINTS}`;
  }

  // 3. Canvas dimensions sanity
  const dimsOk = input.widthMm > 0 && input.heightMm > 0
    && input.widthMm <= MAX_PATH_LENGTH_MM && input.heightMm <= MAX_PATH_LENGTH_MM;
  checks.push({
    name: 'canvas-dimensions',
    passed: dimsOk,
    detail: `${input.widthMm.toFixed(1)} × ${input.heightMm.toFixed(1)} mm`,
  });
  if (!dimsOk) {
    verdict = 'reject';
    reason = `Invalid canvas dimensions: ${input.widthMm} × ${input.heightMm} mm`;
  }

  // 4. NaN/Infinity coordinate scan
  let nanCount = 0;
  let infCount = 0;
  for (const pt of input.vectors) {
    if (Number.isNaN(pt.x) || Number.isNaN(pt.y)) nanCount++;
    if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) infCount++;
  }
  const coordsOk = nanCount === 0 && infCount === 0;
  checks.push({
    name: 'coordinate-finite',
    passed: coordsOk,
    detail: nanCount > 0 ? `${nanCount} NaN` : infCount > 0 ? `${infCount} Infinity` : 'all finite',
  });
  if (!coordsOk) {
    verdict = 'reject';
    reason = `Found ${nanCount} NaN and ${infCount} Infinity coordinates`;
  }

  // 5. Command validity
  const badCommands = input.vectors.filter(pt => !MAX_PATH_COMMANDS.includes(pt.command));
  const commandsOk = badCommands.length === 0;
  checks.push({
    name: 'valid-commands',
    passed: commandsOk,
    detail: commandsOk ? 'all valid' : `${badCommands.length} invalid commands`,
  });
  if (!commandsOk) {
    verdict = 'quarantine';
    reason = `${badCommands.length} vector points have unrecognized commands`;
  }

  // 6. Bounds check — all points within canvas (with generous margin)
  const margin = 100; // mm — allow some bleed
  let outOfBounds = 0;
  for (const pt of input.vectors) {
    if (pt.x < -margin || pt.x > input.widthMm + margin
      || pt.y < -margin || pt.y > input.heightMm + margin) {
      outOfBounds++;
    }
  }
  const boundsOk = outOfBounds === 0 || outOfBounds / input.vectors.length < 0.01;
  checks.push({
    name: 'bounds-check',
    passed: boundsOk,
    detail: outOfBounds > 0 ? `${outOfBounds} out of bounds (<1%)` : 'all within canvas',
  });
  if (!boundsOk) {
    verdict = 'quarantine';
    reason = `${outOfBounds} points outside canvas bounds`;
  }

  // 7. Degenerate path detection (zero-length segments)
  let degenerateSegments = 0;
  for (let i = 1; i < input.vectors.length; i++) {
    const prev = input.vectors[i - 1]!;
    const curr = input.vectors[i]!;
    if (prev.command !== 'M' && curr.command !== 'M') {
      const dx = curr.x - prev.x;
      const dy = curr.y - prev.y;
      if (dx === 0 && dy === 0) degenerateSegments++;
    }
  }
  const degenerateOk = degenerateSegments / Math.max(input.vectors.length, 1) < 0.1;
  checks.push({
    name: 'degenerate-segments',
    passed: degenerateOk,
    detail: `${degenerateSegments} zero-length segments`,
  });
  if (!degenerateOk && verdict !== 'reject') {
    verdict = 'quarantine';
    reason = `High ratio of degenerate segments: ${degenerateSegments}/${input.vectors.length}`;
  }

  // Memory footprint estimate for geometry buffers
  const inferredMemoryBytes = input.vectors.length * 32; // x, y, command + metadata

  return {
    gate: 'geometry',
    verdict,
    securityHash: input.sourceHash,
    checks,
    inferredMemoryBytes,
    timestamp: now(),
    durationMs: Date.now() - start,
    reason,
  };
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function detectFormat(buffer: Buffer): FileFormat {
  for (const [format, signatures] of Object.entries(FORMAT_SIGNATURES)) {
    for (const sig of signatures) {
      if (buffer.byteLength >= sig.offset + sig.magic.byteLength) {
        if (buffer.subarray(sig.offset, sig.offset + sig.magic.byteLength).equals(sig.magic)) {
          return format as FileFormat;
        }
      }
    }
  }
  return 'unknown';
}

function scanForMacros(buffer: Buffer): { clean: boolean; found: string[] } {
  const text = buffer.toString('utf-8', 0, Math.min(buffer.byteLength, 1_000_000));
  const found: string[] = [];
  for (const { pattern, name } of MACRO_PATTERNS) {
    if (pattern.test(text)) {
      found.push(name);
    }
  }
  return { clean: found.length === 0, found };
}

// ── Sequential Authority Gate Runner ─────────────────────────────────────────

export interface FullAuthorityResult {
  importReport: AuthorityReport;
  geometryReport?: AuthorityReport;
  overallVerdict: AuthorityVerdict;
  totalMemoryBytes: number;
  totalDurationMs: number;
}

export function runAuthorityPipeline(
  importInput: ImportAuthorityInput,
  geometryInput?: GeometryAuthorityInput,
): FullAuthorityResult {
  const start = Date.now();

  // Gate 1: Import Authority
  const importReport = validateImportAuthority(importInput);
  if (importReport.verdict === 'reject') {
    return {
      importReport,
      overallVerdict: 'reject',
      totalMemoryBytes: importReport.inferredMemoryBytes,
      totalDurationMs: Date.now() - start,
    };
  }

  // Gate 2: Geometry Authority (only if vectors provided)
  let geometryReport: AuthorityReport | undefined;
  if (geometryInput) {
    geometryReport = validateGeometryAuthority(geometryInput);
    if (geometryReport.verdict === 'reject') {
      return {
        importReport,
        geometryReport,
        overallVerdict: 'reject',
        totalMemoryBytes: importReport.inferredMemoryBytes + geometryReport.inferredMemoryBytes,
        totalDurationMs: Date.now() - start,
      };
    }
  }

  // Combine verdicts (quarantine if either quarantined, else pass)
  const overallVerdict: AuthorityVerdict =
    importReport.verdict === 'quarantine' || geometryReport?.verdict === 'quarantine'
      ? 'quarantine'
      : 'pass';

  return {
    importReport,
    geometryReport,
    overallVerdict,
    totalMemoryBytes: importReport.inferredMemoryBytes + (geometryReport?.inferredMemoryBytes ?? 0),
    totalDurationMs: Date.now() - start,
  };
}
