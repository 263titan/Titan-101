// ─────────────────────────────────────────────────────────────────────────────
// tcp-print-server.ts — Native TCP packet server for streaming multi-bit
// raster data to a virtual printer loop. Binds to a configurable port,
// accepts incoming tile streams with a binary packet protocol, validates
// headers, and simulates printer I/O without physical hardware.
// ─────────────────────────────────────────────────────────────────────────────

import net from 'net';
import { EventEmitter } from 'events';
import { createLogger, generateId } from '@titan/common';

const log = createLogger('devicesync:tcp-server');

// ── Binary Packet Protocol ─────────────────────────────────────────────────
// Each packet on the wire:
//   [4 bytes] magic       0x5449544E ("TITN")
//   [4 bytes] packetType  1=JOB_START, 2=TILE_DATA, 3=JOB_END, 4=ACK, 5=NACK, 6=HEARTBEAT
//   [4 bytes] payloadLen  length of following payload
//   [N bytes] payload     JSON metadata + optional binary data
//
// TILE_DATA payload:
//   [JSON metadata] terminated by 0x00
//   [binary raster data] — raw CMYK tile pixels

const MAGIC = Buffer.from([0x54, 0x49, 0x54, 0x4E]); // "TITN"

export enum PacketType {
  JOB_START = 1,
  TILE_DATA = 2,
  JOB_END = 3,
  ACK = 4,
  NACK = 5,
  HEARTBEAT = 6,
}

export interface TileMetadata {
  tileId: string;
  jobId: string;
  pageIndex: number;
  tileIndex: number;
  widthPx: number;
  heightPx: number;
  channels: number;
  bitsPerSample: number;
  dpi: number;
  totalTiles: number;
  dataLength: number;
}

export interface ServerStats {
  port: number;
  connectionsTotal: number;
  activeConnections: number;
  tilesReceived: number;
  bytesReceived: number;
  jobsReceived: number;
  errors: number;
  uptimeMs: number;
}

// ── Packet Reader ──────────────────────────────────────────────────────────

// Packet fields: type (PacketType) + payload (Buffer) — used inline by parsePacketHeader only.

function parsePacketHeader(buf: Buffer): { type: PacketType; payloadLen: number } | null {
  if (buf.length < 12) return null;
  if (!buf.subarray(0, 4).equals(MAGIC)) return null;
  const type = buf.readUInt32LE(4);
  const payloadLen = buf.readUInt32LE(8);
  if (type < 1 || type > 6) return null;
  return { type: type as PacketType, payloadLen };
}

function buildPacket(type: PacketType, payload: Buffer): Buffer {
  const header = Buffer.alloc(12);
  MAGIC.copy(header, 0);
  header.writeUInt32LE(type, 4);
  header.writeUInt32LE(payload.length, 8);
  return Buffer.concat([header, payload]);
}

// ── TCP Print Server ───────────────────────────────────────────────────────

export class TcpPrintServer extends EventEmitter {
  private server: net.Server | null = null;
  private readonly port: number;
  private startTime = 0;
  private totalConnections = 0;
  private activeConnections = 0;
  private tilesReceived = 0;
  private bytesReceived = 0;
  private jobsReceived = 0;
  private errors = 0;
  private activeJobs = new Map<string, { tileCount: number; totalTiles: number; startTime: number }>();
  private sockets = new Set<net.Socket>();

  constructor(port = 19100) {
    super();
    this.port = port;
  }

