// Hoson XP600 DeviceDriver implementation for DeviceSync.
//
// Wire framing follows the canonical 16-byte Hoson/BYHX binary frame protocol
// defined in Rust `titan-rip::spooler` (see spooler.rs). Byte-for-byte layout
// is reproduced here so frames produced by this driver are decodable by the
// Rust engine and vice-versa:
//
//   Offset  Size  Field          Encoding
//   0       1     stx            0x02
//   1       1     command        0x01 data, 0x02 status, 0x10 jobStart,
//                                0x11 jobEnd, 0x12 jobAbort, ...
//   2       2     sequence       u16 LE
//   4       4     data_length    u32 LE (payload length)
//   8       1     channel_id     0=C 1=M 2=Y 3=K 4=W1 5=W2
//   9       1     resolution     0x01=600dpi 0x02=1200dpi 0x04=2400dpi
//   10      2     pass_number    u16 LE
//   12      4     reserved       0x00
//   ...
//   checksum byte = XOR(all 16 header bytes) XOR XOR(payload bytes)

import { generateId } from '@titan/common';
import { getExtendedPrinterProfileByModel } from '@titan/motion-hal';
import type { ExtendedPrinterProfile } from '@titan/motion-hal';
import type { DeviceDriver, DeviceStatusUpdate } from './device-driver.js';

export const HOSON_STX = 0x02;
export const HOSON_HEADER_LEN = 16;

export const HOSON_CMD = {
  Data: 0x01,
  StatusQuery: 0x02,
  StatusResponse: 0x03,
  JobStart: 0x10,
  JobEnd: 0x11,
  JobAbort: 0x12,
  Purge: 0x20,
  HeadStrike: 0x21,
} as const;

/** 6-channel default mapping on the XP600 (CMYK + dual white). */
export const HOSON_CHANNELS = ['C', 'M', 'Y', 'K', 'W1', 'W2'] as const;

export interface HosonFrame {
  stx: number;
  command: number;
  seq: number;
  dataLength: number;
  channelId: number;
  resolutionFlags: number;
  passNumber: number;
  payload: Uint8Array;
  checksum: number;
}

/** Raw printer telemetry reported by a transport (→ DeviceStatusUpdate). */
export interface HosonStatus {
  ready: boolean;
  printing: boolean;
  error: boolean;
  headTempC: number;
  inkLevels: Array<{ channel: string; color: string; percentRemaining: number }>;
}

export interface HosonTransport {
  connect(address: string): Promise<void>;
  disconnect(): Promise<void>;
  sendFrame(frame: HosonFrame): Promise<void>;
  queryStatus(): Promise<HosonStatus>;
  isConnected(): boolean;
}

/** Deterministic, offline-emulated transport matching the DeviceDriver lifecycle. */
export class SimHosonTransport implements HosonTransport {
  private connected = false;
  private ready = true;
  private printing = false;
  private error = false;
  private headTempC = 31.8;
  private inkLevels = [
    { channel: 'C', color: 'Cyan', percentRemaining: 98 },
    { channel: 'M', color: 'Magenta', percentRemaining: 95 },
    { channel: 'Y', color: 'Yellow', percentRemaining: 91 },
    { channel: 'K', color: 'Black', percentRemaining: 97 },
    { channel: 'W1', color: 'White1', percentRemaining: 94 },
    { channel: 'W2', color: 'White2', percentRemaining: 94 },
  ];

  async connect(_address: string): Promise<void> {
    this.connected = true;
    this.ready = true;
    this.printing = false;
  }

  async disconnect(): Promise<void> {
    this.connected = false;
    this.ready = true;
    this.printing = false;
  }

  async sendFrame(frame: HosonFrame): Promise<void> {
    if (!this.connected) throw new Error('Hoson transport not connected');
    // Re-verify the XOR checksum against the raw header + payload for parity
    // with the Rust decoder (rejects corrupted frames in the simulated path).
    const computed = checksumForHeader(headerBytes(frame), frame.payload);
    if (computed !== frame.checksum) {
      throw new Error(`Hoson frame checksum mismatch: got 0x${frame.checksum.toString(16)}, expected 0x${computed.toString(16)}`);
    }
    if (frame.command === HOSON_CMD.JobStart) this.printing = true;
    if (frame.command === HOSON_CMD.JobEnd || frame.command === HOSON_CMD.JobAbort) {
      this.printing = false;
    }
    if (frame.command === HOSON_CMD.Purge) this.headTempC = Math.min(38, this.headTempC + 0.4);
  }

  async queryStatus(): Promise<HosonStatus> {
    return {
      ready: this.connected && this.ready,
      printing: this.connected && this.printing,
      error: this.connected && this.error,
      headTempC: this.headTempC,
      inkLevels: this.inkLevels.map((l) => ({ ...l })),
    };
  }

  isConnected(): boolean {
    return this.connected;
  }
}

/** Build the 16-byte header buffer for a frame (canonical layout above). */
export function headerBytes(frame: HosonFrame): Uint8Array {
  const header = new Uint8Array(HOSON_HEADER_LEN);
  header[0] = frame.stx & 0xff;
  header[1] = frame.command & 0xff;
  header[2] = frame.seq & 0xff;
  header[3] = (frame.seq >> 8) & 0xff;
  header[4] = frame.dataLength & 0xff;
  header[5] = (frame.dataLength >> 8) & 0xff;
  header[6] = (frame.dataLength >> 16) & 0xff;
  header[7] = (frame.dataLength >>> 24) & 0xff;
  header[8] = frame.channelId & 0xff;
  header[9] = frame.resolutionFlags & 0xff;
  header[10] = frame.passNumber & 0xff;
  header[11] = (frame.passNumber >> 8) & 0xff;
  // header[12..16] reserved = 0x00
  return header;
}

