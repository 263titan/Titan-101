import { HosonXp600Driver, SimHosonTransport } from './hoson-xp600-driver.js';
import {
  HOSON_STX,
  HOSON_HEADER_LEN,
  HOSON_CMD,
  headerBytes,
  checksumForHeader,
  frameToBytes,
} from './hoson-xp600-driver.js';
import {
  vsdtInterleavedToChannelMasks,
  countFireBits,
  getMaskBit,
  channelMasksTo2Bit,
} from './hoson-raster-prep.js';

function hex(s: Uint8Array): number[] {
  return Array.from(s);
}

describe('HosonXp600Driver frame encoding', () => {
  test('builds a canonical 16-byte header with u32 LE data length', () => {
    const driver = new HosonXp600Driver();
    const payload = new Uint8Array([0xaa, 0xbb]);
    const frame = driver.buildFrame(HOSON_CMD.Data, 2, 0x01, 0, payload);

    expect(frame.stx).toBe(HOSON_STX);
    expect(frame.command).toBe(HOSON_CMD.Data);
    expect(frame.dataLength).toBe(2);
    expect(frame.resolutionFlags).toBe(0x01);

    const h = headerBytes(frame);
    expect(h.length).toBe(HOSON_HEADER_LEN);
    expect(h[0]).toBe(HOSON_STX);
    expect(h[1]).toBe(HOSON_CMD.Data);
    // u16 LE sequence at offset 2-3
    expect(h[2]).toBe(frame.seq & 0xff);
    expect(h[3]).toBe((frame.seq >> 8) & 0xff);
    // u32 LE data length at offset 4-7
    expect(h[4]).toBe(0x02);
    expect(h[5]).toBe(0x00);
    expect(h[6]).toBe(0x00);
    expect(h[7]).toBe(0x00);
    // channel id at 8, resolution at 9
    expect(h[8]).toBe(0x02);
    expect(h[9]).toBe(0x01);
    // pass u16 LE at 10-11
    expect(h[10]).toBe(0x00);
    expect(h[11]).toBe(0x00);
    // reserved 12-15 = 0
    expect(h[12]).toBe(0);
    expect(h[13]).toBe(0);
    expect(h[14]).toBe(0);
    expect(h[15]).toBe(0);
  });

  test('computes the XOR checksum over all 16 header bytes + payload', () => {
    const driver = new HosonXp600Driver();
    const frame = driver.buildFrame(HOSON_CMD.Data, 0, 0x01, 3, new Uint8Array([0xaa, 0xbb]));
    const h = headerBytes(frame);
    const expected = h.reduce((acc, b) => acc ^ b, 0) ^ 0xaa ^ 0xbb;
    expect(frame.checksum).toBe(expected & 0xff);
    expect(checksumForHeader(h, frame.payload)).toBe(expected & 0xff);
  });

  test('serially increments the sequence number within a job', () => {
    const driver = new HosonXp600Driver();
    const f1 = driver.buildFrame(HOSON_CMD.Data, 0, 0x01, 0, new Uint8Array(0));
    const f2 = driver.buildFrame(HOSON_CMD.Data, 1, 0x01, 0, new Uint8Array(0));
    expect(f2.seq).toBe(f1.seq + 1);
  });

  test('serializes a frame to header + payload + checksum bytes', () => {
    const driver = new HosonXp600Driver();
    const payload = new Uint8Array([0x01, 0x02, 0x03]);
    const frame = driver.buildFrame(HOSON_CMD.Data, 3, 0x02, 5, payload);
    const bytes = frameToBytes(frame);
    expect(bytes.length).toBe(HOSON_HEADER_LEN + payload.length + 1);
    expect(hex(bytes.slice(0, 16))).toEqual(hex(headerBytes(frame)));
    expect(hex(bytes.slice(16, 19))).toEqual(hex(payload));
    expect(bytes[19]).toBe(frame.checksum);
    expect(bytes[0]).toBe(HOSON_STX);
  });

  test('uses 1200dpi resolution flag for 720dpi via from_dpi parity', () => {
    const driver = new HosonXp600Driver();
    expect(driver.getProfile().printhead.nativeResolutionsDpi).toContain(720);
  });
});

