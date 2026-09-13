// ─────────────────────────────────────────────────────────────────────────────
// TitanDaemon Lifecycle Client — IPC pipe + telemetry gRPC wrappers.
// Talks to services/titandaemon: NDJSON IPC for discovery/health probes and
// the JSON-codec telemetry service for system stats, events, and timelines.
// ─────────────────────────────────────────────────────────────────────────────
import * as grpc from '@grpc/grpc-js';
import net from 'net';
import os from 'os';
import path from 'path';
import { SERVICE_PORTS } from '@titan/common';
import { callRpc } from './client.js';

const SOCKET_PATH =
  process.platform === 'win32' ? '\\\\.\\pipe\\titan-daemon' : path.join(os.tmpdir(), 'titan-daemon.sock');

const SERVICE_NAME = 'titandaemon';
const TELEMETRY_SERVICE = 'titan.telemetry.v1.Telemetry';

function jsonCodec() {
  return {
    requestSerialize: (value: unknown): Buffer => Buffer.from(JSON.stringify(value)),
    requestDeserialize: (value: Buffer): unknown => JSON.parse(value.toString()) as unknown,
    responseSerialize: (value: unknown): Buffer => Buffer.from(JSON.stringify(value)),
    responseDeserialize: (value: Buffer): unknown => JSON.parse(value.toString()) as unknown,
  };
}

const TelemetryServiceDefinition = {
  StreamEvents: {
    path: `/${TELEMETRY_SERVICE}/StreamEvents`,
    requestStream: true,
    responseStream: true,
    ...jsonCodec(),
  },
  GetRecentEvents: {
    path: `/${TELEMETRY_SERVICE}/GetRecentEvents`,
    requestStream: false,
    responseStream: false,
    ...jsonCodec(),
  },
  GetJobTimeline: {
    path: `/${TELEMETRY_SERVICE}/GetJobTimeline`,
    requestStream: false,
    responseStream: false,
    ...jsonCodec(),
  },
  GetSystemStats: {
    path: `/${TELEMETRY_SERVICE}/GetSystemStats`,
    requestStream: false,
    responseStream: false,
    ...jsonCodec(),
  },
} as const;

export interface DaemonSystemStats {
  uptimeMs: number;
  memoryMB: number;
  connectedClients: number;
  bufferedEvents: number;
  storedRecords: number;
  timestamp: string;
}

export interface DaemonTelemetryEvent {
  [key: string]: unknown;
}

export interface DaemonDeviceHealthEvent {
  deviceId: string;
  component: string;
  headFamily?: string;
  healthIndex: number;
  piezoFatigue: number;
  thermalShock: number;
  driveVoltageOffset: number;
  sampledAt: number;
  [key: string]: unknown;
}

export interface DaemonRulForecastEvent {
  deviceId: string;
  component: string;
  headFamily?: string;
  rulHours: number;
  confidence: number;
  failureProbability30d: number;
  calculatedAt: number;
  [key: string]: unknown;
}

export interface DaemonEventHandlers {
  onEvent: (event: DaemonTelemetryEvent) => void;
  onError?: (error: grpc.ServiceError) => void;
  onEnd?: () => void;
}

export interface DaemonLifecycleClientOptions {
  host?: string;
  port?: number;
  defaultDeadlineMs?: number;
}

function adaptTelemetryUnary<Req, Res>(
  bound: (
    request: Req,
    metadata: grpc.Metadata,
    options: Partial<grpc.CallOptions>,
    callback: grpc.requestCallback<Res>,
  ) => grpc.ClientUnaryCall,
): (req: Req, deadline: grpc.Deadline, cb: grpc.requestCallback<Res>) => grpc.ClientUnaryCall {
  return (req, deadline, cb) => {
    const metadata = new grpc.Metadata();
    const options: Partial<grpc.CallOptions> = { deadline };
    return bound(req, metadata, options, cb);
  };
}

