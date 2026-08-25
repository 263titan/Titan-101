import {
  computeBladeOffsetPath,
  flattenCompensatedSegments,
  compensatedPathLength,
} from './blade-offset.js';
import type { BladeOffsetConfig } from './blade-offset.js';

const CFG: BladeOffsetConfig = { offsetMm: 0.25, overcutMm: 0.1, angleThresholdDeg: 30 };
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) < eps;
const pointNear = (p: { x: number; y: number }, x: number, y: number, eps = 1e-6) =>
  near(p.x, x, eps) && near(p.y, y, eps);

describe('drag-knife blade offset compensation', () => {
  it('returns no motion for degenerate input', () => {
    expect(computeBladeOffsetPath([], CFG)).toEqual([]);
    expect(computeBladeOffsetPath([{ x: 1, y: 1 }], CFG)).toEqual([]);
    // Duplicate points collapse to a zero-length direction and are skipped.
    const dup = [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 5, y: 0 }];
    expect(computeBladeOffsetPath(dup, CFG).length).toBe(1);
  });

  it('shifts an open straight line forward by the offset so the tip tracks geometry', () => {
    const segs = computeBladeOffsetPath([{ x: 0, y: 0 }, { x: 10, y: 0 }], CFG);
    expect(segs.length).toBe(1);
    const line = segs[0]!;
    expect(line.type).toBe('line');
    if (line.type === 'line') {
      pointNear(line.start, CFG.offsetMm, 0);
      pointNear(line.end, 10 + CFG.offsetMm, 0);
    }
  });

  it('emits overrun → swivel arc → relocation at a 90° corner', () => {
    const segs = computeBladeOffsetPath([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }], CFG);
    expect(segs.map((s) => s.type)).toEqual(['line', 'swivel-arc', 'relocation', 'line']);

    const [line, arc, reloc] = segs as [
      { type: 'line'; start: { x: number; y: number }; end: { x: number; y: number } },
      { type: 'swivel-arc'; center: { x: number; y: number }; radius: number; start: { x: number; y: number }; end: { x: number; y: number } },
      { type: 'relocation'; end: { x: number; y: number } },
      unknown,
    ];

    // Pivot overruns the vertex by offset + overcut.
    pointNear(line.end, 10 + CFG.offsetMm + CFG.overcutMm, 0);
    pointNear(arc.center, 10 + CFG.offsetMm + CFG.overcutMm, 0);
    expect(arc.radius).toBe(CFG.offsetMm);

    // Arc endpoints sit on the pivot circle, trailing each direction.
    pointNear(arc.start, arc.center.x - CFG.offsetMm, 0);
    pointNear(arc.end, arc.center.x, arc.center.y - CFG.offsetMm);

    // Relocation lands the tip-ready pivot on the next segment.
    pointNear(reloc.end, 10, CFG.offsetMm);
  });

  it('skips the swivel for bends below the angle threshold but still re-aims', () => {
    // 10° bend < 30° threshold.
    const bend = [
      { x: 0, y: 0 },
      { x: 5, y: 0 },
      { x: 10, y: Math.tan((10 * Math.PI) / 180) * 5 },
    ];
    const segs = computeBladeOffsetPath(bend, CFG);
    expect(segs.map((s) => s.type)).toEqual(['line', 'relocation', 'line']);
  });

  it('closes loops exactly: final relocation lands on the first compensated start', () => {
    const square = [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 20 },
      { x: 0, y: 20 },
    ];
    const segs = computeBladeOffsetPath(square, CFG, { closed: true });
    const types = segs.map((s) => s.type);
    expect(types.filter((t) => t === 'swivel-arc').length).toBe(4);
    expect(types[types.length - 1]).toBe('relocation');

    const firstLine = segs[0] as { start: { x: number; y: number } };
    const lastReloc = segs[segs.length - 1] as { end: { x: number; y: number } };
    pointNear(lastReloc.end, firstLine.start.x, firstLine.start.y);
    pointNear(firstLine.start, CFG.offsetMm, CFG.offsetMm);
  });

  it('flattens arcs into chords whose endpoints match the segment geometry', () => {
    const segs = computeBladeOffsetPath([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }], CFG);
    const polys = flattenCompensatedSegments(segs);
    expect(polys.length).toBe(segs.length);

    const arcIndex = segs.findIndex((s) => s.type === 'swivel-arc');
    const arcSeg = segs[arcIndex]! as Extract<(typeof segs)[number], { type: 'swivel-arc' }>;
    const arcPoly = polys[arcIndex]!;
    const first = arcPoly[0]!;
    const last = arcPoly[arcPoly.length - 1]!;
    pointNear(first, arcSeg.start.x, arcSeg.start.y, 1e-9);
    pointNear(last, arcSeg.end.x, arcSeg.end.y, 1e-9);

    // Every chord endpoint must lie on the pivot circle.
    for (const p of arcPoly) {
      const r = Math.hypot(p.x - arcSeg.center.x, p.y - arcSeg.center.y);
      expect(near(r, arcSeg.radius, 1e-6)).toBe(true);
    }
  });

  it('reports positive travel length dominated by geometry, not compensation', () => {
    const straight = computeBladeOffsetPath([{ x: 0, y: 0 }, { x: 100, y: 0 }], CFG);
    const lenStraight = compensatedPathLength(straight);
    expect(near(lenStraight, 100, 1e-6)).toBe(true); // tip travels exactly 100mm

    const corner = computeBladeOffsetPath([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }], CFG);
    const lenCorner = compensatedPathLength(corner);
    expect(lenCorner).toBeGreaterThan(200); // two legs plus overrun/arc/relocation
    expect(lenCorner).toBeLessThan(210);
  });
});
