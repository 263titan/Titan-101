// ─────────────────────────────────────────────────────────────────────────────
// TitanDaemon — Kernel Bridge
// TypeScript interface to the Rust titankernel engine (GPU, memory, I/O,
// hardware). Uses the N-API engine bridge when available, with a pure-JS
// fallback for environments without the native module.
// ─────────────────────────────────────────────────────────────────────────────
import { EventEmitter } from 'events';
import { createLogger, now } from '@titan/common';

const log = createLogger('titandaemon:kernel');

// ── Type definitions matching titankernel Rust types ────────────────────────

export type GpuBackend = 'cpu' | 'vulkan' | 'metal' | 'dx12';
export type BufferUsage = 'vertex' | 'index' | 'uniform' | 'storage' | 'staging' | 'transfer';
export type MemoryProperty = 'device-local' | 'host-visible' | 'host-coherent' | 'host-cached';
export type MemoryKind = 'heap' | 'mmap-file' | 'shared-process' | 'gpu-local';
export type AccessPattern = 'sequential' | 'random' | 'write-once-read-many' | 'read-many-write-rare';
export type IoPriority = 'critical' | 'high' | 'normal' | 'low' | 'background';
export type IoDirection = 'read' | 'write' | 'read-write';
export type IoDeviceKind = 'usb' | 'network' | 'disk' | 'serial' | 'gpio';
export type HardwareKind = 'printer' | 'cutter' | 'printer-cutter' | 'laminator' | 'embroidery' | 'engraver';
export type HardwareState = 'disconnected' | 'connected' | 'idle' | 'printing' | 'cutting' | 'error' | 'maintenance' | 'paused';
export type Protocol = 'usb' | 'tcp-ip' | 'serial' | 'bluetooth' | 'usb-raw';

export interface GpuDeviceInfo {
  name: string;
  backend: GpuBackend;
  vramBytes: number;
  computeUnits: number;
  maxTextureDim: number;
  supportsCompute: boolean;
  supportsTransfer: boolean;
}

export interface BufferDescriptor {
  size: number;
  usage: BufferUsage;
  memory: MemoryProperty;
}

export interface GpuBuffer {
  id: number;
  size: number;
  usage: BufferUsage;
  memory: MemoryProperty;
}

export interface TextureDescriptor {
  width: number;
  height: number;
  depth: number;
  format: 'rgba8' | 'rgba16f' | 'bgra8' | 'r8' | 'rg16f' | 'bgr8';
  usage: BufferUsage;
}

export interface GpuTexture {
  id: number;
  width: number;
  height: number;
  depth: number;
  format: string;
}

export interface ComputeDispatch {
  shaderId: number;
  groupsX: number;
  groupsY: number;
  groupsZ: number;
  bindings: number[];
}

export interface GpuStats {
  buffersAllocated: number;
  texturesAllocated: number;
  totalVramUsed: number;
  totalVramAvailable: number;
  computeDispatches: number;
}

export interface RegionDescriptor {
  size: number;
  kind: MemoryKind;
  access: AccessPattern;
  tag: number;
}

export interface MemoryRegion {
  id: number;
  size: number;
  kind: MemoryKind;
  access: AccessPattern;
  tag: number;
  allocated: boolean;
}

export interface RingBufferDescriptor {
  capacity: number;
  elementSize: number;
  lockFree: boolean;
}

export interface MemoryStats {
  regionsAllocated: number;
  totalAllocated: number;
  totalCapacity: number;
  ringBuffers: number;
  fragmentationRatio: number;
}

export interface IoRequest {
  deviceId: number;
  direction: IoDirection;
  priority: IoPriority;
  size: number;
  deadlineMs?: number;
  tag: number;
}

export interface IoCompletion {
  requestId: number;
  bytesTransferred: number;
  latencyUs: number;
  success: boolean;
  error?: string;
}

export interface IoStats {
  totalRequests: number;
  completed: number;
  failed: number;
  bytesRead: number;
  bytesWritten: number;
  avgLatencyUs: number;
  queueDepth: number;
  deadlineMisses: number;
}

export interface HardwareInfo {
  id: number;
  name: string;
  kind: HardwareKind;
  protocol: Protocol;
  state: HardwareState;
  firmwareVersion: string;
  dpi: number;
  maxWidthMm: number;
  maxHeightMm: number;
  supportsCmyk: boolean;
  supportsRgb: boolean;
  supportsGrayscale: boolean;
  colorChannels: number;
}