  start(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.server = net.createServer((socket) => this.handleConnection(socket));
      this.server.on('error', (err) => {
        log.error('TCP server error', err);
        this.errors++;
        reject(err);
      });
      this.server.listen(this.port, '0.0.0.0', () => {
        this.startTime = Date.now();
        log.info('TCP Print Server listening', { port: this.port });
        resolve();
      });
    });
  }

  stop(): Promise<void> {
    return new Promise((resolve) => {
      for (const sock of this.sockets) sock.destroy();
      this.sockets.clear();
      if (this.server) {
        this.server.close(() => resolve());
        this.server = null;
      } else {
        resolve();
      }
    });
  }

  stats(): ServerStats {
    return {
      port: this.port,
      connectionsTotal: this.totalConnections,
      activeConnections: this.activeConnections,
      tilesReceived: this.tilesReceived,
      bytesReceived: this.bytesReceived,
      jobsReceived: this.jobsReceived,
      errors: this.errors,
      uptimeMs: Date.now() - this.startTime,
    };
  }

  private handleConnection(socket: net.Socket): void {
    this.totalConnections++;
    this.activeConnections++;
    this.sockets.add(socket);
    const remoteAddr = `${socket.remoteAddress}:${socket.remotePort}`;
    log.info('Client connected', { remoteAddr });

    let buffer = Buffer.alloc(0);

    socket.on('data', (chunk) => {
      buffer = Buffer.from(Buffer.concat([buffer, chunk])) as Buffer<ArrayBuffer>;
      buffer = this.processBuffer(socket, buffer, remoteAddr) as typeof buffer;
    });

    socket.on('close', () => {
      this.activeConnections--;
      this.sockets.delete(socket);
      log.info('Client disconnected', { remoteAddr });
    });

    socket.on('error', (err) => {
      this.errors++;
      log.error('Socket error', err, { remoteAddr });
    });

    // Send heartbeat every 5s to keep connection alive
    const heartbeat = setInterval(() => {
      if (socket.destroyed) {
        clearInterval(heartbeat);
        return;
      }
      const hb = buildPacket(PacketType.HEARTBEAT, Buffer.alloc(0));
      socket.write(hb);
    }, 5000);

    socket.on('close', () => clearInterval(heartbeat));
  }

  private processBuffer(socket: net.Socket, _buffer: Buffer, _remoteAddr: string): Buffer {
    let consumed = 0;

    while (consumed + 12 <= _buffer.length) {
      const header = parsePacketHeader(_buffer.subarray(consumed));
      if (!header) break;

      const totalLen = 12 + header.payloadLen;
      if (consumed + totalLen > _buffer.length) break;

      const payload = _buffer.subarray(consumed + 12, consumed + totalLen);
      consumed += totalLen;

      this.handlePacket(socket, header.type, Buffer.from(payload), _remoteAddr);
    }

    return (consumed > 0 ? _buffer.subarray(consumed) : _buffer) as Buffer<ArrayBuffer>;
  }

  private handlePacket(socket: net.Socket, type: PacketType, payload: Buffer, remoteAddr: string): void {
    switch (type) {
      case PacketType.JOB_START: {
        const meta = JSON.parse(payload.toString()) as { jobId: string; totalTiles: number };
        this.jobsReceived++;
        this.activeJobs.set(meta.jobId, {
          tileCount: 0,
          totalTiles: meta.totalTiles,
          startTime: Date.now(),
        });
        log.info('Job started', { jobId: meta.jobId, totalTiles: meta.totalTiles, remoteAddr });
        this.sendAck(socket, meta.jobId, 'Job accepted');
        this.emit('job:start', meta);
        break;
      }
      case PacketType.TILE_DATA: {
        // Parse: null-terminated JSON metadata, then raw binary
        const nullIdx = payload.indexOf(0x00);
        if (nullIdx < 0) {
          this.sendNack(socket, 'Missing metadata terminator');
          return;
        }
        const metaStr = payload.subarray(0, nullIdx).toString();
        const rasterData = payload.subarray(nullIdx + 1);
        const meta = JSON.parse(metaStr) as TileMetadata;

        this.tilesReceived++;
        this.bytesReceived += rasterData.length;

        const job = this.activeJobs.get(meta.jobId);
        if (job) {
          job.tileCount++;
        }

        this.emit('tile:received', { metadata: meta, dataLength: rasterData.length });
        this.sendAck(socket, meta.tileId, `Tile ${meta.tileIndex}/${meta.totalTiles}`);
        break;
      }
      case PacketType.JOB_END: {
        const meta = JSON.parse(payload.toString()) as { jobId: string };
        const job = this.activeJobs.get(meta.jobId);
        if (job) {
          const elapsed = Date.now() - job.startTime;
          log.info('Job complete', {
            jobId: meta.jobId,
            tiles: job.tileCount,
            elapsedMs: elapsed,
            remoteAddr,
          });
          this.activeJobs.delete(meta.jobId);
        }
        this.emit('job:end', meta);
        break;
      }
      case PacketType.HEARTBEAT:
        // Respond with heartbeat
        socket.write(buildPacket(PacketType.HEARTBEAT, Buffer.alloc(0)));
        break;
      default:
        break;
    }
  }

  private sendAck(socket: net.Socket, refId: string, message: string): void {
    const payload = Buffer.from(JSON.stringify({ refId, message }));
    socket.write(buildPacket(PacketType.ACK, payload));
  }

  private sendNack(socket: net.Socket, reason: string): void {
    const payload = Buffer.from(JSON.stringify({ reason }));
    socket.write(buildPacket(PacketType.NACK, payload));
  }
}

