import { encodeBMP, encodeTIFF, type ImageBuffer } from './encoders.js';
import { computePrintDimensions, buildImagePdf, type PrintDpi } from './image-export.js';

function solidBuffer(width: number, height: number, rgba: [number, number, number, number]): ImageBuffer {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = rgba[0]; data[i + 1] = rgba[1]; data[i + 2] = rgba[2]; data[i + 3] = rgba[3];
  }
  return { width, height, data };
}

describe('computePrintDimensions', () => {
  it('floors mm → px at each print DPI target', () => {
    // A4: 210mm × 297mm
    expect(computePrintDimensions(210, 297, 150)).toMatchObject({
      widthPx: Math.floor(210 * (150 / 25.4)),
      heightPx: Math.floor(297 * (150 / 25.4)),
    });
    expect(computePrintDimensions(210, 297, 300)).toMatchObject({ widthPx: 2480 });
    expect(computePrintDimensions(210, 297, 600).widthPx).toBe(Math.floor(210 * (600 / 25.4)));
    // Exact-fit case stays exact.
    expect(computePrintDimensions(25.4, 25.4, 300).widthPx).toBe(300);
  });
});

describe('encodeBMP', () => {
  it('writes a valid BITMAPINFOHEADER with correct size and DPI', () => {
    const img = solidBuffer(3, 2, [255, 0, 0, 255]);
    const bytes = encodeBMP(img, 300);
    const view = new DataView(bytes.buffer);

    expect(String.fromCharCode(bytes[0]!, bytes[1]!)).toBe('BM');
    expect(view.getUint32(2, true)).toBe(bytes.length); // declared == actual
    expect(view.getUint32(14, true)).toBe(40);          // header size
    expect(view.getInt32(18, true)).toBe(3);
    expect(view.getInt32(22, true)).toBe(2);
    expect(view.getUint16(28, true)).toBe(24);          // bpp
    const ppm = Math.round(300 * 39.3701);
    expect(view.getInt32(38, true)).toBe(ppm);
    expect(view.getInt32(42, true)).toBe(ppm);
    // Row padding: 3px × 24bit = 9 bytes → padded to 12.
    expect(view.getUint32(34, true)).toBe(12 * 2);
  });

  it('stores pixels bottom-up in BGR order', () => {
    const top = solidBuffer(1, 1, [255, 0, 0, 255]);   // red
    const bytes = encodeBMP(top, 150);
    // Single-row image: bottom-up flip puts the only row at y=0.
    expect(bytes[54]).toBe(0);     // B of red
    expect(bytes[55]).toBe(0);     // G
    expect(bytes[56]).toBe(255);   // R
  });
});

describe('encodeTIFF', () => {
  it('writes a little-endian baseline TIFF with DPI rationals', () => {
    const img = solidBuffer(2, 2, [10, 20, 30, 255]);
    const bytes = encodeTIFF(img, 600);
    const view = new DataView(bytes.buffer);

    expect(String.fromCharCode(bytes[0]!, bytes[1]!)).toBe('II');
    expect(view.getUint16(2, true)).toBe(42);

    const ifdOffset = view.getUint32(4, true);
    expect(ifdOffset).toBe(8);
    const tagCount = view.getUint16(ifdOffset, true);
    expect(tagCount).toBe(12);

    // Walk entries: tag id → entry base offset.
    const entries = new Map<number, number>();
    for (let i = 0; i < tagCount; i++) {
      const base = ifdOffset + 2 + i * 12;
      entries.set(view.getUint16(base, true), base);
    }
    const valueOf = (tag: number) => view.getUint32(entries.get(tag)! + 8, true);

    // SHORT/LONG values are inline in the entry; RATIONALs are offsets.
    expect(valueOf(256)).toBe(2);                          // ImageWidth
    expect(valueOf(279)).toBe(2 * 2 * 3);                  // StripByteCounts
    expect(valueOf(277)).toBe(3);                          // SamplesPerPixel

    const resOffset = valueOf(282);                        // XResolution RATIONAL
    expect(view.getUint32(resOffset, true)).toBe(600);
    expect(view.getUint32(resOffset + 4, true)).toBe(1);
    const resYOffset = valueOf(283);
    expect(view.getUint32(resYOffset, true)).toBe(600);
    expect(valueOf(296)).toBe(2); // ResolutionUnit: inch

    // Declared file size equals actual allocation.
    expect(bytes.length).toBe(8 + 2 + 12 * 12 + 4 + 16 + 6 + 2 * 2 * 3);
  });

  it('drops alpha and keeps RGB component order', () => {
    const img = solidBuffer(1, 1, [250, 100, 5, 128]);
    const bytes = encodeTIFF(img, 300);
    const dataStart = 8 + 2 + 12 * 12 + 4 + 16 + 6;
    expect([bytes[dataStart], bytes[dataStart + 1], bytes[dataStart + 2]]).toEqual([250, 100, 5]);
  });
});

describe('buildImagePdf', () => {
  // 1×1 red JPEG is unnecessary — the builder treats the byte blob opaquely.
  const fakeJpegUrl = 'data:image/jpeg;base64,' +
    Buffer.from([0xff, 0xd8, 0xff, 0xd9]).toString('base64');

  it('emits a structurally valid single-page PDF with computed xref offsets', async () => {
    const blob = buildImagePdf(fakeJpegUrl, 2480, 3508, 210, 297);
    const text = await blob.text();

    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text.endsWith('%%EOF')).toBe(true);
    expect(text).toContain('/Subtype /Image');
    expect(text).toContain('/Filter /DCTDecode');
    expect(text).toContain('/Width 2480');
    expect(text).toContain('/Height 3508');
    // A4 media box in points.
    expect(text).toContain('/MediaBox [0 0 595.28 841.89]');
    // xref entry count covers objects + free entry.
    expect(text).toContain('xref\n0 6');

    // Every xref offset must point exactly at its "N 0 obj" token.
    const xrefBlock = text.slice(text.indexOf('xref'), text.indexOf('trailer'));
    const rows = xrefBlock.split('\n').filter((l) => l.endsWith('n ') || l.endsWith(' n'));
    expect(rows.length).toBe(5);
    rows.forEach((row, objIndex) => {
      const offset = parseInt(row.trim().split(' ')[0]!, 10);
      expect(text.slice(offset)).toMatch(new RegExp(`^${objIndex + 1} 0 obj`));
    });

    // startxref must point at the xref keyword itself.
    const startxref = parseInt(text.match(/startxref\n(\d+)/)![1]!, 10);
    expect(text.slice(startxref, startxref + 4)).toBe('xref');
  });

  it('sizes the content stream transform to the page', async () => {
    const blob = buildImagePdf(fakeJpegUrl, 1240, 1754, 105, 148.5);
    const text = await blob.text();
    expect(text).toContain('297.64 0 0 420.94 0 0 cm');
    expect(text).toContain(`/Length ${'q\n297.64 0 0 420.94 0 0 cm\n/Img1 Do\nQ\n'.length} >>`);
  });
});

// Type-level guard: PrintDpi union is what the dialog wires up.
const _dpiCheck: Array<PrintDpi> = [150, 300, 600];
void _dpiCheck;
