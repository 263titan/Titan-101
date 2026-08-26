// ── Hardware Driver Module ─────────────────────────────────────────────────────
// Handles connectivity to physical vinyl plotters, CNC cutters, and RIP spoolers
// Supports USB/Serial COM ports and Ethernet raw socket endpoints (Port 9100/LPR)
// ─────────────────────────────────────────────────────────────────────────────

import { SerialPort } from 'serialport';
import { createConnection, Socket } from 'net';
import { EventEmitter } from 'events';
import { promises as fsp } from 'fs';
import * as path from 'path';

export interface HardwareConfig {
  type: 'serial' | 'network' | 'usb-print';
  port?: string; // COM port for serial · USB printer-port name for usb-print (e.g. "USB002")
  baudRate?: number; // For serial connections
  host?: string; // IP address for network
  portNumber?: number; // Port number for network (default 9100)
  timeout?: number; // Connection timeout in ms
}

export interface SpoolerJob {
  id: string;
  data: string | Buffer;
  format: 'hpgl2' | 'gcode' | 'gpgl' | 'raster';
  priority: number;
  retries: number;
  timestamp: number;
}

export interface HardwareStatus {
  connected: boolean;
  type: string;
  address: string;
  lastActivity: number;
  bytesSent: number;
  bytesReceived: number;
  errors: number;
}

export class HardwareDriver extends EventEmitter {
  private serialPort: SerialPort | null = null;
  private networkSocket: Socket | null = null;
  private config: HardwareConfig | null = null;
  private status: HardwareStatus;
  private jobQueue: SpoolerJob[] = [];
  private currentJob: SpoolerJob | null = null;
  private isProcessing: boolean = false;

  constructor() {
    super();
    this.status = {
      connected: false,
      type: 'none',
      address: 'none',
      lastActivity: 0,
      bytesSent: 0,
      bytesReceived: 0,
      errors: 0,
    };
  }

  // ── Connection Management ────────────────────────────────────────────────

  async connect(config: HardwareConfig): Promise<{ success: boolean; error?: string }> {
    try {
      this.config = config;
      
      if (config.type === 'serial') {
        return await this.connectSerial(config);
      } else if (config.type === 'network') {
        return await this.connectNetwork(config);
      } else if (config.type === 'usb-print') {
        return this.connectUsbPrint(config);
      } else {
        return { success: false, error: 'Invalid hardware type' };
      }
    } catch (error) {
      console.error('Hardware connection failed:', error);
      return { success: false, error: (error as Error).message };
    }
  }

  private async connectSerial(config: HardwareConfig): Promise<{ success: boolean; error?: string }> {
    try {
      if (!config.port) {
        return { success: false, error: 'Serial port not specified' };
      }

      this.serialPort = new SerialPort({
        path: config.port,
        baudRate: config.baudRate || 9600,
        dataBits: 8,
        stopBits: 1,
        parity: 'none',
        autoOpen: false, // Don't auto-open, we'll handle it manually
      });

      // Set up event listeners before opening
      this.serialPort.on('data', (data) => {
        this.status.bytesReceived += data.length;
        this.status.lastActivity = Date.now();
        this.emit('data', data);
      });

      this.serialPort.on('error', (error) => {
        this.status.errors++;
        this.emit('error', error);
      });

      this.serialPort.on('close', () => {
        this.status.connected = false;
        this.emit('disconnected');
      });

      return new Promise((resolve, reject) => {
        this.serialPort!.open((error) => {
          if (error) {
            reject(error);
          } else {
            this.status.connected = true;
            this.status.type = 'serial';
            this.status.address = config.port!;
            this.status.lastActivity = Date.now();
            this.emit('connected', this.status);
            resolve({ success: true });
          }
        });
      });
    } catch (error) {
      return { success: false, error: (error as Error).message };
    }
  }