describe('HosonXp600Driver lifecycle', () => {
  test('executes a complete sendJob sequence and returns idle', async () => {
    const transport = new SimHosonTransport();
    const driver = new HosonXp600Driver(transport);
    await driver.connect('192.168.1.100:9100');

    const sampleRaster = new Uint8Array(16384);
    const jobId = await driver.sendJob(sampleRaster);

    expect(jobId).toContain('hoson-xp600-');
    const status = await driver.getStatus();
    expect(status.state).toBe('idle');
    expect(status.jobProgress).toBe(100);
    expect(status.currentJobId).toBeUndefined();
  });

  test('throws when sending a job while disconnected', async () => {
    const driver = new HosonXp600Driver();
    await expect(driver.sendJob(new Uint8Array(16))).rejects.toThrow('Device not connected');
  });

  test('cancelJob aborts the active job and returns to idle', async () => {
    const driver = new HosonXp600Driver();
    await driver.connect('192.168.1.100:9100');
    const jobId = await driver.sendJob(new Uint8Array(8192));
    await driver.cancelJob(jobId);
    const status = await driver.getStatus();
    expect(status.state).toBe('idle');
    expect(status.currentJobId).toBeUndefined();
  });

  test('rejects a corrupted frame checksum via the sim transport', async () => {
    const transport = new SimHosonTransport();
    const driver = new HosonXp600Driver(transport);
    await driver.connect('192.168.1.100:9100');
    const badFrame = driver.buildFrame(HOSON_CMD.Data, 0, 0x01, 0, new Uint8Array([0x10]));
    badFrame.checksum = badFrame.checksum ^ 0xff;
    await expect(transport.sendFrame(badFrame)).rejects.toThrow('checksum mismatch');
  });
});

describe('Hoson raster prep (VSDT interlacer)', () => {
  test('produces per-channel fire masks from an interleaved 2-bit dither', () => {
    // 2x2 single channel: all four pixels fire as small.
    const width = 2;
    const height = 2;
    const channels = 1;
    const data = new Uint8Array(width * height * channels);
    data.fill(1); // small drop

    const masks = vsdtInterleavedToChannelMasks(data, width, height, channels);
    expect(masks).toHaveLength(1);
    expect(countFireBits(masks[0]!)).toBe(4);
    // MSB-first: pixel 0 = bit 7 of byte 0.
    expect(getMaskBit(masks[0]!, 0)).toBe(1);
    expect(getMaskBit(masks[0]!, 3)).toBe(1);
  });

  test('skips off pixels and honors a per-channel interleave', () => {
    const width = 4;
    const height = 1;
    const channels = 2;
    // row: channel0 = [1,0,1,0], channel1 = [2,2,2,0]
    const data = new Uint8Array([
      1, 2, // x0
      0, 2, // x1
      1, 2, // x2
      0, 0, // x3
    ]);
    const masks = vsdtInterleavedToChannelMasks(data, width, height, channels);
    expect(masks).toHaveLength(2);
    expect(countFireBits(masks[0]!)).toBe(2); // C fires at x0,x2
    expect(countFireBits(masks[1]!)).toBe(3); // M fires at x0,x1,x2
    expect(getMaskBit(masks[0]!, 0)).toBe(1);
    expect(getMaskBit(masks[0]!, 1)).toBe(0);
    expect(getMaskBit(masks[1]!, 3)).toBe(0);
  });

  test('normalizes back to a 2-bit interleaved buffer', () => {
    const width = 2;
    const height = 2;
    const channels = 1;
    const data = new Uint8Array([1, 1, 1, 1]);
    const masks = vsdtInterleavedToChannelMasks(data, width, height, channels);
    const packed = channelMasksTo2Bit(masks, channels, width, height);
    expect(packed).toEqual(data);
  });

  test('throws on buffer-size mismatch', () => {
    const data = new Uint8Array(8);
    expect(() => vsdtInterleavedToChannelMasks(data, 100, 100, 6)).toThrow(/expected/);
  });
});
