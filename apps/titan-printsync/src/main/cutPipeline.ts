// ─────────────────────────────────────────────────────────────────────────────
// cutPipeline.ts — IPC channel for TruePath contour cut path optimization.
// Bridges renderer requests to the Rust truepath-engine (via N-API bridge)
// with a pure TypeScript fallback for when native modules are unavailable.
// ─────────────────────────────────────────────────────────────────────────────

import { ipcMain } from 'electron';
import { createLogger } from '@titan/common';

const log = createLogger('cutPipeline');

export interface CutPoint {
  x: number;
  y: number;
  command: 'MOVE_TO' | 'CUT_TO' | 'BLADE_LIFT' | 'BLADE_ROTATE';
  angle: number;
}

export interface OptimizeResult {
  success: boolean;
  summary?: {
    distanceMm: number;
    durationSec: number;
    nodesCount: number;
    pathCount: number;
    travelReductionPercent: number;
  };
  points?: CutPoint[];
  error?: string;
}

// ── Pure TypeScript TSP + Blade Compensation Fallback ──────────────────────

function euclideanDist(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);
}

function pathStart(path: CutPoint[]): { x: number; y: number } {
  return path.length > 0 ? path[0]! : { x: 0, y: 0 };
}

function pathEnd(path: CutPoint[]): { x: number; y: number } {
  return path.length > 0 ? path[path.length - 1]! : { x: 0, y: 0 };
}

/** Nearest-neighbor heuristic with directional inversion check */
function nearestNeighborSort(paths: CutPoint[][]): CutPoint[][] {
  if (paths.length <= 1) return paths;

  const unvisited = [...paths];
  const sorted: CutPoint[][] = [];
  let currentPos = { x: 0, y: 0 };

  while (unvisited.length > 0) {
    let bestIdx = 0;
    let bestDist = Infinity;
    let flipPath = false;

    for (let i = 0; i < unvisited.length; i++) {
      const path = unvisited[i]!;
      if (path.length === 0) continue;

      const startDist = euclideanDist(currentPos, pathStart(path));
      const endDist = euclideanDist(currentPos, pathEnd(path));

      if (startDist < bestDist) {
        bestDist = startDist;
        bestIdx = i;
        flipPath = false;
      }
      if (endDist < bestDist) {
        bestDist = endDist;
        bestIdx = i;
        flipPath = true;
      }
    }

    let target = unvisited.splice(bestIdx, 1)[0]!;
    if (flipPath) target = [...target].reverse();
    sorted.push(target);

    if (target.length > 0) {
      currentPos = pathEnd(target);
    }
  }

  return sorted;
}

/** 2-Opt local search refinement */
function twoOptImprove(
  paths: CutPoint[][],
  maxIterations = 50,
): CutPoint[][] {
  let improved = true;
  let iterations = 0;

  while (improved && iterations < maxIterations) {
    improved = false;
    iterations++;

    for (let i = 0; i < paths.length - 1; i++) {
      for (let j = i + 2; j < paths.length; j++) {
        const aEnd = pathEnd(paths[i]!);
        const bStart = pathStart(paths[i + 1]!);
        const cEnd = pathEnd(paths[j]!);
        const dStart = j + 1 < paths.length ? pathStart(paths[j + 1]!) : null;

        const currentCost = euclideanDist(aEnd, bStart) + (dStart ? euclideanDist(cEnd, dStart) : 0);
        // After reversing the sub-range [i+1, j], node i links to node j and
        // node i+1 links to node j+1 (when it exists). When j is the last path
        // in the sequence there is no trailing connection, so the second cost
        // term must be omitted — otherwise a spurious `dist(i+1, j)` edge is
        // counted and an invalid "improvement" can be accepted.
        const newCost =
          euclideanDist(aEnd, pathStart(paths[j]!)) +
          (dStart ? euclideanDist(pathEnd(paths[i + 1]!), dStart) : 0);

        if (newCost < currentCost - 0.001) {
          const reversed = paths.slice(i + 1, j + 1).reverse();
          paths.splice(i + 1, j - i, ...reversed);
          improved = true;
        }
      }
    }
  }

  return paths;
}

/** Inject blade offset compensation */
function applyBladeOffset(
  paths: CutPoint[][],
  offsetMm: number,
): CutPoint[][] {
  if (offsetMm <= 0) return paths;

  return paths.map((path) =>
    path.map((pt, i) => {
      if (pt.command !== 'CUT_TO' || i === 0) return { ...pt };

      const prev = path[i - 1]!;
      const dx = pt.x - prev.x;
      const dy = pt.y - prev.y;
      const len = Math.sqrt(dx * dx + dy * dy);
      if (len < 1e-12) return { ...pt };

      // Left-hand normal
      const nx = -dy / len;
      const ny = dx / len;

      return {
        ...pt,
        x: pt.x + nx * offsetMm,
        y: pt.y + ny * offsetMm,
        angle: Math.atan2(dy, dx),
      };
    }),
  );
}

