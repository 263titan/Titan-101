import { EventEmitter } from 'events';
import * as net from 'net';

export interface HardwareBufferConfig {
  maxCapacityBytes: number;
  highWaterMarkRatio: number; // e.g. 0.90 (pause sending at 90%)
  lowWaterMarkRatio: number;  // e.g. 0.50 (resume sending at 50%)
}

export class HardwareBufferManager extends EventEmitter {
  private currentBytesInHardware = 0;
  private isPaused = false;

  constructor(private config: HardwareBufferConfig) {
    super();
  }

  public registerSentChunk(byteCount: number): void {
    this.currentBytesInHardware += byteCount;
    const threshold = this.config.maxCapacityBytes * this.config.highWaterMarkRatio;

    if (this.currentBytesInHardware >= threshold && !this.isPaused) {
      this.isPaused = true;
      this.emit('pause');
    }
  }

  public registerAckDrained(byteCount: number): void {
    this.currentBytesInHardware = Math.max(0, this.currentBytesInHardware - byteCount);
    const resumeThreshold = this.config.maxCapacityBytes * this.config.lowWaterMarkRatio;

    if (this.currentBytesInHardware <= resumeThreshold && this.isPaused) {
      this.isPaused = false;
      this.emit('drain');
    }
  }

  public canSend(): boolean {
    return !this.isPaused;
  }

  public getOccupancy(): { bytes: number; percentage: number } {
    return {
      bytes: this.currentBytesInHardware,
      percentage: (this.currentBytesInHardware / this.config.maxCapacityBytes) * 100,
    };
  }
}

export class TcpIOController extends EventEmitter {
  private socket: net.Socket | null = null;
  public bufferManager: HardwareBufferManager;

  constructor(hostCapacityBytes = 2 * 1024 * 1024) {
    super();
    this.bufferManager = new HardwareBufferManager({
      maxCapacityBytes: hostCapacityBytes,
      highWaterMarkRatio: 0.9,
      lowWaterMarkRatio: 0.5,
    });
  }

  public async connect(host: string, port: number): Promise<void> {
    return new Promise((resolve, reject) => {
      this.socket = new net.Socket();

      this.socket.connect(port, host, () => {
        this.emit('connected', { host, port });
        resolve();
      });

      this.socket.on('data', (data: Buffer) => {
        // Parse hardware ACK/XON/XOFF signals to update buffer manager
        this.handleHardwareResponse(data);
      });

      this.socket.on('error', (err) => {
        this.emit('error', err);
        reject(err);
      });

      this.socket.on('close', () => {
        this.emit('disconnected');
      });
    });
  }

  public async sendChunk(data: Buffer): Promise<boolean> {
    if (!this.socket || !this.bufferManager.canSend()) {
      return false;
    }

    return new Promise((resolve) => {
      this.socket!.write(data, () => {
        this.bufferManager.registerSentChunk(data.length);
        resolve(true);
      });
    });
  }

  private handleHardwareResponse(data: Buffer): void {
    const text = data.toString('utf8');
    
    // Check for standard hardware flow control or byte ack feedback
    if (text.includes('\x11')) { // XON
      this.bufferManager.registerAckDrained(1024);
    } else if (text.includes('\x13')) { // XOFF
      // Hardware requested pause
    }
    
    this.emit('data', data);
  }

  public disconnect(): void {
    if (this.socket) {
      this.socket.destroy();
      this.socket = null;
    }
  }
}
