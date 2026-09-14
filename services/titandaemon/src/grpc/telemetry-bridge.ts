// ─────────────────────────────────────────────────────────────────────────────
// TitanDaemon — gRPC Telemetry Bridge
// Streams execution updates, pipeline status, and health metrics to dashboard
// apps and feeds telemetry state directly to the database. Bidirectional
// streaming allows dashboards to subscribe to specific event channels.
// ─────────────────────────────────────────────────────────────────────────────
import * as grpc from '@grpc/grpc-js';
import { EventEmitter } from 'events';
import { createLogger, now } from '@titan/common';
import type { PipelineJob, PipelineStage } from '../core/daemon-core.js';
import type { DeviceHealthPipeline } from '../health/device-health-pipeline.js';
import type { ConsumableStore } from '../health/consumable-store.js';
import type { MaintenanceScheduler } from '../health/maintenance-scheduler.js';

const log = createLogger('titandaemon:telemetry');

// ── Telemetry Event Types ────────────────────────────────────────────────────

export type TelemetryEventType =
  | 'job:submitted'
  | 'job:started'
  | 'job:stage'
  | 'job:completed'
  | 'job:failed'
  | 'job:quarantined'
  | 'health:report'
  | 'system:heartbeat'
  | 'authority:result'
  | 'engine:dispatch'
  | 'device:health-event'
  | 'device:rul-forecast'
  | 'device:nozzle-health'
  | 'device:alert'
  | 'device:consumable-state'
  | 'device:maintenance-recommendation';

export interface TelemetryEvent {
  eventType: TelemetryEventType;
  timestamp: string;
  jobId?: string;
  stage?: PipelineStage;
  payload: Record<string, unknown>;
}

export interface TelemetrySubscription {
  channels: TelemetryEventType[];
  clientIp: string;
  connectedAt: string;
}

// ── Telemetry Buffer (ring buffer for recent events) ─────────────────────────

class TelemetryBuffer {
  private readonly events: TelemetryEvent[] = [];
  private readonly maxSize: number;

  constructor(maxSize = 5000) {
    this.maxSize = maxSize;
  }

  push(event: TelemetryEvent): void {
    this.events.push(event);
    if (this.events.length > this.maxSize) {
      this.events.shift();
    }
  }

  getRecent(count: number): TelemetryEvent[] {
    return this.events.slice(-count);
  }

  getByType(eventType: TelemetryEventType, count = 100): TelemetryEvent[] {
    return this.events.filter(e => e.eventType === eventType).slice(-count);
  }

  getByJobId(jobId: string): TelemetryEvent[] {
    return this.events.filter(e => e.jobId === jobId);
  }

  clear(): void {
    this.events.length = 0;
  }

  size(): number {
    return this.events.length;
  }
}

// ── Telemetry Store (simulated database sink) ────────────────────────────────

interface TelemetryRecord {
  id: string;
  eventType: TelemetryEventType;
  timestamp: string;
  jobId?: string;
  stage?: PipelineStage;
  payload: string;
  storedAt: string;
}

class TelemetryStore {
  private readonly records: TelemetryRecord[] = [];
  private readonly maxSize: number;

  constructor(maxSize = 100_000) {
    this.maxSize = maxSize;
  }

