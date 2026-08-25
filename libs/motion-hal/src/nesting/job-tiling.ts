// ─────────────────────────────────────────────────────────────────────────────
// Job Tiling & Oversized Panelizing
// Splits artwork wider/taller than the media into installable panels with
// seam overlap, sequence labels, and alignment ticks outside the cut area.
// Millimetre space (y-down).
// ─────────────────────────────────────────────────────────────────────────────

import type { BoundsMm, ItemBounds } from '../weeding/weeding.js';

export type TileDirection = 'vertical-seams' | 'horizontal-seams';

export interface TilePlanOptions {
  /** Maximum usable panel size across the seam axis, mm. */
  panelMaxSizeMm: number;
  /** Extra material duplicated on every seam for overlap installation, mm. */
  overlapMm?: number;
  direction?: TileDirection;
}

export interface Tile {
  index: number;
  label: string;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  /** True when this panel carries overlap on its trailing seam. */
  hasTrailingOverlap: boolean;
}

export interface TilePlan {
  tiles: Tile[];
  columns: number;
  rows: number;
  direction: TileDirection;
  overlapMm: number;
}

/**
 * Panelize a job into media-bounded tiles. Along the seam axis each tile is
 * `panelMaxSizeMm` wide except the last; every tile but the final one grows
 * by `overlapMm` into its neighbour so installers can lap the seams.
 */
export function computeTilePlan(
  job: { widthMm: number; heightMm: number },
  options: TilePlanOptions,
): TilePlan {
  const { panelMaxSizeMm } = options;
  if (panelMaxSizeMm <= 0) throw new Error('panelMaxSizeMm must be positive');
  if (job.widthMm <= 0 || job.heightMm <= 0) throw new Error('job dimensions must be positive');

  const direction = options.direction ?? 'vertical-seams';
  const overlapMm = Math.max(0, options.overlapMm ?? 10);
  const acrossSeam = direction === 'vertical-seams' ? job.widthMm : job.heightMm;
  const alongSeam = direction === 'vertical-seams' ? job.heightMm : job.widthMm;

  const panels = Math.max(1, Math.ceil((acrossSeam - overlapMm) / (panelMaxSizeMm - overlapMm)));
  // Never produce more panels than raw division requires.
  const rawPanels = Math.max(1, Math.ceil(acrossSeam / panelMaxSizeMm));
  const count = Math.min(panels, rawPanels);
  const baseSize = acrossSeam / count;

  const tiles: Tile[] = [];
  let index = 0;
  for (let row = 0; row < (direction === 'vertical-seams' ? 1 : count); row++) {
    for (let column = 0; column < (direction === 'vertical-seams' ? count : 1); column++) {
      const isLast = index === count - 1;
      const sizeAlongSeam = baseSize + (isLast ? 0 : overlapMm);
      const xMm = direction === 'vertical-seams' ? column * baseSize : 0;
      const yMm = direction === 'vertical-seams' ? 0 : row * baseSize;
      tiles.push({
        index,
        label: `${String(row + 1).padStart(2, '0')}-${String(column + 1).padStart(2, '0')}`,
        xMm,
        yMm,
        widthMm: direction === 'vertical-seams' ? sizeAlongSeam : job.widthMm,
        heightMm: direction === 'vertical-seams' ? job.heightMm : sizeAlongSeam,
        hasTrailingOverlap: !isLast,
      });
      index++;
    }
  }

  return {
    tiles,
    columns: direction === 'vertical-seams' ? count : 1,
    rows: direction === 'vertical-seams' ? 1 : count,
    direction,
    overlapMm,
  };
}

/** Items whose bounds intersect a tile belong to it (an item may span two). */
export function assignItemsToTiles(items: ItemBounds[], tiles: Tile[]): Map<number, string[]> {
  const assignment = new Map<number, string[]>();
  for (const tile of tiles) {
    assignment.set(tile.index, []);
  }
  for (const item of items) {
    for (const tile of tiles) {
      const intersects =
        item.minX < tile.xMm + tile.widthMm &&
        item.maxX > tile.xMm &&
        item.minY < tile.yMm + tile.heightMm &&
        item.maxY > tile.yMm;
      if (intersects) assignment.get(tile.index)!.push(item.id);
    }
  }
  return assignment;
}

/**
 * Alignment ticks just OUTSIDE each tile corner (registration aids for the
 * installer, never part of the visible graphic). Returned in job-mm space.
 */
export function computeTileTicks(tiles: Tile[], tickLengthMm = 8, offsetMm = 5): SegmentMm2[] {
  const segments: SegmentMm2[] = [];
  for (const tile of tiles) {
    const corners: Array<[number, number, number, number]> = [
      [tile.xMm, tile.yMm, -offsetMm, -offsetMm],
      [tile.xMm + tile.widthMm, tile.yMm, offsetMm, -offsetMm],
      [tile.xMm + tile.widthMm, tile.yMm + tile.heightMm, offsetMm, offsetMm],
      [tile.xMm, tile.yMm + tile.heightMm, -offsetMm, offsetMm],
    ];
    for (const [cx, cy, sx, sy] of corners) {
      segments.push({
        a: { x: cx + sx, y: cy + sy },
        b: { x: cx + sx + Math.sign(sx) * tickLengthMm, y: cy + sy },
      });
      segments.push({
        a: { x: cx + sx, y: cy + sy },
        b: { x: cx + sx, y: cy + sy + Math.sign(sy) * tickLengthMm },
      });
    }
  }
  return segments;
}

export interface SegmentMm2 {
  a: { x: number; y: number };
  b: { x: number; y: number };
}
