import { describe, it, expect } from 'vitest';
import {
  collectCutPaths,
  compileRml1Paths,
  compileDmplPaths,
  compileGpglPaths,
  compileGcodePaths,
  type CutPath,
} from './toolpath-export.js';
import { createRectShape } from './canvas-operations.js';

const PX_PER_MM = 96 / 25.4;

/** 100×50 mm rectangle at canvas origin, as a real store shape. */
function rect100x50(): CutPath[] {
  const shape = createRectShape(
    { x: 0, y: 0 },
    { x: 100 * PX_PER_MM, y: 50 * PX_PER_MM },
    'layer-1', '#000', 'none', 1,
  );
  return collectCutPaths([shape]);
}

describe('RML-1 emitter (Roland CAMM-1)', () => {
  const out = compileRml1Paths(rect100x50(), 300, 120);

  it('frames the job with IN;PA;!ST1; header and H; home terminator', () => {
    const lines = out.split('\n');
    expect(lines[0]).toBe('IN;');
    expect(lines[1]).toBe('PA;');
    expect(lines[2]).toBe('!ST1;');
    expect(lines.some((l) => l === 'VS30;')).toBe(true); // 300 mm/s → 30 cm/s
    expect(lines.some((l) => l === '!PC120;')).toBe(true);
    expect(out.trimEnd().endsWith('PU;\nH;')).toBe(true);
  });

  it('scales coordinates at 40 steps/mm with integer rounding', () => {
    // First PU must place the pen at the rect origin (0,0 → "0,0").
    const pu = out.split('\n').find((l) => l.startsWith('PU'))!;
    expect(pu).toBe('PU0,0;');
    // The far corner appears in some PD as 4000,2000.
    expect(out).toContain('PD4000,2000;');
    // No fractional step coordinates anywhere.
    for (const m of out.matchAll(/[PD][UD](-?\d+),(-?\d+);/g)) {
      expect(Number.isInteger(Number(m[1]))).toBe(true);
      expect(Number.isInteger(Number(m[2]))).toBe(true);
    }
  });

  it('closes the rectangle back to its start point', () => {
    // Rect: PD to 4000,0 then 4000,2000 then 0,2000 then close to 0,0.
    expect(out).toContain('PD0,2000;');
    expect(out).toContain('PD0,0;');
  });
});

describe('DMPL emitter (Summa legacy / Creation PCut)', () => {
  const out = compileDmplPaths(rect100x50(), 300);

  it('opens with ;:IN;H; + speed + P1 and terminates with ;E;', () => {
    const lines = out.split('\n');
    expect(lines[0]).toBe(';:IN;H;');
    expect(lines.some((l) => l === ';V30;')).toBe(true);
    expect(lines.some((l) => l === ';P1;')).toBe(true);
    expect(out.trimEnd().endsWith(';E;')).toBe(true);
  });

  it('uses U/D at 40 steps/mm', () => {
    expect(out).toContain('U0,0;');
    expect(out).toContain('D4000,2000;');
    expect(out).toContain('D0,0;'); // closure
  });
});

describe('GP-GL emitter (Graphtec)', () => {
  const out = compileGpglPaths(rect100x50());

  it('initialises with ESC-init and ;J0; and homes with H;', () => {
    expect(out.startsWith('\x1b\x03\n;J0;')).toBe(true);
    expect(out.trimEnd().endsWith('H;')).toBe(true);
    expect(out).not.toContain('D01'); // no Gerber-style leftovers
  });

  it('scales coordinates on the 0.1 mm grid (10 units/mm)', () => {
    expect(out).toContain('M0,0;');
    expect(out).toContain('D1000,500;'); // 100mm×10, 50mm×10
    expect(out).toContain('D0,0;'); // closure
  });
});

describe('G-code emitter sanity (regression)', () => {
  it('keeps metric absolute framing with M3/M5 force bracket', () => {
    const out = compileGcodePaths(rect100x50(), 450, 120);
    expect(out.split('\n')[0]).toBe('G21 ; millimeters');
    expect(out).toContain('G90 ; absolute positioning');
    expect(out).toContain('M3 S120 ; blade force');
    expect(out).toContain('X100.000 Y0.000');
    expect(out.trimEnd().endsWith('M30 ; program end')).toBe(true);
  });
});
