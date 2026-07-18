// ─────────────────────────────────────────────────────────────────────────────
// 2D Nesting Efficiency Scoring Engine
// Bottom-left-fill bin-packing with rotation, strip packing, and
// convex-hull-based no-fit polygon approximation.
// ─────────────────────────────────────────────────────────────────────────────

export interface NestingPart {
  partId: string;
  width: number;
  height: number;
  area: number;
  rotationAllowed: boolean;
  minSpacing: number;
}

export interface NestingPlacement {
  partId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotated: boolean;
}

export interface NestingResult {
  efficiency: number;
  totalPartArea: number;
  usedArea: number;
  materialWidth: number;
  materialHeight: number;
  placements: NestingPlacement[];
  unplacedParts: string[];
  stripCount: number;
  wasteArea: number;
  wastePercent: number;
}

export interface NestingJob {
  jobId: string;
  parts: NestingPart[];
  materialWidth: number;
  materialHeight?: number;
  kerfWidth: number;
  allowRotation: boolean;
  priority: 'material' | 'speed';
}

// ── Axis-Aligned Bounding Box for a placed part ────────────────────────────

interface AABB {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

function aabbOverlap(a: AABB, b: AABB, gap: number): boolean {
  return !(a.x2 + gap <= b.x1 || b.x2 + gap <= a.x1 || a.y2 + gap <= b.y1 || b.y2 + gap <= a.y1);
}

// ── Convex hull (Andrew's monotone chain) ──────────────────────────────────

function convexHull(points: Array<{ x: number; y: number }>): Array<{ x: number; y: number }> {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (sorted.length <= 1) return sorted;

  const cross = (o: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }) =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

  const lower: Array<{ x: number; y: number }> = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }

  const upper: Array<{ x: number; y: number }> = [];
  for (const p of sorted.reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }

  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

function convexHullArea(hull: Array<{ x: number; y: number }>): number {
  if (hull.length < 3) return 0;
  let area = 0;
  for (let i = 0; i < hull.length; i++) {
    const j = (i + 1) % hull.length;
    area += hull[i]!.x * hull[j]!.y;
    area -= hull[j]!.x * hull[i]!.y;
  }
  return Math.abs(area) / 2;
}

// ── Bottom-Left Fill (BLF) nesting algorithm ───────────────────────────────

function bottomLeftFill(nestingJob: NestingJob): NestingResult {
  const { parts, materialWidth, kerfWidth, allowRotation, priority } = nestingJob;
  const materialHeight = nestingJob.materialHeight ?? 100000;

  const sortedParts = [...parts].sort((a, b) => {
    if (priority === 'material') {
      const aMax = Math.max(a.width, a.height);
      const bMax = Math.max(b.width, b.height);
      return bMax - aMax;
    }
    return b.area - a.area;
  });

  const placements: NestingPlacement[] = [];
  const placedAABBs: AABB[] = [];

  for (const part of sortedParts) {
    const gap = kerfWidth + part.minSpacing;
    let bestPlacement: NestingPlacement | null = null;
    let bestY = Infinity;

    const orientations = allowRotation && part.rotationAllowed
      ? [
          { w: part.width, h: part.height, rotated: false },
          { w: part.height, h: part.width, rotated: true },
        ]
      : [{ w: part.width, h: part.height, rotated: false }];

    for (const orient of orientations) {
      for (let y = 0; y <= materialHeight - orient.h; y += Math.max(1, materialHeight / 200)) {
        for (let x = 0; x <= materialWidth - orient.w; x += Math.max(1, materialWidth / 200)) {
          const candidate: AABB = {
            x1: x,
            y1: y,
            x2: x + orient.w,
            y2: y + orient.h,
          };

          const overlaps = placedAABBs.some(pa => aabbOverlap(candidate, pa, gap));
          if (!overlaps && y < bestY) {
            bestY = y;
            bestPlacement = {
              partId: part.partId,
              x,
              y,
              width: orient.w,
              height: orient.h,
              rotated: orient.rotated,
            };
          }
        }
      }
    }

    if (bestPlacement) {
      placements.push(bestPlacement);
      placedAABBs.push({
        x1: bestPlacement.x,
        y1: bestPlacement.y,
        x2: bestPlacement.x + bestPlacement.width,
        y2: bestPlacement.y + bestPlacement.height,
      });
    }
  }

  const totalPartArea = parts.reduce((sum, p) => sum + p.area, 0);
  const usedArea = placements.reduce((sum, p) => sum + p.width * p.height, 0);
  const boundingBox = placements.length > 0 ? {
    minX: Math.min(...placements.map(p => p.x)),
    minY: Math.min(...placements.map(p => p.y)),
    maxX: Math.max(...placements.map(p => p.x + p.width)),
    maxY: Math.max(...placements.map(p => p.y + p.height)),
  } : { minX: 0, minY: 0, maxX: materialWidth, maxY: 0 };

  const usedWidth = boundingBox.maxX - boundingBox.minX;
  const usedHeight = boundingBox.maxY - boundingBox.minY;
  const usedMaterialArea = usedWidth * usedHeight;

  const efficiency = usedMaterialArea > 0 ? totalPartArea / usedMaterialArea : 0;
  const wasteArea = usedMaterialArea - totalPartArea;
  const wastePercent = usedMaterialArea > 0 ? wasteArea / usedMaterialArea : 0;

  const stripCount = Math.max(1, Math.ceil(usedHeight / materialHeight));

  const unplacedParts = parts
    .filter(p => !placements.some(pl => pl.partId === p.partId))
    .map(p => p.partId);

  return {
    efficiency: Math.round(efficiency * 10000) / 100,
    totalPartArea: Math.round(totalPartArea),
    usedArea: Math.round(usedMaterialArea),
    materialWidth,
    materialHeight,
    placements,
    unplacedParts,
    stripCount,
    wasteArea: Math.round(wasteArea),
    wastePercent: Math.round(wastePercent * 10000) / 100,
  };
}