/** Lifecycle client for the TitanDaemon orchestrator. */
export class DaemonLifecycleClient {
  private readonly target: string;
  private readonly defaultDeadlineMs: number;
  private readonly telemetry: grpc.Client;
  private socket: net.Socket | null = null;
  private readonly pending = new Map<
    string,
    { resolve: (value: unknown) => void; reject: (reason?: unknown) => void; timeout: ReturnType<typeof setTimeout> }
  >();
  private ipcBuffer = '';

  constructor(opts: DaemonLifecycleClientOptions = {}) {
    const host = opts.host ?? '127.0.0.1';
    const port = opts.port ?? SERVICE_PORTS.TITANDAEMON;
    this.target = `${host}:${port}`;
    this.defaultDeadlineMs = opts.defaultDeadlineMs ?? 10_000;
    const TelemetryClient = grpc.makeGenericClientConstructor(
      TelemetryServiceDefinition as unknown as grpc.ServiceDefinition,
      'Telemetry',
    ) as unknown as new (address: string, credentials: grpc.ChannelCredentials) => grpc.Client;
    this.telemetry = new TelemetryClient(this.target, grpc.credentials.createInsecure());
  }

  static connect(host?: string, port?: number, opts: DaemonLifecycleClientOptions = {}): DaemonLifecycleClient {
    return new DaemonLifecycleClient({ ...opts, host, port });
  }

  dispose(): void {
    this.disconnectIpc();
    this.telemetry.close();
  }

  // ── IPC pipe (discovery / readiness probes) ──────────────────────────