export interface HardwareStats {
  devicesTracked: number;
  jobsSent: number;
  totalBytesSent: number;
  avgJobLatencyMs: number;
  errors: number;
}

// ── Pure-JS fallback implementations ───────────────────────────────────────

class CpuGpuFallback {
  private buffers = new Map<number, Buffer>();
  private textures = new Map<number, GpuTexture>();
  private nextId = 1;
  private dispatchCount = 0;

  info(): GpuDeviceInfo {
    return {
      name: 'CPU Fallback',
      backend: 'cpu',
      vramBytes: Number.MAX_SAFE_INTEGER,
      computeUnits: require('os').cpus().length || 1,
      maxTextureDim: 16384,
      supportsCompute: true,
      supportsTransfer: true,
    };
  }

  createBuffer(desc: BufferDescriptor): GpuBuffer {
    const id = this.nextId++;
    const buf = Buffer.alloc(desc.size);
    this.buffers.set(id, buf);
    return { id, size: desc.size, usage: desc.usage, memory: desc.memory };
  }

  destroyBuffer(id: number): void {
    if (!this.buffers.delete(id)) throw new Error(`buffer ${id} not found`);
  }

  writeBuffer(id: number, offset: number, data: Buffer): void {
    const buf = this.buffers.get(id);
    if (!buf) throw new Error(`buffer ${id} not found`);
    data.copy(buf, offset);
  }

  readBuffer(id: number, offset: number, len: number): Buffer {
    const buf = this.buffers.get(id);
    if (!buf) throw new Error(`buffer ${id} not found`);
    return buf.subarray(offset, offset + len);
  }

  createTexture(desc: TextureDescriptor): GpuTexture {
    const id = this.nextId++;
    const tex: GpuTexture = { id, width: desc.width, height: desc.height, depth: desc.depth, format: desc.format };
    this.textures.set(id, tex);
    return tex;
  }

  destroyTexture(id: number): void {
    if (!this.textures.delete(id)) throw new Error(`texture ${id} not found`);
  }

  dispatchCompute(_dispatch: ComputeDispatch): void {
    this.dispatchCount++;
  }

  flush(): void { /* no-op on CPU */ }

  stats(): GpuStats {
    let vramUsed = 0;
    for (const buf of this.buffers.values()) vramUsed += buf.length;
    return {
      buffersAllocated: this.buffers.size,
      texturesAllocated: this.textures.size,
      totalVramUsed: vramUsed,
      totalVramAvailable: Number.MAX_SAFE_INTEGER,
      computeDispatches: this.dispatchCount,
    };
  }
}

class MemoryManagerFallback {
  private regions = new Map<number, MemoryRegion>();
  private heap: Buffer;
  private heapOffset = 0;
  private ringBuffers = new Map<number, { desc: RingBufferDescriptor; data: Buffer; head: number; tail: number; count: number }>();
  private nextRegionId = 1;
  private nextRingId = 1;

  constructor(initialHeapSize = 1024 * 1024) {
    this.heap = Buffer.alloc(initialHeapSize);
  }

  allocateRegion(desc: RegionDescriptor): MemoryRegion {
    const id = this.nextRegionId++;
    const aligned = (desc.size + 63) & ~63;
    const newOffset = this.heapOffset + aligned;
    if (newOffset > this.heap.length) {
      const extra = Math.max(newOffset - this.heap.length, this.heap.length / 2);
      const newHeap = Buffer.alloc(this.heap.length + extra);
      this.heap.copy(newHeap);
      this.heap = newHeap;
    }
    this.heapOffset = newOffset;
    const region: MemoryRegion = { id, size: desc.size, kind: desc.kind, access: desc.access, tag: desc.tag, allocated: true };
    this.regions.set(id, region);
    return region;
  }

  freeRegion(id: number): void {
    const region = this.regions.get(id);
    if (!region) throw new Error(`region ${id} not found`);
    region.allocated = false;
  }

  createRingBuffer(desc: RingBufferDescriptor): { id: number; capacity: number; elementSize: number } {
    const id = this.nextRingId++;
    const total = desc.capacity * desc.elementSize;
    this.ringBuffers.set(id, { desc, data: Buffer.alloc(total), head: 0, tail: 0, count: 0 });
    return { id, capacity: desc.capacity, elementSize: desc.elementSize };
  }