  store(event: TelemetryEvent): void {
    this.records.push({
      id: `tmeta-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      eventType: event.eventType,
      timestamp: event.timestamp,
      jobId: event.jobId,
      stage: event.stage,
      payload: JSON.stringify(event.payload),
      storedAt: now(),
    });
    if (this.records.length > this.maxSize) {
      this.records.splice(0, this.records.length - this.maxSize);
    }
  }

  query(options: {
    jobId?: string;
    eventType?: TelemetryEventType;
    since?: string;
    limit?: number;
  }): TelemetryRecord[] {
    let results = this.records;
    if (options.jobId) results = results.filter(r => r.jobId === options.jobId);
    if (options.eventType) results = results.filter(r => r.eventType === options.eventType);
    if (options.since) {
      const sinceMs = new Date(options.since).getTime();
      results = results.filter(r => new Date(r.timestamp).getTime() >= sinceMs);
    }
    return results.slice(-(options.limit ?? 100));
  }

  count(): number {
    return this.records.length;
  }
}

// ── gRPC Telemetry Bridge ────────────────────────────────────────────────────

export class TelemetryBridge extends EventEmitter {
  private server: grpc.Server | null = null;
  private readonly buffer: TelemetryBuffer;
  private readonly store: TelemetryStore;
  private readonly connectedClients: Set<grpc.ServerDuplexStream<unknown, unknown>> = new Set();
  private port: number;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private health?: DeviceHealthPipeline;
  private consumables?: ConsumableStore;
  private maintenance?: MaintenanceScheduler;

  constructor(port = 50071) {
    super();
    this.port = port;
    this.buffer = new TelemetryBuffer(5000);
    this.store = new TelemetryStore(100_000);
  }

  /**
   * Attach live data sources so the unary RPCs can answer queries against the
   * persisted device-health, consumable, and maintenance stores.
   */
  attachSources(sources: {
    health?: DeviceHealthPipeline;
    consumables?: ConsumableStore;
    maintenance?: MaintenanceScheduler;
  }): void {
    this.health = sources.health;
    this.consumables = sources.consumables;
    this.maintenance = sources.maintenance;
  }

  // ── Server Lifecycle ─────────────────────────────────────────────────────

  async start(): Promise<void> {
    this.server = new grpc.Server();

    const serviceDef = this.buildServiceDefinition();
    const handlers = this.buildHandlers();
    this.server.addService(serviceDef, handlers);

    await new Promise<void>((resolve, reject) => {
      this.server!.bindAsync(
        `0.0.0.0:${this.port}`,
        grpc.ServerCredentials.createInsecure(),
        (err) => {
          if (err) reject(err);
          else resolve();
        },
      );
    });

    // Start heartbeat emitter
    this.heartbeatTimer = setInterval(() => {
      this.pushEvent({
        eventType: 'system:heartbeat',
        timestamp: now(),
        payload: {
          uptimeMs: Math.round(process.uptime() * 1000),
          memoryMB: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
          connectedClients: this.connectedClients.size,
          bufferedEvents: this.buffer.size(),
          storedRecords: this.store.count(),
        },
      });
    }, 10_000);

    log.info('TelemetryBridge listening', { port: this.port });
  }

  stop(): void {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    for (const client of this.connectedClients) {
      try { client.end(); } catch { /* ignore */ }
    }
    this.connectedClients.clear();
    this.server?.tryShutdown(() => { /* shutdown complete */ });
    log.info('TelemetryBridge stopped');
  }

  isRunning(): boolean {
    return this.server !== null;
  }

  // ── Event Ingestion ──────────────────────────────────────────────────────

  pushEvent(event: TelemetryEvent): void {
    this.buffer.push(event);
    this.store.store(event);

    // Fan out to connected streaming clients
    for (const client of this.connectedClients) {
      try {
        client.write(event);
      } catch {
        this.connectedClients.delete(client);
      }
    }

    this.emit('telemetry', event);
  }

  pushJobEvent(job: PipelineJob, eventType: TelemetryEventType, extra: Record<string, unknown> = {}): void {
    this.pushEvent({
      eventType,
      timestamp: now(),
      jobId: job.id,
      stage: job.stage,
      payload: {
        file: job.fileName,
        format: job.format,
        stage: job.stage,
        vectorsCount: job.vectorsCount,
        memoryBytes: job.allocatedMemoryBytes,
        ...extra,
      },
    });
  }

  // ── gRPC Service Definition ──────────────────────────────────────────────

  private buildServiceDefinition(): grpc.ServiceDefinition {
    const mkMethod = (
      path: string,
      clientStreaming: boolean,
      serverStreaming: boolean,
    ): grpc.MethodDefinition<unknown, unknown> => ({
      path,
      requestStream: clientStreaming,
      responseStream: serverStreaming,
      requestSerialize: (r: unknown) => Buffer.from(JSON.stringify(r)),
      requestDeserialize: (b: Buffer) => JSON.parse(b.toString()) as unknown,
      responseSerialize: (r: unknown) => Buffer.from(JSON.stringify(r)),
      responseDeserialize: (b: Buffer) => JSON.parse(b.toString()) as unknown,
    });

    return {
      StreamEvents: mkMethod('/titan.telemetry.v1.Telemetry/StreamEvents', true, true),
      GetRecentEvents: mkMethod('/titan.telemetry.v1.Telemetry/GetRecentEvents', false, false),
      GetJobTimeline: mkMethod('/titan.telemetry.v1.Telemetry/GetJobTimeline', false, false),
      GetSystemStats: mkMethod('/titan.telemetry.v1.Telemetry/GetSystemStats', false, false),
      GetDeviceHealthHistory: mkMethod('/titan.telemetry.v1.Telemetry/GetDeviceHealthHistory', false, false),
      GetDeviceAlerts: mkMethod('/titan.telemetry.v1.Telemetry/GetDeviceAlerts', false, false),
      GetConsumableState: mkMethod('/titan.telemetry.v1.Telemetry/GetConsumableState', false, false),
      GetMaintenanceSchedule: mkMethod('/titan.telemetry.v1.Telemetry/GetMaintenanceSchedule', false, false),
      RecordMaintenanceCompletion: mkMethod('/titan.telemetry.v1.Telemetry/RecordMaintenanceCompletion', false, false),
    } as unknown as grpc.ServiceDefinition;
  }

  private buildHandlers(): Record<string, grpc.UntypedHandleCall> {
    return {
      StreamEvents: (stream: grpc.ServerDuplexStream<unknown, unknown>) => {
        const clientAddr = stream.getPeer() ?? 'unknown';
        log.info('Dashboard client connected', { addr: clientAddr });
        this.connectedClients.add(stream);

        stream.on('data', (data: unknown) => {
          // Client can send subscription preferences
          const sub = data as { channels?: TelemetryEventType[] };
          log.debug('Client subscription update', { channels: sub.channels?.length ?? 'all' });
        });

        stream.on('end', () => {
          this.connectedClients.delete(stream);
          log.info('Dashboard client disconnected', { addr: clientAddr });
        });

        stream.on('error', () => {
          this.connectedClients.delete(stream);
        });

        // Send recent buffer to new client
        const recent = this.buffer.getRecent(50);
        for (const event of recent) {
          try { stream.write(event); } catch { break; }
        }
      },

      GetRecentEvents: (
        call: grpc.ServerUnaryCall<unknown, unknown>,
        cb: grpc.sendUnaryData<unknown>,
      ) => {
        const req = call.request as { count?: number; eventType?: TelemetryEventType };
        const events = req.eventType
          ? this.buffer.getByType(req.eventType, req.count ?? 100)
          : this.buffer.getRecent(req.count ?? 100);
        cb(null, { events });
      },

      GetJobTimeline: (
        call: grpc.ServerUnaryCall<unknown, unknown>,
        cb: grpc.sendUnaryData<unknown>,
      ) => {
        const req = call.request as { jobId: string };
        const events = this.buffer.getByJobId(req.jobId);
        cb(null, { jobId: req.jobId, events });
      },

      GetSystemStats: (
        _: unknown,
        cb: grpc.sendUnaryData<unknown>,
      ) => {
        cb(null, {
          uptimeMs: Math.round(process.uptime() * 1000),
          memoryMB: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
          connectedClients: this.connectedClients.size,
          bufferedEvents: this.buffer.size(),
          storedRecords: this.store.count(),
          timestamp: now(),
        });
      },

      GetDeviceHealthHistory: (
        call: grpc.ServerUnaryCall<unknown, unknown>,
        cb: grpc.sendUnaryData<unknown>,
      ) => {
        const req = call.request as { deviceId?: string; sinceMs?: number; limit?: number };
        const sinceMs = req.sinceMs ?? Date.now() - 30 * 86400000;
        if (!this.health) {
          cb(null, { deviceId: req.deviceId ?? '', observations: [], rulForecasts: [], nozzleHistory: [] });
          return;
        }
        const deviceId = req.deviceId ?? Array.from(this.health.getLatest().keys())[0] ?? '';
        cb(null, {
          deviceId,
          sinceMs,
          observations: this.health.getHistorySince(deviceId, sinceMs, req.limit ?? 5000),
          rulForecasts: this.health.getForecastSince(deviceId, 'Print Head', sinceMs, req.limit ?? 5000),
          nozzleHistory: this.health.getNozzleHistory(deviceId, req.limit ?? 500),
        });
      },

      GetDeviceAlerts: (
        call: grpc.ServerUnaryCall<unknown, unknown>,
        cb: grpc.sendUnaryData<unknown>,
      ) => {
        const req = call.request as { deviceId?: string; sinceMs?: number; limit?: number };
        if (!this.health) {
          cb(null, { alerts: [] });
          return;
        }
        cb(null, { alerts: this.health.getAlerts(req) });
      },

      GetConsumableState: (
        call: grpc.ServerUnaryCall<unknown, unknown>,
        cb: grpc.sendUnaryData<unknown>,
      ) => {
        const req = call.request as { deviceId?: string };
        if (!this.consumables || !this.health) {
          cb(null, { deviceId: req.deviceId ?? '', consumables: [], forecasts: [] });
          return;
        }
        const deviceId = req.deviceId ?? Array.from(this.health.getLatest().keys())[0] ?? '';
        cb(null, {
          deviceId,
          ...this.health.getConsumableSummary(deviceId),
        });
      },

      GetMaintenanceSchedule: (
        call: grpc.ServerUnaryCall<unknown, unknown>,
        cb: grpc.sendUnaryData<unknown>,
      ) => {
        const req = call.request as { deviceId?: string; historyLimit?: number };
        if (!this.maintenance || !this.health) {
          cb(null, { deviceId: req.deviceId ?? '', tasks: [], history: [] });
          return;
        }
        const deviceId = req.deviceId ?? Array.from(this.health.getLatest().keys())[0] ?? '';
        cb(null, {
          deviceId,
          tasks: this.maintenance.getTasks(deviceId),
          history: this.maintenance.getHistory(deviceId, req.historyLimit ?? 50),
        });
      },

      RecordMaintenanceCompletion: (
        call: grpc.ServerUnaryCall<unknown, unknown>,
        cb: grpc.sendUnaryData<unknown>,
      ) => {
        if (!this.maintenance) {
          cb(null, { success: false, error: 'Maintenance scheduler not attached' });
          return;
        }
        const req = call.request as {
          deviceId: string;
          component?: string;
          taskType: string;
          title: string;
          intervalHours?: number;
          note?: string;
        };
        if (!req.deviceId || !req.taskType) {
          cb(null, { success: false, error: 'deviceId and taskType are required' });
          return;
        }
        try {
          const result = this.maintenance.recordCompleted(
            {
              deviceId: req.deviceId,
              component: req.component ?? 'Print Head',
              taskType: req.taskType,
              title: req.title,
              intervalHours: req.intervalHours ?? 2000,
            },
            req.note ?? '',
          );
          cb(null, { success: true, ...result });
        } catch (err) {
          cb(null, { success: false, error: err instanceof Error ? err.message : String(err) });
        }
      },
    };
  }

  // ── Public API ────────────────────────────────────────────────────────────

  getBuffer(): TelemetryBuffer {
    return this.buffer;
  }

  getStore(): TelemetryStore {
    return this.store;
  }

  getConnectedClientCount(): number {
    return this.connectedClients.size;
  }
}

export { TelemetryBuffer, TelemetryStore };
