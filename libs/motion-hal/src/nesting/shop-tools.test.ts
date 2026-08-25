import { computeMatrixPlacements, computeMatrixWeedLines } from './matrix-array.js';
import { computeTilePlan, assignItemsToTiles, computeTileTicks } from './job-tiling.js';
import { planColorStages } from '../separation/color-separation.js';

describe('matrix copy arrays', () => {
  it('places an N×M grid with gutter advances', () => {
    const plan = computeMatrixPlacements(
      { widthMm: 50, heightMm: 30 },
      { columns: 3, rows: 2, gutterXMm: 5, gutterYMm: 4 },
    );
    expect(plan.placements).toHaveLength(6);
    expect(plan.placements[1]).toMatchObject({ column: 1, row: 0, xMm: 55, yMm: 0 });
    expect(plan.placements[3]).toMatchObject({ column: 0, row: 1, xMm: 0, yMm: 34 });
    expect(plan.totalWidthMm).toBe(3 * 55 - 5);
    expect(plan.totalHeightMm).toBe(2 * 34 - 4);
  });

  it('builds a weed grid with border plus internal separators', () => {
    const segments = computeMatrixWeedLines(
      { widthMm: 50, heightMm: 30 },
      { columns: 3, rows: 2, gutterXMm: 5, gutterYMm: 4 },
    );
    // 4 border sides + 2 internal columns + 1 internal row.
    expect(segments).toHaveLength(7);
    const colX = segments[4]!.a.x;
    expect(colX).toBeCloseTo(55 - 2.5, 6); // through the first gutter centre
  });
});

describe('job tiling', () => {
  it('splits a 2400mm storefront graphic into 1220mm panels with overlap', () => {
    const plan = computeTilePlan(
      { widthMm: 2400, heightMm: 800 },
      { panelMaxSizeMm: 1220, overlapMm: 20 },
    );
    expect(plan.tiles.length).toBe(2);
    expect(plan.tiles[0]).toMatchObject({ xMm: 0, widthMm: 1200 + 20, hasTrailingOverlap: true });
    expect(plan.tiles[1]!.widthMm).toBeCloseTo(1200, 6);
    expect(plan.tiles[1]!.xMm).toBeCloseTo(1200, 6);
  });

  it('keeps single-panel jobs intact without overlap growth', () => {
    const plan = computeTilePlan({ widthMm: 600, heightMm: 400 }, { panelMaxSizeMm: 1220 });
    expect(plan.tiles).toHaveLength(1);
    expect(plan.tiles[0]!.widthMm).toBe(600);
  });

  it('assigns items to every tile they intersect', () => {
    const plan = computeTilePlan({ widthMm: 2400, heightMm: 800 }, { panelMaxSizeMm: 1220, overlapMm: 20 });
    const assignment = assignItemsToTiles(
      [
        { id: 'left', minX: 100, minY: 100, maxX: 400, maxY: 300 },
        { id: 'spanning', minX: 1150, minY: 100, maxX: 1400, maxY: 300 },
      ],
      plan.tiles,
    );
    expect(assignment.get(0)).toEqual(['left', 'spanning']);
    expect(assignment.get(1)).toEqual(['spanning']);
  });

  it('emits corner ticks outside the cut area', () => {
    const ticks = computeTileTicks(computeTilePlan({ widthMm: 600, heightMm: 400 }, { panelMaxSizeMm: 1220 }).tiles);
    expect(ticks).toHaveLength(8); // 4 corners × 2 legs
    for (const tick of ticks) {
      const outside =
        tick.a.x < 0 || tick.b.x < 0 || tick.a.x > 600 || tick.b.x > 600 ||
        tick.a.y < 0 || tick.b.y < 0 || tick.a.y > 400 || tick.b.y > 400;
      expect(outside).toBe(true);
    }
  });
});

describe('cut-by-color staging', () => {
  const items = [
    { id: 'r1', color: '#ff0000' },
    { id: 'k1', color: '#111111' },
    { id: 'r2', color: '#ff0000' },
    { id: 'w1', color: '#ffffff' },
  ];

  it('stages dark vinyl before light by default', () => {
    const stages = planColorStages(items);
    expect(stages.map((s) => s.color)).toEqual(['#111111', '#ff0000', '#ffffff']);
    expect(stages[0]!.itemIds).toEqual(['k1']);
    expect(stages[1]!.itemIds).toEqual(['r1', 'r2']);
  });

  it('supports input-order and light-first strategies', () => {
    expect(planColorStages(items, 'input-order').map((s) => s.color)).toEqual([
      '#ff0000', '#111111', '#ffffff',
    ]);
    expect(planColorStages(items, 'light-first')[0]!.color).toBe('#ffffff');
  });

  it('writes operator prompts per stage', () => {
    const stages = planColorStages(items);
    expect(stages[0]!.prompt).toContain('Load #111111');
    expect(stages[1]!.prompt).toContain('Unload previous');
  });
});