  /**
   * USB-print transport (Winspool RAW bypass): cutters bound to the Windows
   * usbprint class (AM.CO.ZA V-Smart "TENETH Princess", XILI/Vinyl4 V4 boards)
   * expose a virtual printer port (USB001, USB002, …) instead of a COM port.
   * Raw bytes written to \\.\USB00x reach the controller unmodified — no CDC
   * serial driver required. Each write is an atomic open→write→close job.
   */
  private connectUsbPrint(config: HardwareConfig): { success: boolean; error?: string } {
    if (!config.port || !/^USB\d{3}$/i.test(config.port)) {
      return { success: false, error: 'USB printer port not specified (expected e.g. "USB002")' };
    }
    this.config = config;
    this.status = {
      connected: true,
      type: 'usb-print',
      address: `\\\\.\\${config.port.toUpperCase()}`,
      lastActivity: Date.now(),
      bytesSent: 0,
      bytesReceived: 0,
      errors: 0,
    };
    this.emit('connected', this.status);
    return { success: true };
  }

  /** Write raw bytes to the bound USB printer-port device. */
  private async usbPrintWrite(buffer: Buffer): Promise<void> {
    const devicePath = path.join('\\\\.\\', (this.config?.port ?? '').toUpperCase());
    const handle = await fsp.open(devicePath, 'w');
    try {
      await handle.write(buffer);
    } finally {
      await handle.close();
    }
  }

  private async connectNetwork(config: HardwareConfig): Promise<{ success: boolean; error?: string }> {
    return new Promise((resolve) => {
      if (!config.host) {
        resolve({ success: false, error: 'Network host not specified' });
        return;
      }

      const port = config.portNumber || 9100;
      const timeout = config.timeout || 5000;

      this.networkSocket = createConnection(port, config.host, () => {
        this.status.connected = true;
        this.status.type = 'network';
        this.status.address = `${config.host}:${port}`;
        this.status.lastActivity = Date.now();
        this.emit('connected', this.status);
        resolve({ success: true });
      });

      this.networkSocket.on('data', (data) => {
        this.status.bytesReceived += data.length;
        this.status.lastActivity = Date.now();
        this.emit('data', data);
      });

      this.networkSocket.on('error', (error) => {
        this.status.errors++;
        this.emit('error', error);
        resolve({ success: false, error: error.message });
      });

      this.networkSocket.on('close', () => {
        this.status.connected = false;
        this.emit('disconnected');
      });

      this.networkSocket.on('timeout', () => {
        this.networkSocket?.destroy();
        resolve({ success: false, error: 'Connection timeout' });
      });

      this.networkSocket.setTimeout(timeout);
    });
  }

  disconnect(): void {
    if (this.serialPort) {
      // Remove all event listeners to prevent memory leaks
      this.serialPort.removeAllListeners();
      this.serialPort.close();
      this.serialPort = null;
    }
    if (this.networkSocket) {
      this.networkSocket.removeAllListeners();
      this.networkSocket.destroy();
      this.networkSocket = null;
    }
    this.status.connected = false;
    this.status.type = 'none';
    this.status.address = 'none';
  }

  // ── Status & Monitoring ───────────────────────────────────────────────────

  getStatus(): HardwareStatus {
    return { ...this.status };
  }

  async listSerialPorts(): Promise<{ success: boolean; ports?: Array<{ path: string; manufacturer?: string; serialNumber?: string }>; error?: string }> {
    try {
      const ports = await SerialPort.list();
      return { success: true, ports };
    } catch (error) {
      return { success: false, error: (error as Error).message };
    }
  }

  // ── Job Spooling ─────────────────────────────────────────────────────────

  queueJob(job: SpoolerJob): void {
    this.jobQueue.push(job);
    this.jobQueue.sort((a, b) => b.priority - a.priority); // Higher priority first
    this.processQueue();
  }

  private async processQueue(): Promise<void> {
    if (this.isProcessing || this.jobQueue.length === 0 || !this.status.connected) {
      return;
    }

    this.isProcessing = true;
    this.currentJob = this.jobQueue.shift()!;

    try {
      await this.sendJob(this.currentJob);
      this.emit('jobCompleted', this.currentJob);
    } catch (error) {
      console.error('Job failed:', error);
      this.status.errors++;
      this.emit('jobFailed', { job: this.currentJob, error: (error as Error).message });
      
      // Retry logic
      if (this.currentJob.retries > 0) {
        this.currentJob.retries--;
        this.jobQueue.unshift(this.currentJob);
      }
    } finally {
      this.currentJob = null;
      this.isProcessing = false;
      this.processQueue();
    }
  }

