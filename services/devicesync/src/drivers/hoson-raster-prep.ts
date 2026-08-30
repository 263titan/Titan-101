// Hoson XP600 raster preparation: maps VSDT contone dither streams from the
// RIP engine into per-channel physical nozzle-row fire masks (CMYK + W1 + W2).
//
// INPUT FORMAT (matches Rust `titan-rip::screening::AdvancedScreener::screen_vsdt`):
//   `data` is an array of `width * height * channels` bytes, interleaved per
//   pixel: `data[(y*width + x)*channels + c]` holds the VSDT drop level for
//   channel `c` at pixel (x, y). Each level is one byte encoding 0..3:
//     0b00 (0) -> off     (nozzle does NOT fire)
//     0b01 (1) -> small
//     0b10 (2) -> medium
//     0b11 (3) -> large
//   Any non-zero level fires the nozzle.
//
// OUTPUT FORMAT (matches Rust `spooler::build_data_frame`'s `raster_bits`):
//   an array of `channels` packed bitmasks, one bit per pixel position,
//   MSB-first within each byte: bit set = nozzle fires. Each mask has
//   `ceil(width*height/8)` bytes. These are the per-channel payloads sent as
//   `FrameCommand::Data` frames by the Hoson driver.
//
// DROP-VOLUME NOTE: the interlace only cares about fire/no-fire per pixel, so
// it is decoupled from the actual pL magnitude. The runtime pL lookup lives in
// the printer profile (`ExtendedPrinterProfile.printhead.dropVolumesPl`) and
// mirrors the XP600 values in Rust `media_profile.rs`.

/** VSDT drop levels (2-bit). */
export const VSDT_OFF = 0;
export const VSDT_SMALL = 1;
export const VSDT_MEDIUM = 2;
export const VSDT_LARGE = 3;

/** Packed bit length for one fire mask covering `pixelCount` bits. */
export function maskBufferLength(pixelCount: number): number {
  return Math.ceil(pixelCount / 8);
}

/** Number of pixels required to fill a mask holding `byteCount` bytes. */
export function maskPixelCount(byteCount: number): number {
  return byteCount * 8;
}

/** Set the bit at `bitIndex` (0-indexed from the first pixel) in an MSB-first mask. */
export function setMaskBit(mask: Uint8Array, bitIndex: number): void {
  const byteIndex = Math.floor(bitIndex / 8);
  const bitInByte = 7 - (bitIndex % 8);
  mask[byteIndex] = (mask[byteIndex] ?? 0) | (1 << bitInByte);
}

/** Read the bit at `bitIndex` from an MSB-first mask (0 or 1). */
export function getMaskBit(mask: Uint8Array, bitIndex: number): number {
  const byteIndex = Math.floor(bitIndex / 8);
  const bitInByte = 7 - (bitIndex % 8);
  return ((mask[byteIndex] ?? 0) >>> bitInByte) & 1;
}

/**
 * Decode an interleaved titan-rip VSDT dither buffer into per-channel fire
 * masks (MSB-first, 1 bit per pixel, non-zero drop => fires).
 *
 * @param data      titan-rip VSDT levels (byte per pixel per channel, interleaved).
 * @param width     pixel width of the band.
 * @param height    pixel height of the band.
 * @param channels  physical channel count (6 for XP600).
 * @param minLevel  minimum drop level that fires (default 1 = any non-zero).
 * @returns         `channels` packed fire masks.
 */
export function vsdtInterleavedToChannelMasks(
  data: Uint8Array,
  width: number,
  height: number,
  channels: number,
  minLevel = VSDT_SMALL,
): Uint8Array[] {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new Error('vsdtInterleavedToChannelMasks: width/height must be positive integers');
  }
  if (!Number.isInteger(channels) || channels <= 0) {
    throw new Error('vsdtInterleavedToChannelMasks: channels must be a positive integer');
  }
  const expected = width * height * channels;
  if (data.byteLength < expected) {
    throw new Error(
      `vsdtInterleavedToChannelMasks: expected ${expected} bytes (${width}x${height}x${channels}) but got ${data.byteLength}`,
    );
  }

  const pixelCount = width * height;
  const byteLen = maskBufferLength(pixelCount);
  const masks: Uint8Array[] = [];
  for (let c = 0; c < channels; c++) masks.push(new Uint8Array(byteLen));

  for (let y = 0; y < height; y++) {
    const rowBase = y * width * channels;
    for (let x = 0; x < width; x++) {
      const bitIndex = y * width + x;
      for (let c = 0; c < channels; c++) {
        const level = data[rowBase + x * channels + c]!;
        if (level >= minLevel) setMaskBit(masks[c]!, bitIndex);
      }
    }
  }

  return masks;
}

/** Total fire count (set bits) across a mask. */
export function countFireBits(mask: Uint8Array): number {
  let count = 0;
  for (const byte of mask) {
    let v = byte;
    while (v !== 0) {
      v &= v - 1;
      count++;
    }
  }
  return count;
}

/** Pack a mask back into a 2-bit-per-pixel buffer (0 = off, level = fires). */
export function channelMasksTo2Bit(
  masks: Uint8Array[],
  channels: number,
  width: number,
  height: number,
  dropLevel = VSDT_SMALL,
): Uint8Array {
  if (masks.length < channels) {
    throw new Error(`channelMasksTo2Bit: expected ${channels} masks, got ${masks.length}`);
  }
  const pixelCount = width * height;
  const out = new Uint8Array(pixelCount * channels);
  for (let c = 0; c < channels; c++) {
    const mask = masks[c]!;
    for (let i = 0; i < pixelCount; i++) {
      if (getMaskBit(mask, i) === 1) out[i * channels + c] = dropLevel;
    }
  }
  return out;
}
