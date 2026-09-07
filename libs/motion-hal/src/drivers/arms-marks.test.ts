import {
  generateArmsMarkLayout,
  armsLayoutToSvgPathData,
  armsLayoutToHpgl2,
  armsLayoutToGpgl,
  armsLayoutToGcode,
  resolveArmsMarkSpec,
  getArmsMarkSpec,
  listArmsMarkStyles,
} from './arms-marks.js';

const BOUNDS = { x: 100, y: 50, width: 200, height: 80 };

describe('ARMS mark generation', () => {
  it('places four marks symmetrically around the artwork bounds', () => {
    const spec = getArmsMarkSpec('generic-crosshair');
    const layout = generateArmsMarkLayout(BOUNDS, spec);
    expect((layout as { corners?: unknown }).corners).toBeUndefined();
    expect(layout.marks.map((m) => m.corner)).toEqual(['tl', 'tr', 'br', 'bl']);
    expect(layout.marks[0]!.centre).toEqual({ x: BOUNDS.x - spec.cornerMarginMm, y: BOUNDS.y - spec.cornerMarginMm });
    expect(layout.marks[2]!.centre).toEqual({
      x: BOUNDS.x + BOUNDS.width + spec.cornerMarginMm,
      y: BOUNDS.y + BOUNDS.height + spec.cornerMarginMm,
    });
    expect(layout.order).toEqual(spec.detectionOrder);
  });

  it('honours margin overrides and per-kind primitive shapes', () => {
    const lMarks = generateArmsMarkLayout(BOUNDS, getArmsMarkSpec('graphtec-arms'), { cornerMarginMm: 25 });
    expect(lMarks.marks[1]!.centre.x).toBe(BOUNDS.x + BOUNDS.width + 25);
    expect(lMarks.marks.every((m) => m.primitives.length === 2 && m.primitives[0]!.kind === 'segment')).toBe(true);

    const squares = generateArmsMarkLayout(BOUNDS, getArmsMarkSpec('summa-opos'));
    expect(squares.marks.every((m) => m.primitives.length === 1 && m.primitives[0]!.kind === 'square')).toBe(true);
    expect((squares.marks[0]!.primitives[0] as { filled: boolean }).filled).toBe(true);

    const generic = generateArmsMarkLayout(BOUNDS, getArmsMarkSpec('generic-crosshair'));
    // ring + 2 cross segments
    expect(generic.marks[0]!.primitives.length).toBe(3);
  });

  it('emits the Silhouette Type-1 asymmetric trio (solid TL square + open TR/BL brackets)', () => {
    const layout = generateArmsMarkLayout(BOUNDS, getArmsMarkSpec('silhouette-auto'));
    expect(layout.marks.map((m) => m.corner)).toEqual(['tl', 'tr', 'bl']);
    const [tlPrims, trPrims] = layout.marks.map((m) => m.primitives);
    expect(tlPrims!.length).toBe(1);
    expect(tlPrims![0]!.kind).toBe('square');
    expect(trPrims!.every((p) => p.kind === 'segment')).toBe(true);
    expect(trPrims!.length).toBe(2);
  });

  it('adds matrix intermediate marks only when requested and supported', () => {
    const graphtec = getArmsMarkSpec('graphtec-arms');
    // 900mm artwork: span ≈ 920mm → floor(920/300) = 3 intermediates per edge.
    const wide = { x: 100, y: 50, width: 900, height: 80 };
    const plain = generateArmsMarkLayout(wide, graphtec);
    const matrix = generateArmsMarkLayout(wide, graphtec, { matrixMode: true });
    expect(plain.marks.length).toBe(4);
    expect(matrix.marks.length).toBe(10);

    const roland = generateArmsMarkLayout(wide, getArmsMarkSpec('roland-camm'), { matrixMode: true });
    expect(roland.marks.length).toBe(4); // no matrix mode for this family
  });

  it('resolves brand-faithful specs with sensible fallbacks', () => {
    expect(resolveArmsMarkSpec('Graphtec CE7000', true).style).toBe('graphtec-arms');
    expect(resolveArmsMarkSpec('Silhouette Cameo 5', false).style).toBe('silhouette-auto');
    expect(resolveArmsMarkSpec('GCC Jaguar V', true).style).toBe('gcc-aas');
    expect(resolveArmsMarkSpec('Summa S One', true).style).toBe('summa-opos');
    expect(resolveArmsMarkSpec('Roland GS', true).style).toBe('roland-camm');
    expect(resolveArmsMarkSpec('AM.CO.ZA V-Auto', true).style).toBe('am-vauto');
    expect(resolveArmsMarkSpec('USCutter TITAN 3', true).style).toBe('uscutter-laser');
    expect(resolveArmsMarkSpec('Teneth TENETH-BCut', true).style).toBe('teneth-camera');
    expect(resolveArmsMarkSpec('Vevor 28in', true).kind).toBe('crosshair'); // laser family preset
    expect(resolveArmsMarkSpec('Unknown Brand', true).style).toBe('generic-crosshair');
    expect(resolveArmsMarkSpec(undefined, false).style).toBe('generic-crosshair');
    expect(listArmsMarkStyles().length).toBeGreaterThanOrEqual(10);
  });

  it('flips y into machine space across all emitters', () => {
    const spec = getArmsMarkSpec('generic-crosshair');
    const layout = generateArmsMarkLayout(BOUNDS, spec);
    const maxY = BOUNDS.y + BOUNDS.height; // 130
    const tl = layout.marks[0]!;
    const tlY = maxY - tl.centre.y; // 90
    const reach = (spec.sizeMm / 2) * (spec.crossRatio ?? 1.6); // first polyline starts at cx - reach

    const gcode = armsLayoutToGcode(layout);
    expect(gcode).toContain(`G0 X${Math.round((tl.centre.x - reach) * 1000) / 1000} Y${tlY}`);

    const hpgl = armsLayoutToHpgl2(layout);
    expect(hpgl.startsWith('PU')).toBe(true);
    expect(hpgl).toContain(`PU${Math.round((tl.centre.x - reach) * 1000) / 1000},${tlY};`);
    expect((hpgl.match(/PD/g) ?? []).length).toBeGreaterThan(0);

    const gpgl = armsLayoutToGpgl(layout);
    expect(gpgl.split('\n')[0]!.startsWith('M')).toBe(true);
  });

  it('produces closed SVG geometry including filled squares', () => {
    const d = armsLayoutToSvgPathData(generateArmsMarkLayout(BOUNDS, getArmsMarkSpec('summa-opos')));
    expect(d.split('Z').length - 1).toBe(4); // four closed squares
    const crosshair = armsLayoutToSvgPathData(generateArmsMarkLayout(BOUNDS, getArmsMarkSpec('generic-crosshair')));
    // 4 rings (17 pts each) + 8 cross segments
    expect(crosshair.match(/M/g)?.length).toBe(12);
  });
});