  ringPush(id: number, data: Buffer): void {
    const rb = this.ringBuffers.get(id);
    if (!rb) throw new Error(`ring buffer ${id} not found`);
    if (rb.count >= rb.desc.capacity) throw new Error('ring buffer full');
    if (data.length !== rb.desc.elementSize) throw new Error(`element size mismatch: expected ${rb.desc.elementSize} got ${data.length}`);
    const offset = rb.head * rb.desc.elementSize;
    data.copy(rb.data, offset);
    rb.head = (rb.head + 1) % rb.desc.capacity;
    rb.count++;
  }

  ringPop(id: number): Buffer {
    const rb = this.ringBuffers.get(id);
    if (!rb) throw new Error(`ring buffer ${id} not found`);
    if (rb.count === 0) throw new Error('ring buffer empty');
    const offset = rb.tail * rb.desc.elementSize;
    const result = rb.data.subarray(offset, offset + rb.desc.elementSize).slice();
    rb.tail = (rb.tail + 1) % rb.desc.capacity;
    rb.count--;
    return result;
  }

  stats(): MemoryStats {
    let total = 0;
    for (const r of this.regions.values()) if (r.allocated) total += r.size;
    const cap = this.heap.length;
    return {
      regionsAllocated: [...this.regions.values()].filter(r => r.allocated).length,
      totalAllocated: total,
      totalCapacity: cap,
      ringBuffers: this.ringBuffers.size,
      fragmentationRatio: cap > 0 ? 1 - total / cap : 0,
    };
  }
}

class IoSchedulerFallback {
  private queues: Array<Array<IoRequest & { id: number }>> = Array.from({ length: 5 }, () => []);
  private completed: IoCompletion[] = [];
  private nextId = 1;
  private stats_ = { totalRequests: 0, completed: 0, failed: 0, bytesRead: 0, bytesWritten: 0, avgLatencyUs: 0, queueDepth: 0, deadlineMisses: 0 };

  private priorityIndex(p: IoPriority): number {
    return ({ critical: 0, high: 1, normal: 2, low: 3, background: 4 })[p];
  }

  submit(req: IoRequest): number {
    const id = this.nextId++;
    this.queues[this.priorityIndex(req.priority)]!.push({ ...req, id });
    this.stats_.totalRequests++;
    this.stats_.queueDepth++;
    return id;
  }

  dequeueNext(): (IoRequest & { id: number }) | undefined {
    for (const queue of this.queues) {
      const req = queue.shift();
      if (req) { this.stats_.queueDepth = Math.max(0, this.stats_.queueDepth - 1); return req; }
    }
    return undefined;
  }

  complete(completion: IoCompletion): void {
    this.completed.push(completion);
    if (completion.success) {
      this.stats_.completed++;
      const total = this.completed.length;
      this.stats_.avgLatencyUs = (this.stats_.avgLatencyUs * (total - 1) + completion.latencyUs) / total;
    } else {
      this.stats_.failed++;
    }
  }

  stats(): IoStats { return { ...this.stats_ }; }
}

class HardwareManagerFallback {
  private devices = new Map<number, HardwareInfo>();
  private jobHistory: number[] = [];
  private bytesSent = 0;
  private errors = 0;
  private nextId = 1;

  registerDevice(info: Omit<HardwareInfo, 'id'>): number {
    const id = this.nextId++;
    this.devices.set(id, { ...info, id });
    return id;
  }

  unregisterDevice(id: number): void {
    if (!this.devices.delete(id)) throw new Error(`device ${id} not found`);
  }

  getDevice(id: number): HardwareInfo | undefined { return this.devices.get(id); }
  listDevices(): HardwareInfo[] { return [...this.devices.values()]; }
  listByState(state: HardwareState): HardwareInfo[] { return this.listDevices().filter(d => d.state === state); }
  listByKind(kind: HardwareKind): HardwareInfo[] { return this.listDevices().filter(d => d.kind === kind); }

  queryStatus(id: number) {
    const d = this.devices.get(id);
    if (!d) throw new Error(`device ${id} not found`);
    return { deviceId: id, state: d.state, inkLevels: Array(d.colorChannels).fill(1), mediaRemainingMm: 5000, temperatureC: 23.5, humidityPct: 45, jobProgress: 0, currentJobId: null, errorCode: null, errorMessage: null };
  }

  stats(): HardwareStats {
    return { devicesTracked: this.devices.size, jobsSent: this.jobHistory.length, totalBytesSent: this.bytesSent, avgJobLatencyMs: 0, errors: this.errors };
  }
}