/** XOR of all 16 header bytes XOR every payload byte (mirrors FrameHeader::checksum). */
export function checksumForHeader(header: Uint8Array, payload: Uint8Array): number {
  let acc = 0;
  for (let i = 0; i < header.length; i++) acc ^= header[i]!;
  for (let i = 0; i < payload.length; i++) acc ^= payload[i]!;
  return acc & 0xff;
}

/** Serialize a frame into the full wire byte stream: header + payload + checksum. */
export function frameToBytes(frame: HosonFrame): Uint8Array {
  const header = headerBytes(frame);
  const out = new Uint8Array(HOSON_HEADER_LEN + frame.payload.length + 1);
  out.set(header, 0);
  out.set(frame.payload, HOSON_HEADER_LEN);
  out[out.length - 1] = frame.checksum;
  return out;
}

/** Resolution flags, mirroring ResolutionFlags::from_dpi in titan-rip. */
export function resolutionFlagsForDpi(dpi: number): number {
  if (dpi <= 600) return 0x01;
  if (dpi <= 1200) return 0x02;
  return 0x04;
}

export class HosonXp600Driver implements DeviceDriver {
  readonly vendor = 'Hoson';
  readonly model = 'XP600-V3';

  private transport: HosonTransport;
  private profile: ExtendedPrinterProfile;
  private activeJobId: string | null = null;
  private jobProgress = 0;
  private sequenceNumber = 0;
  private currentState: 'idle' | 'busy' | 'warming-up' = 'idle';
  private resolutionDpi = 720;

  constructor(transport?: HosonTransport) {
    this.transport = transport ?? new SimHosonTransport();
    this.profile = getExtendedPrinterProfileByModel('hoson-xp600')!;
  }

  async connect(address: string): Promise<void> {
    this.currentState = 'warming-up';
    await this.transport.connect(address);
    this.currentState = 'idle';
  }

  async disconnect(): Promise<void> {
    this.activeJobId = null;
    this.jobProgress = 0;
    this.currentState = 'idle';
    await this.transport.disconnect();
  }

  async sendJob(data: Uint8Array): Promise<string> {
    if (!this.transport.isConnected()) {
      throw new Error('Device not connected');
    }

    const jobId = `hoson-xp600-${generateId()}`;
    this.activeJobId = jobId;
    this.currentState = 'busy';
    this.jobProgress = 0;

    const flags = resolutionFlagsForDpi(this.resolutionDpi);

    await this.transport.sendFrame(
      this.buildFrame(HOSON_CMD.JobStart, 0, flags, 0, new Uint8Array(0)),
    );

    const chunkSize = 4096;
    const totalChunks = Math.ceil(data.byteLength / chunkSize) || 1;

    for (let i = 0; i < totalChunks; i++) {
      if (this.activeJobId === null) {
        await this.transport.sendFrame(
          this.buildFrame(HOSON_CMD.JobAbort, 0, flags, 0, new Uint8Array(0)),
        );
        throw new Error('Job cancelled');
      }
      const start = i * chunkSize;
      const end = Math.min(start + chunkSize, data.byteLength);
      const chunk = data.subarray(start, end);
      const channelId = i % HOSON_CHANNELS.length;
      const passNumber = Math.floor(i / HOSON_CHANNELS.length);
      await this.transport.sendFrame(
        this.buildFrame(HOSON_CMD.Data, channelId, flags, passNumber, new Uint8Array(chunk)),
      );
      this.jobProgress = Math.round(((i + 1) / totalChunks) * 100);
    }

    await this.transport.sendFrame(
      this.buildFrame(HOSON_CMD.JobEnd, 0, flags, 0, new Uint8Array(0)),
    );

    this.jobProgress = 100;
    this.activeJobId = null;
    this.currentState = 'idle';
    return jobId;
  }

  async cancelJob(jobId: string): Promise<void> {
    if (this.activeJobId === jobId) {
      this.activeJobId = null;
      this.jobProgress = 0;
      this.currentState = 'idle';
    }
  }

  async getStatus(): Promise<DeviceStatusUpdate> {
    const status = await this.transport.queryStatus();
    return {
      state: this.currentState,
      inkLevels: status.inkLevels.map((l) => ({ ...l })),
      currentJobId: this.activeJobId ?? undefined,
      jobProgress: this.jobProgress,
      errorCodes: status.error ? ['HOSON_HEAD_ERROR'] : [],
    };
  }

  getProfile(): ExtendedPrinterProfile {
    return this.profile;
  }

  setResolutionDpi(dpi: number): void {
    this.resolutionDpi = dpi;
  }

  /** Build a canonical 16-byte frame (header + payload + XOR checksum). */
  public buildFrame(
    command: number,
    channelId: number,
    resolutionFlags: number,
    passNumber: number,
    payload: Uint8Array,
  ): HosonFrame {
    this.sequenceNumber = (this.sequenceNumber + 1) & 0xffff;
    const frame: HosonFrame = {
      stx: HOSON_STX,
      command: command & 0xff,
      seq: this.sequenceNumber,
      dataLength: payload.byteLength,
      channelId: channelId & 0xff,
      resolutionFlags: resolutionFlags & 0xff,
      passNumber: passNumber & 0xffff,
      payload,
      checksum: 0,
    };
    frame.checksum = checksumForHeader(headerBytes(frame), payload);
    return frame;
  }

  getSequenceNumber(): number {
    return this.sequenceNumber;
  }
}
