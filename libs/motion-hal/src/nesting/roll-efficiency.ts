// ─────────────────────────────────────────────────────────────────────────────
// Vinyl Roll Material Efficiency
// Deterministic first-fit-decreasing shelf packing against standard roll
// stock widths. Reports utilization, waste, and roll length so operators can
// pick the cheapest media width before committing a job.
// ─────────────────────────────────────────────────────────────────────────────

export interface StandardRollWidth {
  label: string;
  widthMm: number;
}

/** Industry-standard sign/vinyl roll stock widths. */
export const STANDARD_ROLL_WIDTHS_MM: readonly StandardRollWidth[] = [
  { label: '24" (610mm)', widthMm: 610 },
  { label: '36" (914mm)', widthMm: 914 },
  { label: '42" (1070mm)', widthMm: 1070 },
  { label: '48" (1220mm)', widthMm: 1220 },
  { label: '54" (1370mm)', widthMm: 1370 },
  { label: '60" (1520mm)', widthMm: 1520 },
] as const;

export interface NestableShape {
  id: string;
  widthMm: number;
  heightMm: number;
}

export interface PlacedShape {
  id: string;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  rotated: boolean;
}

export interface RollEfficiencyConfig {
  rollWidthMm: number;
  /** Keep-out margin applied around every shape and the roll edges, mm. */
  marginMm: number;
  allowRotation: boolean;
}

export interface RollEfficiencyReport {
  placedShapes: PlacedShape[];
  /** Shapes that cannot fit the roll in either orientation. */
  unplacedIds: string[];
  rollLengthUsedMm: number;
  totalShapeAreaMm2: number;
  usedMediaAreaMm2: number;
  utilizationPercent: number;
  wasteAreaMm2: number;
  wastePercent: number;
  fitsOnRoll: boolean;
}

/**
 * Shelf first-fit-decreasing packing.
 *
 * Shapes are sorted by max-dimension descending, then placed left-to-right;
 * when a row exhausts the roll width a new shelf starts below it. Rotation
 * is evaluated per shape and chosen whenever it enables placement or — when
 * both orientations fit the remaining shelf — packs the row tighter.
 *
 * Deterministic: identical input always yields an identical layout.
 */
export function computeRollEfficiency(
  shapes: NestableShape[],
  config: RollEfficiencyConfig,
): RollEfficiencyReport {
  const { rollWidthMm, marginMm, allowRotation } = config;
  const placedShapes: PlacedShape[] = [];
  const unplacedIds: string[] = [];

  let currentX = marginMm;
  let currentY = marginMm;
  let currentShelfHeight = 0;
  let maxExtentY = marginMm;
  let fitsOnRoll = true;

  const sorted = [...shapes].sort(
    (a, b) => Math.max(b.widthMm, b.heightMm) - Math.max(a.widthMm, a.heightMm),
  );

  for (const shape of sorted) {
    let w = shape.widthMm;
    let h = shape.heightMm;
    let rotated = false;

    if (allowRotation && h + marginMm * 2 <= rollWidthMm) {
      const fitsUpright = currentX + w <= rollWidthMm - marginMm;
      const fitsRotated = currentX + h <= rollWidthMm - marginMm;
      if (!fitsUpright && fitsRotated) {
        [w, h] = [h, w];
        rotated = true;
      } else if (fitsUpright && fitsRotated && h < w && currentShelfHeight > 0 && h <= currentShelfHeight) {
        // Both fit: prefer the orientation that wastes less shelf height.
        [w, h] = [h, w];
        rotated = true;
      }
    }

    if (w + marginMm * 2 > rollWidthMm) {
      // Final orientation physically exceeds the stock width.
      unplacedIds.push(shape.id);
      fitsOnRoll = false;
      continue;
    }

    if (currentX + w > rollWidthMm - marginMm) {
      currentX = marginMm;
      currentY += currentShelfHeight + marginMm;
      currentShelfHeight = 0;
    }

    placedShapes.push({
      id: shape.id,
      xMm: currentX,
      yMm: currentY,
      widthMm: w,
      heightMm: h,
      rotated,
    });

    currentX += w + marginMm;
    currentShelfHeight = Math.max(currentShelfHeight, h);
    maxExtentY = Math.max(maxExtentY, currentY + h + marginMm);
  }

  const rollLengthUsedMm = Math.max(maxExtentY, marginMm);
  const totalShapeAreaMm2 = shapes.reduce((sum, s) => sum + s.widthMm * s.heightMm, 0);
  const usedMediaAreaMm2 = rollWidthMm * rollLengthUsedMm;
  const utilizationPercent = usedMediaAreaMm2 > 0 ? (totalShapeAreaMm2 / usedMediaAreaMm2) * 100 : 0;
  const wasteAreaMm2 = Math.max(0, usedMediaAreaMm2 - totalShapeAreaMm2);

  return {
    placedShapes,
    unplacedIds,
    rollLengthUsedMm,
    totalShapeAreaMm2,
    usedMediaAreaMm2,
    utilizationPercent: Number(utilizationPercent.toFixed(1)),
    wasteAreaMm2,
    wastePercent: Number(Math.max(0, 100 - utilizationPercent).toFixed(1)),
    fitsOnRoll,
  };
}
