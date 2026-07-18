import { createLogger, generateId, now } from '@titan/common';
import { PathChecker } from './checks/path-checks.js';
import { BoundsChecker } from './checks/bounds-checks.js';

const log = createLogger('geometry-authority');

export interface GeometryScanRequest {
  paths: Array<{ points: Array<{ x: number; y: number }>; closed?: boolean }>;
  maxWidthMm?: number;
  maxHeightMm?: number;
  maxNodes?: number;
  minFeatureSizeMm?: number;
}

export interface GeometryScanResponse {
  scanId: string;
  valid: boolean;
  totalPaths: number;
  totalPoints: number;
  issues: Array<{ code: string; message: string; severity: string; pathIndex?: number }>;
  scannedAt: string;
}

export class GeometryAuthority {
  private readonly pathChecker = new PathChecker();
  private readonly boundsChecker = new BoundsChecker();

  scanPaths(request: GeometryScanRequest): GeometryScanResponse {
    const scanId = generateId();
    const allIssues: GeometryScanResponse['issues'] = [];
    let totalPoints = 0;

    const { maxWidthMm = 3200, maxHeightMm = 32000, maxNodes = 500_000, minFeatureSizeMm = 0.3 } = request;

    for (let i = 0; i < request.paths.length; i++) {
      const path = request.paths[i]!;
      totalPoints += path.points.length;

      // Path integrity checks
      const pathResult = this.pathChecker.checkPath(path.points, {
        closed: path.closed,
        maxNodes,
        minFeatureSizeMm,
      });

      for (const issue of pathResult.issues) {
        allIssues.push({ ...issue, pathIndex: i });
      }

      // Self-intersection check (skip for very large paths to avoid O(n²))
      if (path.points.length <= 10000) {
        const intersectionResult = this.pathChecker.checkSelfIntersection(path.points);
        for (const issue of intersectionResult.issues) {
          allIssues.push({ ...issue, pathIndex: i });
        }
      }

      // Bounds check
      const boundsResult = this.boundsChecker.checkPrintableBounds(path.points, maxWidthMm, maxHeightMm);
      for (const issue of boundsResult.issues) {
        allIssues.push({ ...issue, pathIndex: i });
      }
    }

    const valid = !allIssues.some(i => i.severity === 'critical');
    log.info('Geometry scan complete', { scanId, paths: request.paths.length, totalPoints, issues: allIssues.length, valid });

    return {
      scanId,
      valid,
      totalPaths: request.paths.length,
      totalPoints,
      issues: allIssues,
      scannedAt: now(),
    };
  }
}

export default GeometryAuthority;
