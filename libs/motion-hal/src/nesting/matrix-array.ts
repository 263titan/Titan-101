// ─────────────────────────────────────────────────────────────────────────────
// Matrix Copy Arrays & Sticker Batch Grids
// N×M duplication with gutters plus optional grid weed lines for peel-off.
// Millimetre space (y-down); placements are top-left offsets per copy.
// ─────────────────────────────────────────────────────────────────────────────

export interface MatrixOptions {
  columns: number;
  rows: number;
  gutterXMm: number;
  gutterYMm: number;
}

export interface MatrixPlacement {
  column: number;
  row: number;
  xMm: number;
  yMm: number;
}

export interface MatrixPlan {
  placements: MatrixPlacement[];
  /** Cell advance including gutter. */
  cellWidthMm: number;
  cellHeightMm: number;
  totalWidthMm: number;
  totalHeightMm: number;
}

export function computeMatrixPlacements(
  source: { widthMm: number; heightMm: number },
  options: MatrixOptions,
): MatrixPlan {
  const { columns, rows, gutterXMm, gutterYMm } = options;
  if (columns < 1 || rows < 1) throw new Error('matrix needs at least 1×1 copies');
  if (source.widthMm <= 0 || source.heightMm <= 0) throw new Error('source dimensions must be positive');

  const cellWidthMm = source.widthMm + gutterXMm;
  const cellHeightMm = source.heightMm + gutterYMm;

  const placements: MatrixPlacement[] = [];
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      placements.push({
        column,
        row,
        xMm: column * cellWidthMm,
        yMm: row * cellHeightMm,
      });
    }
  }

  return {
    placements,
    cellWidthMm,
    cellHeightMm,
    totalWidthMm: columns * cellWidthMm - gutterXMm,
    totalHeightMm: rows * cellHeightMm - gutterYMm,
  };
}

export interface SegmentMm {
  a: { x: number; y: number };
  b: { x: number; y: number };
}

/**
 * Continuous weed grid between matrix copies: outer border plus internal
 * column/row separators running through the gutters, so each sticker peels
 * free along cut channels.
 */
export function computeMatrixWeedLines(
  source: { widthMm: number; heightMm: number },
  options: MatrixOptions,
): SegmentMm[] {
  const plan = computeMatrixPlacements(source, options);
  const W = plan.totalWidthMm;
  const H = plan.totalHeightMm;
  const segments: SegmentMm[] = [
    // Border loop (open polyline form is fine — the spooler closes nothing).
    { a: { x: 0, y: 0 }, b: { x: W, y: 0 } },
    { a: { x: W, y: 0 }, b: { x: W, y: H } },
    { a: { x: W, y: H }, b: { x: 0, y: H } },
    { a: { x: 0, y: H }, b: { x: 0, y: 0 } },
  ];

  for (let column = 1; column < options.columns; column++) {
    const x = column * plan.cellWidthMm - options.gutterXMm / 2;
    segments.push({ a: { x, y: 0 }, b: { x, y: H } });
  }
  for (let row = 1; row < options.rows; row++) {
    const y = row * plan.cellHeightMm - options.gutterYMm / 2;
    segments.push({ a: { x: 0, y }, b: { x: W, y } });
  }
  return segments;
}