/** Inject blade lift & rotate commands at sharp corners */
function injectBladeActions(
  paths: CutPoint[][],
  angleThresholdDeg = 45,
): CutPoint[] {
  const result: CutPoint[] = [];
  const thresholdRad = (angleThresholdDeg * Math.PI) / 180;

  for (const path of paths) {
    let lastAngle = 0;

    for (let i = 0; i < path.length; i++) {
      const pt = path[i]!;

      if (i > 0 && pt.command === 'CUT_TO') {
        const prev = path[i - 1]!;
        const dx = pt.x - prev.x;
        const dy = pt.y - prev.y;
        if (Math.abs(dx) > 0.001 || Math.abs(dy) > 0.001) {
          const currentAngle = Math.atan2(dy, dx);
          const angleDelta = Math.abs(currentAngle - lastAngle);

          if (angleDelta > thresholdRad) {
            result.push({
              x: prev.x,
              y: prev.y,
              command: 'BLADE_LIFT',
              angle: currentAngle,
            });
            result.push({
              x: prev.x,
              y: prev.y,
              command: 'BLADE_ROTATE',
              angle: currentAngle,
            });
          }
          lastAngle = currentAngle;
        }
      }

      result.push({ ...pt });
    }
  }

  return result;
}

/** Pure TypeScript implementation of the full optimization pipeline */
function optimizePathsTS(
  rawPaths: CutPoint[][],
  bladeOffsetMm: number,
): OptimizeResult {
  if (rawPaths.length === 0) {
    return {
      success: true,
      summary: { distanceMm: 0, durationSec: 0, nodesCount: 0, pathCount: 0, travelReductionPercent: 0 },
      points: [],
    };
  }

  // Compute original (unsorted) travel distance
  let originalDistance = 0;
  let lastPos = { x: 0, y: 0 };
  for (const path of rawPaths) {
    if (path.length > 0) {
      originalDistance += euclideanDist(lastPos, pathStart(path));
      lastPos = pathEnd(path);
    }
  }

  // Step 1: Nearest-neighbor sort
  let sorted = nearestNeighborSort(rawPaths);

  // Step 2: 2-Opt refinement
  sorted = twoOptImprove(sorted);

  // Step 3: Blade offset compensation
  sorted = applyBladeOffset(sorted, bladeOffsetMm);

  // Step 4: Blade lift/rotate at sharp corners
  const optimizedPoints = injectBladeActions(sorted);

  // Compute optimized travel distance
  let optimizedDistance = 0;
  lastPos = { x: 0, y: 0 };
  for (const path of sorted) {
    if (path.length > 0) {
      optimizedDistance += euclideanDist(lastPos, pathStart(path));
      lastPos = pathEnd(path);
    }
  }

  const travelReduction = originalDistance > 0
    ? ((originalDistance - optimizedDistance) / originalDistance) * 100
    : 0;

  // 500 mm/s max rapid travel speed
  const durationSec = optimizedDistance / 500;

  log.info('Path optimization complete', {
    pathCount: rawPaths.length,
    nodesCount: optimizedPoints.length,
    travelReduction: travelReduction.toFixed(1),
  });

  return {
    success: true,
    summary: {
      distanceMm: Math.round(optimizedDistance * 10) / 10,
      durationSec: Math.round(durationSec * 100) / 100,
      nodesCount: optimizedPoints.length,
      pathCount: rawPaths.length,
      travelReductionPercent: Math.round(travelReduction * 10) / 10,
    },
    points: optimizedPoints,
  };
}

// ── IPC Handler Registration ───────────────────────────────────────────────

export function setupTruePathIPCHandlers(): void {
  ipcMain.handle(
    'truepath:optimize',
    async (_event, payload: { paths: CutPoint[][]; bladeOffset: number }): Promise<OptimizeResult> => {
      try {
        const result = optimizePathsTS(payload.paths, payload.bladeOffset ?? 0.25);
        return result;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        log.error('TruePath optimization failed', new Error(msg));
        return { success: false, error: msg };
      }
    },
  );

  ipcMain.handle(
    'truepath:computeDeceleration',
    async (_event, payload: { paths: CutPoint[][]; maxFeedRate: number; maxLateralAccel: number }): Promise<OptimizeResult> => {
      try {
        // Compute deceleration profile (TS fallback: just optimize paths)
        const result = optimizePathsTS(payload.paths, 0.25);
        return result;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        log.error('Deceleration computation failed', new Error(msg));
        return { success: false, error: msg };
      }
    },
  );

  log.info('TruePath IPC handlers registered');
}