// ── Virtual Printer Loop (test client) ─────────────────────────────────────
// Connects to the TCP server and streams tiles as if it were a real printer.

export interface VirtualPrinterConfig {
  host: string;
  port: number;
  jobId: string;
  totalTiles: number;
  tileWidthPx: number;
  tileHeightPx: number;
  channels: number;
  bitsPerSample: number;
  dpi: number;
  tileIntervalMs: number;
}

export class VirtualPrinterLoop extends EventEmitter {
  private socket: net.Socket | null = null;
  private config: VirtualPrinterConfig;
  private tileTimer: ReturnType<typeof setInterval> | null = null;
  private currentTile = 0;

  constructor(config: VirtualPrinterConfig) {
    super();
    this.config = config;
  }

  connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.socket = net.createConnection({
        host: this.config.host,
        port: this.config.port,
      });
      this.socket.once('connect', () => {
        log.info('Virtual printer connected', { host: this.config.host, port: this.config.port });
        resolve();
      });
      this.socket.once('error', reject);
    });
  }

  async startJob(): Promise<void> {
    if (!this.socket) throw new Error('Not connected');

    // Send JOB_START
    const startPayload = Buffer.from(JSON.stringify({
      jobId: this.config.jobId,
      totalTiles: this.config.totalTiles,
    }));
    this.socket.write(buildPacket(PacketType.JOB_START, startPayload));

    // Wait for ACK
    await this.waitForAck();

    // Start streaming tiles
    this.tileTimer = setInterval(() => {
      if (this.currentTile >= this.config.totalTiles) {
        this.endJob();
        return;
      }
      this.sendTile(this.currentTile);
      this.currentTile++;
    }, this.config.tileIntervalMs);
  }

  async endJob(): Promise<void> {
    this.stopTimer();
    if (!this.socket) return;

    const endPayload = Buffer.from(JSON.stringify({ jobId: this.config.jobId }));
    this.socket.write(buildPacket(PacketType.JOB_END, endPayload));
    this.emit('job:complete', { jobId: this.config.jobId, tiles: this.currentTile });
  }

  disconnect(): void {
    this.stopTimer();
    if (this.socket) {
      this.socket.destroy();
      this.socket = null;
    }
  }

  private sendTile(index: number): void {
    if (!this.socket) return;

    const { tileWidthPx, tileHeightPx, channels, bitsPerSample, dpi, jobId } = this.config;
    const bytesPerSample = bitsPerSample <= 8 ? 1 : 2;
    const dataSize = tileWidthPx * tileHeightPx * channels * bytesPerSample;

    // Generate synthetic raster data (diagonal gradient pattern)
    const rasterData = Buffer.alloc(dataSize);
    for (let i = 0; i < dataSize; i++) {
      rasterData[i] = ((i + index * 256) & 0xFF);
    }

    const metadata: TileMetadata = {
      tileId: `${jobId}-t${index}`,
      jobId,
      pageIndex: 0,
      tileIndex: index,
      widthPx: tileWidthPx,
      heightPx: tileHeightPx,
      channels,
      bitsPerSample,
      dpi,
      totalTiles: this.config.totalTiles,
      dataLength: dataSize,
    };

    const metaBuffer = Buffer.from(JSON.stringify(metadata));
    const nullTerm = Buffer.alloc(1);
    const payload = Buffer.concat([metaBuffer, nullTerm, rasterData]);
    this.socket.write(buildPacket(PacketType.TILE_DATA, payload));
  }

  private waitForAck(): Promise<void> {
    return new Promise((resolve) => {
      if (!this.socket) { resolve(); return; }
      const handler = (chunk: Buffer) => {
        const parsed = parsePacketHeader(chunk);
        if (parsed && parsed.type === PacketType.ACK) {
          this.socket?.removeListener('data', handler);
          resolve();
        }
      };
      this.socket.on('data', handler);
    });
  }

  private stopTimer(): void {
    if (this.tileTimer) {
      clearInterval(this.tileTimer);
      this.tileTimer = null;
    }
  }
}

// ── Convenience factory ────────────────────────────────────────────────────

export function createVirtualPrinter(port = 19100): VirtualPrinterLoop {
  return new VirtualPrinterLoop({
    host: '127.0.0.1',
    port,
    jobId: `vprint-${generateId()}`,
    totalTiles: 40,
    tileWidthPx: 2560,
    tileHeightPx: 256,
    channels: 4,
    bitsPerSample: 8,
    dpi: 720,
    tileIntervalMs: 30,
  });
}