  private async sendJob(job: SpoolerJob): Promise<void> {
    const data = typeof job.data === 'string' ? Buffer.from(job.data) : job.data;
    
    if (this.config?.type === 'serial' && this.serialPort) {
      return new Promise((resolve, reject) => {
        this.serialPort!.write(data, (error) => {
          if (error) {
            reject(error);
          } else {
            this.status.bytesSent += data.length;
            this.status.lastActivity = Date.now();
            resolve();
          }
        });
      });
    } else if (this.config?.type === 'network' && this.networkSocket) {
      return new Promise((resolve, reject) => {
        this.networkSocket!.write(data, (error) => {
          if (error) {
            reject(error);
          } else {
            this.status.bytesSent += data.length;
            this.status.lastActivity = Date.now();
            resolve();
          }
        });
      });
    } else {
      throw new Error('No active connection');
    }
  }

  cancelJob(jobId: string): boolean {
    if (this.currentJob?.id === jobId) {
      this.currentJob = null;
      this.isProcessing = false;
      return true;
    }
    
    const index = this.jobQueue.findIndex(job => job.id === jobId);
    if (index !== -1) {
      this.jobQueue.splice(index, 1);
      return true;
    }
    
    return false;
  }

  getQueueStatus(): { queueLength: number; currentJob: SpoolerJob | null } {
    return {
      queueLength: this.jobQueue.length,
      currentJob: this.currentJob,
    };
  }

  // ── Direct Data Transfer ───────────────────────────────────────────────────

  async sendData(data: string | Buffer): Promise<{ success: boolean; bytesSent?: number; error?: string }> {
    if (!this.status.connected) {
      return { success: false, error: 'Not connected to hardware' };
    }

    try {
      const buffer = typeof data === 'string' ? Buffer.from(data) : data;

      // usb-print bypasses the job queue: each chunk is a raw spooler write.
      if (this.config?.type === 'usb-print') {
        await this.usbPrintWrite(buffer);
        this.status.bytesSent += buffer.length;
        this.status.lastActivity = Date.now();
        return { success: true, bytesSent: buffer.length };
      }

      await this.sendJob({
        id: `direct-${Date.now()}`,
        data: buffer,
        format: 'hpgl2', // Default format
        priority: 10,
        retries: 0,
        timestamp: Date.now(),
      });
      
      return { success: true, bytesSent: buffer.length };
    } catch (error) {
      return { success: false, error: (error as Error).message };
    }
  }

  // ── Hardware-Specific Commands ─────────────────────────────────────────────

  async sendHpgl2(hpgl: string): Promise<{ success: boolean; error?: string }> {
    // Validate before sending
    if (!hpgl.includes('IN;') || !hpgl.includes('PG;')) {
      return { success: false, error: 'Invalid HP-GL/2 format - missing IN; or PG;' };
    }
    
    return this.sendData(hpgl);
  }

  async sendGcode(gcode: string): Promise<{ success: boolean; error?: string }> {
    // Basic validation
    if (!gcode.includes('G') && !gcode.includes('M')) {
      return { success: false, error: 'Invalid G-Code format' };
    }
    
    return this.sendData(gcode);
  }

  async sendGpgl(gpgl: string): Promise<{ success: boolean; error?: string }> {
    // Basic validation
    if (!gpgl.includes('G') && !gpgl.includes('M')) {
      return { success: false, error: 'Invalid GPGL format' };
    }
    
    return this.sendData(gpgl);
  }
}

// ── Global Hardware Driver Instance ─────────────────────────────────────────
let globalHardwareDriver: HardwareDriver | null = null;

export function getHardwareDriver(): HardwareDriver {
  if (!globalHardwareDriver) {
    globalHardwareDriver = new HardwareDriver();
  }
  return globalHardwareDriver;
}

export function resetHardwareDriver(): void {
  if (globalHardwareDriver) {
    globalHardwareDriver.disconnect();
    globalHardwareDriver = null;
  }
}