  private ensureIpc(): Promise<void> {
    if (this.socket) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const socket = net.createConnection(SOCKET_PATH);
      socket.on('connect', () => {
        this.socket = socket;
        resolve();
      });
      socket.on('error', reject);
      socket.on('data', (chunk: Buffer) => this.handleIpcData(chunk));
      socket.on('close', () => {
        this.socket = null;
      });
    });
  }

  private handleIpcData(chunk: Buffer): void {
    this.ipcBuffer += chunk.toString();
    const messages = this.ipcBuffer.split('\n');
    this.ipcBuffer = messages.pop() ?? '';
    for (const raw of messages) {
      if (!raw.trim()) continue;
      try {
        const res = JSON.parse(raw) as { reqId: string; success: boolean; data?: unknown; error?: string };
        const pending = this.pending.get(res.reqId);
        if (!pending) continue;
        this.pending.delete(res.reqId);
        clearTimeout(pending.timeout);
        if (res.success) pending.resolve(res.data);
        else pending.reject(new Error(res.error ?? 'IPC error'));
      } catch {
        // Ignore malformed frames.
      }
    }
  }

  private async sendIpc<T>(type: string, payload: unknown = {}): Promise<T> {
    await this.ensureIpc();
    return new Promise((resolve, reject) => {
      const reqId = Math.random().toString(36).slice(2);
      const timeout = setTimeout(() => {
        if (this.pending.delete(reqId)) reject(new Error(`IPC timeout for '${type}'`));
      }, 5_000);
      this.pending.set(reqId, {
        resolve: (value) => resolve(value as T),
        reject,
        timeout,
      });
      this.socket?.write(`${JSON.stringify({ type, payload, reqId })}\n`);
    });
  }

  disconnectIpc(): void {
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timeout);
      pending.reject(new Error('IPC client disconnected'));
    }
    this.pending.clear();
    this.socket?.destroy();
    this.socket = null;
  }

  /** Readiness probe against a running daemon. */
  async ping(): Promise<{ pong: boolean; timestamp: string }> {
    return this.sendIpc<{ pong: boolean; timestamp: string }>('ping');
  }

  /** Discover a registered service's port via the daemon registry. */
  async getServicePort(name: string): Promise<number> {
    const svc = await this.sendIpc<{ port: number }>('get-service', { name });
    return svc.port;
  }

  // ── Telemetry gRPC (lifecycle stats, events, timelines) ─────────────

  private unary<Req, Res>(method: string, request: Req, deadlineMs?: number): Promise<Res> {
    const client = this.telemetry as unknown as Record<
      string,
      (
        req: Req,
        metadata: grpc.Metadata,
        options: Partial<grpc.CallOptions>,
        callback: grpc.requestCallback<Res>,
      ) => grpc.ClientUnaryCall
    >;
    const bound = client[method];
    if (typeof bound !== 'function') throw new Error(`Unknown telemetry method '${method}'`);
    const rpc = adaptTelemetryUnary<Req, Res>(bound.bind(this.telemetry));
    return callRpc(rpc, request, {
      deadlineMs: deadlineMs ?? this.defaultDeadlineMs,
      serviceName: SERVICE_NAME,
      retries: 1,
    });
  }

  /** Daemon process stats: uptime, memory, connected clients, buffers. */
  async getSystemStats(deadlineMs?: number): Promise<DaemonSystemStats> {
    return this.unary<Record<string, never>, DaemonSystemStats>('GetSystemStats', {}, deadlineMs);
  }

  /** Recent telemetry events, optionally filtered by type. */
  async getRecentEvents(
    opts: { count?: number; eventType?: string } = {},
    deadlineMs?: number,
  ): Promise<{ events: DaemonTelemetryEvent[] }> {
    return this.unary<{ count?: number; eventType?: string }, { events: DaemonTelemetryEvent[] }>(
      'GetRecentEvents',
      opts,
      deadlineMs,
    );
  }

  /** Event timeline for a single job. */
  async getJobTimeline(jobId: string, deadlineMs?: number): Promise<{ jobId: string; events: DaemonTelemetryEvent[] }> {
    return this.unary<{ jobId: string }, { jobId: string; events: DaemonTelemetryEvent[] }>(
      'GetJobTimeline',
      { jobId },
      deadlineMs,
    );
  }

  /**
   * Subscribe to the live telemetry event stream. Returns an unsubscribe
   * function; calling it ends the client side of the stream.
   */
  subscribeEvents(handlers: DaemonEventHandlers): () => void {
    const client = this.telemetry as unknown as {
      StreamEvents: (metadata: grpc.Metadata) => grpc.ClientDuplexStream<unknown, DaemonTelemetryEvent>;
    };
    const call = client.StreamEvents(new grpc.Metadata());
    let done = false;
    const finishOnce = (fn?: () => void) => {
      if (!done) {
        done = true;
        fn?.();
      }
    };
    call.on('data', (event: DaemonTelemetryEvent) => handlers.onEvent(event));
    call.on('error', (error: grpc.ServiceError) => {
      if (error.code === grpc.status.CANCELLED) {
        finishOnce(handlers.onEnd);
        return;
      }
      handlers.onError?.(error);
      finishOnce(handlers.onEnd);
    });
    call.on('end', () => finishOnce(handlers.onEnd));
    call.write({});
    return () => {
      try {
        call.cancel();
      } catch {
        // Already finished.
      }
      finishOnce(handlers.onEnd);
    };
  }

  // ── Device health / RUL forecast channels ───────────────────────────

  private subscribeFiltered(eventType: string, handlers: DaemonEventHandlers): () => void {
    return this.subscribeEvents({
      onEvent: (event) => {
        if (event.eventType === eventType) handlers.onEvent(event);
      },
      onError: handlers.onError,
      onEnd: handlers.onEnd,
    });
  }

  /** Live device health-index observations (`device:health-event`). */
  subscribeDeviceHealth(handlers: DaemonEventHandlers): () => void {
    return this.subscribeFiltered('device:health-event', handlers);
  }

  /** Live RUL forecasts (`device:rul-forecast`). */
  subscribeDeviceRulForecasts(handlers: DaemonEventHandlers): () => void {
    return this.subscribeFiltered('device:rul-forecast', handlers);
  }
}
