import {
  generatePureVectorPdf,
  buildVectorPdfContent,
  hexToRgb,
  type VectorPdfPath,
  type VectorPdfCurve,
} from './vector-pdf.js';
import type { ArmsMarkLayout } from '../drivers/arms-marks.js';

const square: VectorPdfPath = {
  pointsMm: [
    { x: 10, y: 10 },
    { x: 60, y: 10 },
    { x: 60, y: 35 },
    { x: 10, y: 35 },
  ],
  closed: true,
};

async function pdfText(blob: Blob): Promise<string> {
  return await blob.text();
}

describe('hexToRgb', () => {
  it('normalizes short and long hex, rejects transparent', () => {
    expect(hexToRgb('#f00')).toEqual([1, 0, 0]);
    expect(hexToRgb('#00ff00')).toEqual([0, 1, 0]);
    expect(hexToRgb('transparent')).toBeNull();
    expect(hexToRgb('nonsense')).toBeNull();
  });
});

describe('buildVectorPdfContent', () => {
  it('emits m/l/h/S operators with the mm→pt matrix and y-flip', () => {
    const content = buildVectorPdfContent([square], 210, 297);
    expect(content).toContain(`${fmt(10 * (72 / 25.4))} ${fmt((297 - 10) * (72 / 25.4))} m`);
    expect(content).toContain(`${fmt(60 * (72 / 25.4))} ${fmt((297 - 35) * (72 / 25.4))} l`);
    expect(content).toContain('h\n');
    expect(content).toContain('0 0 0 RG\n');
    expect(content.trim().endsWith('S')).toBe(true);
    // No raster artifacts in vector mode.
    expect(content).not.toContain('Do');
    expect(content).not.toContain('BI');
  });

  it('fills closed geometry with rg/f when only a fill is set', () => {
    const content = buildVectorPdfContent(
      [{ ...square, fillColor: '#ff0000', strokeColor: undefined }],
      100, 100,
    );
    expect(content).toContain('1 0 0 rg\n');
    expect(content).toContain('rg\nf\n');
    expect(content).not.toContain(' S\n');
  });

  it('draws ARMS marks as vector primitives, not bitmaps', () => {
    const layout = {
      spec: {} as never,
      bounds: { x: 0, y: 0, width: 10, height: 10 },
      cornerMarginMm: 5,
      marks: [],
      order: [] as never[],
      geometry: [
        { kind: 'circle', cx: 15, cy: 15, r: 2.5, filled: true },
        { kind: 'square', x: 40, y: 40, w: 3, h: 3, filled: false },
        { kind: 'segment', x1: 0, y1: 0, x2: 8, y2: 0 },
      ],
    } as unknown as ArmsMarkLayout;

    const content = buildVectorPdfContent([], 100, 100, layout);
    expect(content).toContain('re');            // square → rectangle op
    expect(content.match(/ c\n/g)?.length).toBe(4); // circle → four Béziers
    expect(content).toContain('m\n');           // segment start
    expect(content).toContain('l S\n');         // segment stroke
  });
});

describe('native Bézier curves', () => {
  const curve: VectorPdfCurve = {
    anchors: [
      { x: 10, y: 50, handleOut: { x: 20, y: 20 } },
      { x: 50, y: 10, handleIn: { x: 40, y: 5 }, handleOut: { x: 60, y: 15 } },
      { x: 90, y: 50, handleIn: { x: 80, y: 45 } },
    ],
    closed: true,
  };

  it('emits one c operator per span with y-flipped control points', () => {
    const content = buildVectorPdfContent([curve], 100, 100);
    // Closed 3-anchor loop → three cubic spans.
    expect(content.match(/ c\n/g)?.length).toBe(3);
    // First span c1 = anchor0.handleOut (x=20,y=20 → yUp 80).
    expect(content).toContain(
      `${fmt(20 * (72 / 25.4))} ${fmt(80 * (72 / 25.4))} ` +
      `${fmt(40 * (72 / 25.4))} ${fmt(95 * (72 / 25.4))} ` +
      `${fmt(50 * (72 / 25.4))} ${fmt(90 * (72 / 25.4))} c`,
    );
    // Wrap-around span reuses anchor0 as endpoint and anchor2.handleOut→anchor0.handleIn.
    expect(content).toContain(`${fmt(80 * (72 / 25.4))} ${fmt(55 * (72 / 25.4))}`);
  });

  it('falls back to anchors when handles are absent', () => {
    const straightish: VectorPdfCurve = {
      anchors: [
        { x: 0, y: 0 },
        { x: 30, y: 30, handleIn: { x: 10, y: 10 } },
      ],
      closed: false,
    };
    const content = buildVectorPdfContent([straightish], 100, 100);
    // c1 falls back to prev anchor (0,0), c2 uses the explicit handleIn.
    expect(content).toContain(
      `${fmt(0)} ${fmt(100 * (72 / 25.4))} ` +
      `${fmt(10 * (72 / 25.4))} ${fmt(90 * (72 / 25.4))} ` +
      `${fmt(30 * (72 / 25.4))} ${fmt(70 * (72 / 25.4))} c`,
    );
    expect(content.match(/ c\n/g)?.length).toBe(1); // open path, no wrap span
    expect(content).not.toContain('h\n');
  });

  it('keeps polylines untouched when mixed with curves', () => {
    const line: VectorPdfPath = {
      pointsMm: [{ x: 1, y: 1 }, { x: 9, y: 9 }],
      closed: false,
    };
    const content = buildVectorPdfContent([line, curve], 100, 100);
    expect(content).toContain(' l\n');
    expect(content).toContain(' c\n');
  });
});

describe('generatePureVectorPdf', () => {
  it('produces a structurally valid PDF whose xref offsets resolve exactly', async () => {
    const blob = generatePureVectorPdf([square], 210, 297);
    const text = await pdfText(blob);

    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text.endsWith('%%EOF')).toBe(true);
    expect(text).toContain('/MediaBox [0 0 595.276 841.89]');
    expect(text).not.toContain('/DCTDecode');
    expect(text).not.toContain('/Image');

    const rows = text
      .slice(text.indexOf('xref'), text.indexOf('trailer'))
      .split('\n')
      .filter((line) => line.endsWith(' n ') || line.trimEnd().endsWith(' n'));
    expect(rows.length).toBe(4);
    rows.forEach((row, index) => {
      const offset = parseInt(row.trim().split(' ')[0]!, 10);
      expect(text.slice(offset)).toMatch(new RegExp(`^${index + 1} 0 obj`));
    });

    const startxref = parseInt(text.match(/startxref\n(\d+)/)![1]!, 10);
    expect(text.slice(startxref, startxref + 4)).toBe('xref');

    // /Length must equal the actual stream byte count.
    const lengthMatch = text.match(/\/Length (\d+) >>\nstream\n/)!;
    const streamStart = text.indexOf('stream\n') + 'stream\n'.length;
    const streamEnd = text.indexOf('endstream', streamStart);
    expect(parseInt(lengthMatch[1]!, 10)).toBe(streamEnd - streamStart);
  });
});

function fmt(n: number): string {
  return (Math.round(n * 1000) / 1000).toString();
}
