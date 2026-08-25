/**
 * Pure TypeScript raster print encoders (no native deps, no canvas required).
 * All encoders accept RGBA pixel buffers and emit byte-exact container formats.
 */

export interface ImageBuffer {
  width: number;
  height: number;
  data: Uint8ClampedArray; // RGBA
}

const DPI_PER_METER = 39.3701;

/** Encodes RGBA pixels into an uncompressed 24-bit bottom-up Windows BMP. */
export function encodeBMP(image: ImageBuffer, dpi: number): Uint8Array {
  const { width, height, data } = image;
  const ppm = Math.round(dpi * DPI_PER_METER);
  const rowSize = Math.floor((24 * width + 31) / 32) * 4;
  const pixelArraySize = rowSize * height;
  const fileSize = 54 + pixelArraySize;

  const buffer = new Uint8Array(fileSize);
  const view = new DataView(buffer.buffer);

  buffer[0] = 0x42; buffer[1] = 0x4d;
  view.setUint32(2, fileSize, true);
  view.setUint32(10, 54, true);

  view.setUint32(14, 40, true);
  view.setInt32(18, width, true);
  view.setInt32(22, height, true); // positive → bottom-up rows
  view.setUint16(26, 1, true);
  view.setUint16(28, 24, true);
  view.setUint32(30, 0, true); // BI_RGB
  view.setUint32(34, pixelArraySize, true);
  view.setInt32(38, ppm, true);
  view.setInt32(42, ppm, true);

  for (let y = 0; y < height; y++) {
    const srcRow = height - 1 - y;
    let destIdx = 54 + y * rowSize;
    for (let x = 0; x < width; x++) {
      const srcIdx = (srcRow * width + x) * 4;
      buffer[destIdx] = data[srcIdx + 2]!;
      buffer[destIdx + 1] = data[srcIdx + 1]!;
      buffer[destIdx + 2] = data[srcIdx]!;
      destIdx += 3;
    }
  }

  return buffer;
}

/** Baseline TIFF IFD entries written below (must match writeTag call count). */
const TIFF_TAG_COUNT = 12;

/**
 * Encodes RGBA pixels into an uncompressed 24-bit baseline TIFF:
 * RGB, single strip, no compression, X+Y resolution in inches.
 */
export function encodeTIFF(image: ImageBuffer, dpi: number): Uint8Array {
  const { width, height, data } = image;
  const ifdOffset = 8;
  // count(2) + entries(TIFF_TAG_COUNT × 12) + next-IFD pointer(4)
  const ifdSize = 2 + TIFF_TAG_COUNT * 12 + 4;
  const resValuesOffset = ifdOffset + ifdSize; // two RATIONALs (16 bytes)
  const bitsPerSampleOffset = resValuesOffset + 16; // three SHORTs (6 bytes)
  const imageDataOffset = bitsPerSampleOffset + 6;

  const rawImageDataSize = width * height * 3;
  const fileSize = imageDataOffset + rawImageDataSize;

  const buffer = new Uint8Array(fileSize);
  const view = new DataView(buffer.buffer);

  // Little-endian ("II"), magic 42, first IFD at byte 8.
  buffer[0] = 0x49; buffer[1] = 0x49;
  view.setUint16(2, 42, true);
  view.setUint32(4, ifdOffset, true);

  let p = ifdOffset;
  view.setUint16(p, TIFF_TAG_COUNT, true); p += 2;

  const writeTag = (tag: number, type: number, count: number, value: number) => {
    view.setUint16(p, tag, true);
    view.setUint16(p + 2, type, true);
    view.setUint32(p + 4, count, true);
    view.setUint32(p + 8, value, true);
    p += 12;
  };

  writeTag(256, 4, 1, width);                // ImageWidth
  writeTag(257, 4, 1, height);               // ImageLength
  writeTag(258, 3, 3, bitsPerSampleOffset);  // BitsPerSample → [8,8,8]
  writeTag(259, 3, 1, 1);                    // Compression: none
  writeTag(262, 3, 1, 2);                    // PhotometricInterpretation: RGB
  writeTag(273, 4, 1, imageDataOffset);      // StripOffsets
  writeTag(277, 3, 1, 3);                    // SamplesPerPixel
  writeTag(278, 4, 1, height);               // RowsPerStrip
  writeTag(279, 4, 1, rawImageDataSize);     // StripByteCounts
  writeTag(282, 5, 1, resValuesOffset);      // XResolution RATIONAL
  writeTag(283, 5, 1, resValuesOffset + 8);  // YResolution RATIONAL
  writeTag(296, 3, 1, 2);                    // ResolutionUnit: inch

  view.setUint32(p, 0, true); // no next IFD

  // dpi / 1 rationals for X then Y.
  view.setUint32(resValuesOffset, dpi, true);
  view.setUint32(resValuesOffset + 4, 1, true);
  view.setUint32(resValuesOffset + 8, dpi, true);
  view.setUint32(resValuesOffset + 12, 1, true);

  view.setUint16(bitsPerSampleOffset, 8, true);
  view.setUint16(bitsPerSampleOffset + 2, 8, true);
  view.setUint16(bitsPerSampleOffset + 4, 8, true);

  let destIdx = imageDataOffset;
  for (let i = 0; i < data.length; i += 4) {
    buffer[destIdx++] = data[i]!;
    buffer[destIdx++] = data[i + 1]!;
    buffer[destIdx++] = data[i + 2]!;
  }

  return buffer;
}
