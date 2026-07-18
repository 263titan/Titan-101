// @titan/geometry-authority — Bounds validation
export interface BoundsCheckResult {
  valid: boolean;
  issues: Array<{ code: string; message: string; severity: 'low' | 'medium' | 'high' | 'critical' }>;
}

export class BoundsChecker {
  checkPrintableBounds(
    points: Array<{ x: number; y: number }>,
    maxWidthMm: number,
    maxHeightMm: number,
  ): BoundsCheckResult {
    const issues: Array<BoundsCheckResult['issues'][0]> = [];

    if (points.length === 0) {
      issues.push({ code: 'EMPTY_PATH', message: 'No points to check', severity: 'critical' });
      return { valid: false, issues };
    }

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of points) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    }

    if (minX < 0 || minY < 0) {
      issues.push({ code: 'NEGATIVE_COORDINATES', message: `Path has negative coordinates (${minX}, ${minY})`, severity: 'medium' });
    }

    if (maxX > maxWidthMm) {
      issues.push({ code: 'EXCEEDS_MAX_WIDTH', message: `Path extends ${maxX.toFixed(2)}mm beyond max width of ${maxWidthMm}mm`, severity: 'high' });
    }

    if (maxY > maxHeightMm) {
      issues.push({ code: 'EXCEEDS_MAX_HEIGHT', message: `Path extends ${maxY.toFixed(2)}mm beyond max height of ${maxHeightMm}mm`, severity: 'high' });
    }

    return { valid: !issues.some(i => i.severity === 'critical' || i.severity === 'high'), issues };
  }
}
