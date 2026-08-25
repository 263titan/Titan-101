import {
  computeWeedBorder,
  computeWeedSplitLines,
  computeInnerWeedSlits,
  weedGeometryToSegments,
} from './weeding.js';
import type { ItemBounds, Point2 } from './weeding.js';

const items: ItemBounds[] = [
  { id: 'a', minX: 10, minY: 10, maxX: 60, maxY: 30 },
  { id: 'b', minX: 90, minY: 10, maxX: 140, maxY: 30 },
  { id: 'c', minX: 10, minY: 70, maxX: 140, maxY: 90 },
];

describe('auto-weed border', () => {
  it('unions item bounds and expands by the margin', () => {
    const frame = computeWeedBorder(items, 15);
    expect(frame).toEqual({ minX: -5, minY: -5, maxX: 155, maxY: 105 });
  });

  it('rejects empty input', () => {
    expect(() => computeWeedBorder([], 10)).toThrow();
  });
});

describe('corridor split lines', () => {
  const topRow: ItemBounds[] = [items[0]!, items[1]!];

  it('finds the vertical corridor between the two top items', () => {
    // Item c spans the full width, so only the top row admits a corridor.
    const frame = computeWeedBorder(topRow, 0);
    const lines = computeWeedSplitLines(frame, topRow, { horizontal: false, vertical: true });
    // Gap between item a (maxX 60) and b (minX 90) → centre at 75.
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ orientation: 'vertical', positionMm: 75 });
    expect(lines[0]!.startMm).toBe(10);
    // A vertical split line spans the frame's height (y extent).
    expect(lines[0]!.endMm).toBe(30);
  });

  it('finds no vertical corridor when an item spans the full width', () => {
    const frame = computeWeedBorder(items, 0);
    const lines = computeWeedSplitLines(frame, items, { horizontal: false, vertical: true });
    expect(lines).toHaveLength(0);
  });

  it('finds the horizontal corridor between rows', () => {
    const frame = computeWeedBorder(items, 0);
    const lines = computeWeedSplitLines(frame, items, { horizontal: true, vertical: false });
    // Row gap between maxY 30 and minY 70 → centre 50.
    expect(lines.map((l) => l.positionMm)).toEqual([50]);
  });

  it('ignores corridors narrower than the minimum', () => {
    const tight: ItemBounds[] = [
      { id: 'a', minX: 10, minY: 10, maxX: 74, maxY: 30 },
      { id: 'b', minX: 76, minY: 10, maxX: 140, maxY: 30 },
    ];
    const frame = computeWeedBorder(tight, 0);
    const lines = computeWeedSplitLines(frame, tight, { horizontal: false, vertical: true, minCorridorMm: 4 });
    expect(lines).toHaveLength(0); // 2mm corridor < 4mm minimum
  });

  it('applies inset to line ends relative to the frame', () => {
    const frame = computeWeedBorder(items, 0); // {10,10}..{140,90}
    const lines = computeWeedSplitLines(frame, items, { horizontal: true, vertical: false, insetMm: 2 });
    expect(lines[0]!.startMm).toBe(12);
    expect(lines[0]!.endMm).toBe(138);
  });
});

describe('inner weeding slits', () => {
  it('cuts a slit through a large rectangular cavity without touching walls', () => {
    // Open rectangle loop (the counter of an O), 20×20mm.
    const loop: Point2[] = [
      { x: 40, y: 40 }, { x: 60, y: 40 }, { x: 60, y: 60 }, { x: 40, y: 60 },
    ];
    const slits = computeInnerWeedSlits([loop], { minAreaMm2: 150 });
    expect(slits).toHaveLength(1);
    const [slit] = slits;
    // Horizontal orientation; endpoints inside the cavity (41..59 range).
    expect(slit!.b.x).toBeGreaterThan(slit!.a.x);
    expect(slit!.a.x).toBeGreaterThan(40.5);
    expect(slit!.b.x).toBeLessThan(59.5);
  });

  it('skips cavities below the area threshold', () => {
    const tiny: Point2[] = [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 5 }, { x: 0, y: 5 }];
    expect(computeInnerWeedSlits([tiny], { minAreaMm2: 150 })).toHaveLength(0);
  });
});

describe('weed geometry assembly', () => {
  it('emits border loop, split lines, and slits as polylines', () => {
    const frame = computeWeedBorder(items, 5);
    const lines = computeWeedSplitLines(frame, items, { horizontal: true, vertical: true });
    const slits = computeInnerWeedSlits([[{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 30, y: 30 }, { x: 0, y: 30 }]]);
    const polylines = weedGeometryToSegments(frame, lines, slits);
    expect(polylines.length).toBe(1 + lines.length + slits.length);
    expect(polylines[0]![0]).toEqual({ x: frame.minX, y: frame.minY });
  });
});
