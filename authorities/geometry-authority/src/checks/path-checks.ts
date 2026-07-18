// @titan/geometry-authority — Path integrity checks
export interface Point2D { x: number; y: number; }

export interface PathIntegrityResult {
  valid: boolean;
  issues: PathIssue[];
}

export interface PathIssue {
  code: string;
  message: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  location?: { segmentIndex: number; point?: Point2D };
}

export class PathChecker {
  checkPath(points: Point2D[], options: { closed?: boolean; maxNodes?: number; minFeatureSizeMm?: number } = {}): PathIntegrityResult {
    const issues: PathIssue[] = [];
    const { closed = false, maxNodes = 500_000, minFeatureSizeMm = 0.3 } = options;

    // Check for empty or degenerate paths
    if (points.length < 2) {
      issues.push({ code: 'DEGENERATE_PATH', message: 'Path has fewer than 2 points', severity: 'critical' });
      return { valid: false, issues };
    }

    // Check node count limit
    if (points.length > maxNodes) {
      issues.push({ code: 'EXCESSIVE_NODES', message: `Path has ${points.length} nodes, exceeding limit of ${maxNodes}`, severity: 'high' });
    }

    // Check for zero-length segments
    for (let i = 0; i < points.length - 1; i++) {
      const dx = points[i + 1]!.x - points[i]!.x;
      const dy = points[i + 1]!.y - points[i]!.y;
      const len = Math.sqrt(dx * dx + dy * dy);
      if (len < 1e-10) {
        issues.push({
          code: 'ZERO_LENGTH_SEGMENT',
          message: `Zero-length segment at index ${i}`,
          severity: 'medium',
          location: { segmentIndex: i, point: points[i] },
        });
      }
    }

    // Check for features below minimum size
    if (minFeatureSizeMm > 0) {
      for (let i = 0; i < points.length - 1; i++) {
        const dx = points[i + 1]!.x - points[i]!.x;
        const dy = points[i + 1]!.y - points[i]!.y;
        const len = Math.sqrt(dx * dx + dy * dy);
        if (len > 0 && len < minFeatureSizeMm) {
          issues.push({
            code: 'UNDERSIZE_FEATURE',
            message: `Feature at segment ${i} is ${len.toFixed(4)}mm, below minimum ${minFeatureSizeMm}mm`,
            severity: 'low',
            location: { segmentIndex: i, point: points[i] },
          });
          break; // Only report once
        }
      }
    }

    // Check for duplicate consecutive points
    let dupCount = 0;
    for (let i = 0; i < points.length - 1; i++) {
      if (points[i]!.x === points[i + 1]!.x && points[i]!.y === points[i + 1]!.y) {
        dupCount++;
      }
    }
    if (dupCount > 0) {
      issues.push({
        code: 'DUPLICATE_POINTS',
        message: `Path has ${dupCount} duplicate consecutive points`,
        severity: 'medium',
      });
    }

    // Check open/closed consistency
    if (closed && points.length > 2) {
      const first = points[0]!;
      const last = points[points.length - 1]!;
      const dx = last.x - first.x;
      const dy = last.y - first.y;
      const gap = Math.sqrt(dx * dx + dy * dy);
      if (gap > 0.01) {
        issues.push({
          code: 'OPEN_CLOSED_MISMATCH',
          message: `Path marked as closed but endpoints are ${gap.toFixed(4)}mm apart`,
          severity: 'high',
        });
      }
    }

    const valid = !issues.some(i => i.severity === 'critical');
    return { valid, issues };
  }

  checkSelfIntersection(points: Point2D[]): PathIntegrityResult {
    const issues: PathIssue[] = [];
    const n = points.length;

    // Simple O(n²) segment-segment intersection check
    for (let i = 0; i < n - 1; i++) {
      for (let j = i + 2; j < n - 1; j++) {
        // Skip adjacent segments
        if (j === i + 1) continue;

        const a0 = points[i]!, a1 = points[i + 1]!;
        const b0 = points[j]!, b1 = points[j + 1]!;

        if (segmentsIntersect(a0, a1, b0, b1)) {
          issues.push({
            code: 'SELF_INTERSECTION',
            message: `Self-intersection detected between segments ${i} and ${j}`,
            severity: 'high',
            location: { segmentIndex: i },
          });
          if (issues.length > 10) {
            return { valid: false, issues };
          }
        }
      }
    }

    return { valid: issues.length === 0, issues };
  }
}

function segmentsIntersect(a0: Point2D, a1: Point2D, b0: Point2D, b1: Point2D): boolean {
  const d1x = a1.x - a0.x, d1y = a1.y - a0.y;
  const d2x = b1.x - b0.x, d2y = b1.y - b0.y;
  const cross = d1x * d2y - d1y * d2x;
  if (Math.abs(cross) < 1e-12) return false;

  const r = ((b0.x - a0.x) * d2y - (b0.y - a0.y) * d2x) / cross;
  const s = ((b0.x - a0.x) * d1y - (b0.y - a0.y) * d1x) / cross;
  return r > 1e-10 && r < 1.0 - 1e-10 && s > 1e-10 && s < 1.0 - 1e-10;
}