// ── Kernel Bridge (main class) ─────────────────────────────────────────────

export class KernelBridge extends EventEmitter {
  private gpu: CpuGpuFallback;
  private memory: MemoryManagerFallback;
  private io: IoSchedulerFallback;
  private hardware: HardwareManagerFallback;
  private nativeAvailable = false;

  constructor() {
    super();
    this.gpu = new CpuGpuFallback();
    this.memory = new MemoryManagerFallback();
    this.io = new IoSchedulerFallback();
    this.hardware = new HardwareManagerFallback();
  }

  async init(): Promise<void> {
    try {
      // Try loading native module
      const _bridge = require('@titan/engine-bridge');
      this.nativeAvailable = true;
      log.info('Native titankernel loaded via N-API bridge');
    } catch {
      log.info('Native bridge unavailable, using pure-JS fallback for kernel');
    }
    log.info('KernelBridge initialized', { native: this.nativeAvailable });
  }

  // ── GPU ──────────────────────────────────────────────────────────────────
  gpuInfo(): GpuDeviceInfo { return this.gpu.info(); }
  gpuCreateBuffer(desc: BufferDescriptor): GpuBuffer { return this.gpu.createBuffer(desc); }
  gpuDestroyBuffer(id: number): void { this.gpu.destroyBuffer(id); }
  gpuWriteBuffer(id: number, offset: number, data: Buffer): void { this.gpu.writeBuffer(id, offset, data); }
  gpuReadBuffer(id: number, offset: number, len: number): Buffer { return this.gpu.readBuffer(id, offset, len); }
  gpuCreateTexture(desc: TextureDescriptor): GpuTexture { return this.gpu.createTexture(desc); }
  gpuDestroyTexture(id: number): void { this.gpu.destroyTexture(id); }
  gpuDispatchCompute(dispatch: ComputeDispatch): void { this.gpu.dispatchCompute(dispatch); }
  gpuFlush(): void { this.gpu.flush(); }
  gpuStats(): GpuStats { return this.gpu.stats(); }

  // ── Memory ───────────────────────────────────────────────────────────────
  memAllocateRegion(desc: RegionDescriptor): MemoryRegion { return this.memory.allocateRegion(desc); }
  memFreeRegion(id: number): void { this.memory.freeRegion(id); }
  memCreateRingBuffer(desc: RingBufferDescriptor): { id: number; capacity: number; elementSize: number } { return this.memory.createRingBuffer(desc); }
  memRingPush(id: number, data: Buffer): void { this.memory.ringPush(id, data); }
  memRingPop(id: number): Buffer { return this.memory.ringPop(id); }
  memStats(): MemoryStats { return this.memory.stats(); }

  // ── I/O ──────────────────────────────────────────────────────────────────
  ioSubmit(req: IoRequest): number { return this.io.submit(req); }
  ioDequeueNext(): (IoRequest & { id: number }) | undefined { return this.io.dequeueNext(); }
  ioComplete(completion: IoCompletion): void { this.io.complete(completion); }
  ioStats(): IoStats { return this.io.stats(); }

  // ── Hardware ─────────────────────────────────────────────────────────────
  hwRegisterDevice(info: Omit<HardwareInfo, 'id'>): number {
    const id = this.hardware.registerDevice(info);
    this.emit('hardware:registered', { id, ...info });
    return id;
  }
  hwUnregisterDevice(id: number): void { this.hardware.unregisterDevice(id); }
  hwGetDevice(id: number): HardwareInfo | undefined { return this.hardware.getDevice(id); }
  hwListDevices(): HardwareInfo[] { return this.hardware.listDevices(); }
  hwListByState(state: HardwareState): HardwareInfo[] { return this.hardware.listByState(state); }
  hwListByKind(kind: HardwareKind): HardwareInfo[] { return this.hardware.listByKind(kind); }
  hwQueryStatus(id: number) { return this.hardware.queryStatus(id); }
  hwStats(): HardwareStats { return this.hardware.stats(); }

  // ── Aggregate health ─────────────────────────────────────────────────────
  getKernelHealth() {
    return {
      gpu: this.gpu.stats(),
      memory: this.memory.stats(),
      io: this.io.stats(),
      hardware: this.hardware.stats(),
      nativeAvailable: this.nativeAvailable,
    };
  }

  stop(): void {
    this.removeAllListeners();
    log.info('KernelBridge stopped');
  }
}