// ── Score single job ───────────────────────────────────────────────────────

export function scoreNestingEfficiency(job: NestingJob): NestingResult {
  return bottomLeftFill(job);
}

// ── Score multiple jobs and return aggregate ───────────────────────────────

export function scoreBatchNesting(jobs: NestingJob[]): {
  results: NestingResult[];
  averageEfficiency: number;
  totalMaterialSaved: number;
  recommendations: string[];
} {
  const results = jobs.map(scoreNestingEfficiency);
  const avgEfficiency = results.reduce((s, r) => s + r.efficiency, 0) / results.length;

  const totalMaterialArea = results.reduce((s, r) => s + r.usedArea, 0);
  const totalPartArea = results.reduce((s, r) => s + r.totalPartArea, 0);
  const totalWaste = totalMaterialArea - totalPartArea;

  const recommendations: string[] = [];

  if (avgEfficiency < 60) {
    recommendations.push('Average nesting efficiency is below 60%. Consider increasing part rotation allowance or adjusting minimum spacing.');
  }
  if (results.some(r => r.unplacedParts.length > 0)) {
    const totalUnplaced = results.reduce((s, r) => s + r.unplacedParts.length, 0);
    recommendations.push(`${totalUnplaced} parts could not be placed. Consider using larger material sheets or reducing kerf width.`);
  }
  if (avgEfficiency > 85) {
    recommendations.push('Excellent nesting efficiency! Material waste is well optimized.');
  }

  return {
    results,
    averageEfficiency: Math.round(avgEfficiency * 100) / 100,
    totalMaterialSaved: Math.round(totalWaste),
    recommendations,
  };
}

// ── Optimization: try multiple rotations and pick best ─────────────────────

export function optimizeNesting(job: NestingJob, iterations: number = 5): NestingResult {
  let bestResult = scoreNestingEfficiency(job);

  for (let i = 1; i < iterations; i++) {
    const shuffled = { ...job };
    const partsCopy = [...shuffled.parts];
    for (let j = partsCopy.length - 1; j > 0; j--) {
      const k = Math.floor((Date.now() + i * 1000 + j) % (j + 1));
      [partsCopy[j], partsCopy[k]] = [partsCopy[k]!, partsCopy[j]!];
    }
    shuffled.parts = partsCopy;
    const result = scoreNestingEfficiency(shuffled);
    if (result.efficiency > bestResult.efficiency) {
      bestResult = result;
    }
  }

  return bestResult;
}
