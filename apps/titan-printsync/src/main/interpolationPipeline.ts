// ─────────────────────────────────────────────────────────────────────────────
// interpolationPipeline.ts — IPC bridge for tangential arc path interpolation.
// Connects the Rust truepath-engine tangential arc module to Electron IPC.
// Uses a pure TypeScript fallback when native modules are unavailable.
// ─────────────────────────────────────────────────────────────────────────────
import { ipcMain } from 'electron';
import { createLogger } from '@titan/common';

const log = createLogger('interpolationPipeline');

interface CutPoint {
  x: number;
  y: number;
  command: string;
  angle: number;
}

interface InterpolationResult {
  success: boolean;
  summary?: {
    originalNodes: number;
    interpolatedNodes: number;
    deltaInjected: number;
  };
  points?: CutPoint[];
  error?: string;
}

// ── Pure TypeScript Tangential Arc Interpolation Fallback ──────────────────

function headingAngle(from: CutPoint, to: CutPoint): number {
  return Math.atan2(to.y - from.y, to.x - from.x);
}

function normalizeAngle(angle: number): number {
  let a = angle % (2 * Math.PI);
  if (a < 0) a += 2 * Math.PI;
  return a;
}

function interpolateArcPoints(
  pPrev: CutPoint,
  pCurr: CutPoint,
  pNext: CutPoint,
  radiusMm: number,
  numSteps: number,
): CutPoint[] {
  const headingIn = headingAngle(pPrev, pCurr);
  const headingOut = headingAngle(pCurr, pNext);

  // Tangent distance from corner: r * tan(θ/2)
  let angleDelta = headingOut - headingIn;
  if (angleDelta > Math.PI) angleDelta -= 2 * Math.PI;
  if (angleDelta < -Math.PI) angleDelta += 2 * Math.PI;

  const halfAngle = Math.abs(angleDelta) / 2;
  const tangentDist = radiusMm * Math.tan(halfAngle);
  const maxTangent = Math.min(
    Math.hypot(pCurr.x - pPrev.x, pCurr.y - pPrev.y),
    Math.hypot(pNext.x - pCurr.x, pNext.y - pCurr.y),
  ) * 0.49;
  const td = Math.min(tangentDist, maxTangent);

  // Entry and exit points along the incoming/outgoing segments
  const entry = {
    x: pCurr.x - Math.cos(headingIn) * td,
    y: pCurr.y - Math.sin(headingIn) * td,
  };
  const exit = {
    x: pCurr.x + Math.cos(headingOut) * td,
    y: pCurr.y + Math.sin(headingOut) * td,
  };

  // Bisector direction (between -din and dout)
  const bisectX = -Math.cos(headingIn) + Math.cos(headingOut);
  const bisectY = -Math.sin(headingIn) + Math.sin(headingOut);
  const bisectLen = Math.hypot(bisectX, bisectY);
  if (bisectLen < 1e-12) return [];

  const cosHalf = Math.cos(halfAngle);
  const distToCenter = radiusMm / Math.max(cosHalf, 1e-10);
  const maxCenterDist = Math.min(
    Math.hypot(pCurr.x - pPrev.x, pCurr.y - pPrev.y),
    Math.hypot(pNext.x - pCurr.x, pNext.y - pCurr.y),
  ) * 0.9;
  const cd = Math.min(distToCenter, maxCenterDist);

  const center = {
    x: pCurr.x + (bisectX / bisectLen) * cd,
    y: pCurr.y + (bisectY / bisectLen) * cd,
  };

  // Start and end angles on the arc circle
  const startAngle = Math.atan2(entry.y - center.y, entry.x - center.x);
  const endAngle = Math.atan2(exit.y - center.y, exit.x - center.x);

  // Determine sweep
  const cross = Math.cos(headingIn) * Math.sin(headingOut) - Math.sin(headingIn) * Math.cos(headingOut);
  const clockwise = cross < 0;

  let sweep: number;
  if (clockwise) {
    sweep = startAngle - endAngle;
    if (sweep < 0) sweep += 2 * Math.PI;
  } else {
    sweep = endAngle - startAngle;
    if (sweep < 0) sweep += 2 * Math.PI;
  }

  if (sweep < 1e-6) return [];

  // Generate arc points
  const points: CutPoint[] = [];
  const steps = Math.max(3, Math.min(numSteps, 12));
  for (let s = 1; s <= steps; s++) {
    const t = s / steps;
    const angle = clockwise
      ? startAngle - sweep * t
      : startAngle + sweep * t;

    points.push({
      x: center.x + radiusMm * Math.cos(angle),
      y: center.y + radiusMm * Math.sin(angle),
      command: 'ARC_GLIDE_TO',
      angle: normalizeAngle(angle),
    });
  }

  return points;
}

function interpolateTangentialArcsTS(
  rawPoints: CutPoint[],
  angleThresholdDeg: number,
  arcRadiusMm: number,
): CutPoint[] {
  if (rawPoints.length < 3) return [...rawPoints];

  const thresholdRad = (angleThresholdDeg * Math.PI) / 180;
  const result: CutPoint[] = [rawPoints[0]!];

  for (let i = 1; i < rawPoints.length - 1; i++) {
    const pPrev = rawPoints[i - 1]!;
    const pCurr = rawPoints[i]!;
    const pNext = rawPoints[i + 1]!;

    if (pCurr.command !== 'CUT_TO') {
      result.push(pCurr);
      continue;
    }

    const headingIn = headingAngle(pPrev, pCurr);
    const headingOut = headingAngle(pCurr, pNext);
    let angleDelta = headingOut - headingIn;
    if (angleDelta > Math.PI) angleDelta -= 2 * Math.PI;
    if (angleDelta < -Math.PI) angleDelta += 2 * Math.PI;
    const absDelta = Math.abs(angleDelta);

    if (absDelta > thresholdRad && absDelta < Math.PI - 0.01) {
      // Inject pressure lean command before the arc
      result.push({
        ...pCurr,
        command: 'PRESSURE_LEAN',
        angle: headingIn,
      });

      // Generate arc interpolation points
      const arcPoints = interpolateArcPoints(pPrev, pCurr, pNext, arcRadiusMm, 5);
      result.push(...arcPoints);
    } else {
      result.push(pCurr);
    }
  }

  // Always include the last point
  result.push(rawPoints[rawPoints.length - 1]!);
  return result;
}

// ── IPC Handler Registration ───────────────────────────────────────────────

export function setupInterpolationHandlers(): void {
  ipcMain.handle(
    'truepath:interpolate-arcs',
    async (_event, payload: {
      points: CutPoint[];
      threshold: number;
      radius: number;
    }): Promise<InterpolationResult> => {
      try {
        const smoothedPoints = interpolateTangentialArcsTS(
          payload.points,
          payload.threshold ?? 45,
          payload.radius ?? 0.35,
        );

        log.info('Tangential arc interpolation complete', {
          original: payload.points.length,
          result: smoothedPoints.length,
          delta: smoothedPoints.length - payload.points.length,
        });

        return {
          success: true,
          summary: {
            originalNodes: payload.points.length,
            interpolatedNodes: smoothedPoints.length,
            deltaInjected: smoothedPoints.length - payload.points.length,
          },
          points: smoothedPoints,
        };
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        log.error('Arc interpolation failed', new Error(msg));
        return { success: false, error: msg };
      }
    },
  );

  log.info('TruePath interpolation IPC handlers registered');
}
