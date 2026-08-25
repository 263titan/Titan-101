import { computeBladeOffsetPath } from '../kinematics/blade-offset.js';
import {
  canvasToMachine,
  chunkCommands,
  buildSpoolStream,
  writeSpoolStream,
  HPGL_UNITS_PER_MM,
} from './spooler.js';
import type { SpoolJobInput, SpoolSettings } from './spooler.js';

const PX_PER_MM = 96 / 25.4;
const ARTBOARD = { widthPx: 100 * PX_PER_MM, heightPx: 50 * PX_PER_MM }; // 100 × 50 mm

/**
 * L-shaped open path: right then down, sharp 90° corner.
 * Spooler contract: segments are compensated against MILLIMETRE geometry
 * ("compensate in mm, spool in mm"), so the fixture works purely in mm.
 */
function makeLContour() {
  const geometry = [
    { x: 10, y: 10 },
    { x: 60, y: 10 },
    { x: 60, y: 40 },
  ];
  const segments = computeBladeOffsetPath(
    geometry,
    { offsetMm: 0.25, overcutMm: 0.1, angleThresholdDeg: 30 },
    { closed: false },
  );
  return { segments, geometry };
}

const BASE_SETTINGS: SpoolSettings = {
  format: 'hpgl2',
  originPosition: 'bottom-left',
  speedMmPerSecond: 300,
  bladeOffsetMm: 0.25,
};

describe('spooler coordinate transform', () => {
  it('flips y and honours every origin convention', () => {
    const p = { x: 0, y: 0 }; // canvas top-left
    const expectNear = (got: { x: number; y: number }, x: number, y: number) => {
      expect(got.x).toBeCloseTo(x, 9);
      expect(got.y).toBeCloseTo(y, 9);
    };
    expectNear(canvasToMachine(p, ARTBOARD, 'bottom-left'), 0, 50);
    expectNear(canvasToMachine(p, ARTBOARD, 'bottom-right'), 100, 50);
    expectNear(canvasToMachine(p, ARTBOARD, 'top-right'), 100, 0);
    // Canvas top-left is the UPPER-left in y-up machine space.
    expectNear(canvasToMachine(p, ARTBOARD, 'center'), -50, 25);
  });
});

describe('HPGL-2 / PLT spool streams', () => {
  const input: SpoolJobInput = { contours: [makeLContour()], artboard: ARTBOARD };

  it('emits header with plotter-unit IP box and a proper footer', () => {
    const stream = buildSpoolStream(input, BASE_SETTINGS);
    expect(stream.commands[0]).toBe('IN;');
    expect(stream.commands[1]).toBe(`IP0,0,${100 * HPGL_UNITS_PER_MM},${50 * HPGL_UNITS_PER_MM};`);
    expect(stream.commands.slice(-3)).toEqual(['PU;', 'PG;', 'IN;']);
  });

  it('positions the approach on the pivot start in plotter units', () => {
    const stream = buildSpoolStream(input, BASE_SETTINGS);
    // Pivot start = canvas-mm (10.25, 10) → machine (10.25, 40)
    // → HP-GL/2 (410, 1600). The trailing tip enters at (400, 1600).
    const positioning = stream.commands.find((c) => c.startsWith('PU410,1600'));
    expect(positioning).toBeDefined();
  });

  /** Count PU/M repositioning moves after the initial approach. */
  function midStreamLifts(commands: string[]): number {
    const firstPd = commands.findIndex((c) => c.startsWith('PD') || c.startsWith('D'));
    return commands
      .slice(firstPd + 1)
      .filter((c) => (c.startsWith('PU') || c.startsWith('M')) && /\d/.test(c)).length;
  }

  it('uses pen-down only for cutting motion; relocations travel pen-up', () => {
    const stream = buildSpoolStream(input, BASE_SETTINGS);
    const pdCount = stream.commands.filter((c) => c.startsWith('PD')).length;
    // Exactly one genuine lift after the approach: the post-swivel corner
    // relocation. Swivel arcs are firmware territory (pivot stationary).
    expect(midStreamLifts(stream.commands)).toBe(1);
    expect(pdCount).toBe(2); // line 1 and line 2
  });

  it('keeps gentle-bend micro relocations pen-down for continuous curves', () => {
    const gentleGeometry = [
      { x: 0, y: 0 },
      { x: 30, y: 0 },
      { x: 60, y: 3 }, // ≈5.7° bend — below the swivel threshold
    ];
    const segments = computeBladeOffsetPath(
      gentleGeometry,
      { offsetMm: 0.25, overcutMm: 0.1, angleThresholdDeg: 30 },
      { closed: false },
    );
    const stream = buildSpoolStream({ contours: [{ segments }], artboard: ARTBOARD }, BASE_SETTINGS);
    const backToBackPd = stream.commands.some(
      (c, i) => c.startsWith('PD') && stream.commands[i + 1]?.startsWith('PD'),
    );
    expect(backToBackPd).toBe(true);
    // No genuine lifts anywhere in a gently-bending path.
    expect(midStreamLifts(stream.commands)).toBe(0);
  });

  it('produces byte-identical output for the plt format', () => {
    const hpgl = buildSpoolStream(input, BASE_SETTINGS);
    const plt = buildSpoolStream(input, { ...BASE_SETTINGS, format: 'plt' });
    expect(plt.totalBytes).toBe(hpgl.totalBytes);
    expect(plt.chunks).toEqual(hpgl.chunks);
  });
});

describe('GPGL spool streams', () => {
  it('scales to 0.1 mm steps using M/D pairs with M for relocations', () => {
    const stream = buildSpoolStream({ contours: [makeLContour()], artboard: ARTBOARD }, {
      ...BASE_SETTINGS,
      format: 'gpgl',
    });
    expect(stream.commands[0]).toBe('PA;');
    // Pivot start (10.25, 40)mm → GP-GL steps (103, 400) — Math.round(102.5)=103.
    expect(stream.commands.some((c) => c.startsWith('M103,400'))).toBe(true);
    expect(stream.commands.some((c) => /^D\d/.test(c))).toBe(true);
  });
});

describe('G-code spool streams', () => {
  it('emits a true G2/G3 arc with tip-space I/J centre offsets, mirroring sweep direction', () => {
    const stream = buildSpoolStream({ contours: [makeLContour()], artboard: ARTBOARD }, {
      ...BASE_SETTINGS,
      format: 'gcode',
    });
    // Pivot parks at (60.35, 40); the trailing tip sweeps from (60.1, 40)
    // around it to (60.35, 40.25) — canvas CCW becomes machine CW ⇒ G2.
    const arcLine = stream.commands.find((c) => c.startsWith('G2 ') || c.startsWith('G3 '))!;
    expect(arcLine).toBe('G2 X60.35 Y40.25 I0.25 J0');
  });

  it('lifts the knife for each contour entry, ends with M30', () => {
    const twoContours: SpoolJobInput = {
      contours: [makeLContour(), makeLContour()],
      artboard: ARTBOARD,
    };
    const stream = buildSpoolStream(twoContours, { ...BASE_SETTINGS, format: 'gcode' });
    expect(stream.commands[3]).toBe('G0 Z5.000');
    expect(stream.commands[stream.commands.length - 1]).toBe('M30 ; program end');
    expect(stream.commands.filter((c) => c.includes('contour entry')).length).toBe(2);
    expect(stream.commands.some((c) => c.includes('knife relocation'))).toBe(true);
  });

  it('cuts the de-offset tip line, not the pivot line', () => {
    const stream = buildSpoolStream({ contours: [makeLContour()], artboard: ARTBOARD }, {
      ...BASE_SETTINGS,
      format: 'gcode',
    });
    // First contour-entry G0 targets the TIP start (10, 40)mm — the move
    // follows the comment line. fixed3 trims trailing zeros.
    const entryIndex = stream.commands.findIndex((c) => c.includes('contour entry'));
    expect(entryIndex).toBeGreaterThan(0);
    expect(stream.commands[entryIndex + 1]).toMatch(/^G0 X10(?:\.0+)? Y40(?:\.0+)?$/);
  });
});

describe('ARMS mark headers', () => {
  it('prepends four fiducials ahead of design cuts when enabled', async () => {
    const { generateArmsMarkLayout, resolveArmsMarkSpec } = await import('../drivers/arms-marks.js');
    const layout = generateArmsMarkLayout(
      { x: 5, y: 5, width: 90, height: 40 }, // artwork mm space
      resolveArmsMarkSpec('generic-crosshair', true),
    );
    const input: SpoolJobInput = {
      contours: [makeLContour()],
      artboard: ARTBOARD,
      marks: layout,
      includeMarks: true,
    };
    const withMarks = buildSpoolStream(input, BASE_SETTINGS);
    const without = buildSpoolStream({ ...input, includeMarks: false }, BASE_SETTINGS);

    const pdWith = withMarks.commands.filter((c) => c.startsWith('PD')).length;
    const pdWithout = without.commands.filter((c) => c.startsWith('PD')).length;
    // 4 marks × (ring + 2 cross segments) ⇒ at least 12 extra PD groups.
    expect(pdWith - pdWithout).toBeGreaterThanOrEqual(12);
  });
});

describe('chunked buffered writes', () => {
  it('never splits a command across chunks and accounts bytes exactly', () => {
    const commands = ['IN;', `IP0,0,${'9'.repeat(600)};`, 'SP1;', 'PG;', 'IN;'];
    const chunks = chunkCommands(commands, 128);
    expect(chunks.some((c) => c.includes(`IP0,0,${'9'.repeat(600)}`))).toBe(true);
    expect(chunks.join('')).toContain('SP1;');

    const stream = buildSpoolStream({ contours: [makeLContour()], artboard: ARTBOARD }, {
      ...BASE_SETTINGS,
      chunkBytes: 256,
    });
    let total = 0;
    for (const chunk of stream.chunks) total += Buffer.byteLength(chunk, 'utf8');
    expect(total).toBe(stream.totalBytes);
  });

  it('paces writes through the async flow-control hook', async () => {
    const seenIndexes: number[] = [];
    const stream = await writeSpoolStream(
      { contours: [makeLContour()], artboard: ARTBOARD },
      { ...BASE_SETTINGS, chunkBytes: 64 },
      async (chunk, index, total) => {
        seenIndexes.push(index);
        expect(chunk.length).toBeGreaterThan(0);
        expect(total).toBeGreaterThan(0);
        await new Promise((resolve) => setTimeout(resolve, 0));
      },
    );
    expect(seenIndexes.length).toBe(stream.chunkCount);
    expect(seenIndexes).toEqual(Array.from({ length: seenIndexes.length }, (_, i) => i));
  });
});
