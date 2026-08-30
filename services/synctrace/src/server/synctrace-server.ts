// ─────────────────────────────────────────────────────────────────────────────
// SyncTrace Server
// gRPC server for log ingestion + WebSocket for live streaming.
// ─────────────────────────────────────────────────────────────────────────────
import * as grpc from '@grpc/grpc-js';
import http from 'http';
import WebSocket, { WebSocketServer } from 'ws';
import { createLogger, SERVICE_PORTS, getHealthCheckPort } from '@titan/common';
import { LogStore } from '../store/log-store.js';

const log = createLogger('synctrace:server');
const PORT = SERVICE_PORTS.SYNCTRACE;
const WS_PORT = 50071;

// gRPC service implementation
export interface SyncTraceService {
  LogEntry: grpc.handleUnaryCall<LogEntryRequest, LogEntryResponse>;
  LogBatch: grpc.handleUnaryCall<LogBatchRequest, LogBatchResponse>;
  QueryLogs: grpc.handleUnaryCall<QueryLogsRequest, QueryLogsResponse>;
  StreamLogs: grpc.handleServerStreamingCall<StreamLogsRequest, LogEntryMessage>;
  RecordMetric: grpc.handleUnaryCall<MetricRequest, MetricResponse>;
}

// Proto message types (matching synctrace.proto)
interface LogEntryRequest {
  level:     string;
  message:   string;
  service:   string;
  timestamp: string;
  context:   string;
  error?:    string;
}
interface LogEntryResponse { success: boolean; }
interface LogBatchRequest  { entries: LogEntryRequest[]; }
interface LogBatchResponse { accepted: number; }
interface QueryLogsRequest {
  service?: string; level?: string;
  since?: string; until?: string;
  search?: string; limit?: number; offset?: number;
}
interface QueryLogsResponse { entries: LogEntryMessage[]; total: number; }
interface StreamLogsRequest { service?: string; level?: string; tailLines?: number; }
interface LogEntryMessage extends LogEntryRequest { id: string; }
interface MetricRequest { name: string; value: number; labels: string; }
interface MetricResponse { success: boolean; }

export class SyncTraceServer {
  private readonly store:     LogStore;
  private readonly wsClients = new Set<WebSocket>();
  private grpcServer:   grpc.Server | null = null;
  private wsServer:     WebSocketServer | null = null;

  constructor(dataDir?: string) {
    this.store = new LogStore(dataDir);
  }

  async start(): Promise<void> {
    await Promise.all([
      this._startGrpc(),
      this._startWebSocket(),
    ]);
    log.info('SyncTrace started', { grpcPort: PORT, wsPort: WS_PORT });
  }

  private async _startGrpc(): Promise<void> {
    // In production, load from docs/api/synctrace.proto
    // For now we build the service definition inline
    this.grpcServer = new grpc.Server({
      'grpc.max_receive_message_length': 50 * 1024 * 1024,
    });

    const serviceImpl: grpc.UntypedServiceImplementation = {
      LogEntry: (
        call: grpc.ServerUnaryCall<LogEntryRequest, LogEntryResponse>,
        cb: grpc.sendUnaryData<LogEntryResponse>,
      ) => {
        try {
          this.store.insert({ ...call.request, context: call.request.context ?? '{}', error: call.request.error ?? '' });
          this._broadcastToWs(call.request);
          cb(null, { success: true });
        } catch (e) {
          cb({ code: grpc.status.INTERNAL, message: String(e) });
        }
      },

      LogBatch: (
        call: grpc.ServerUnaryCall<LogBatchRequest, LogBatchResponse>,
        cb: grpc.sendUnaryData<LogBatchResponse>,
      ) => {
        try {
          const entries = call.request.entries ?? [];
          this.store.insertBatch(entries.map(e => ({ ...e, context: e.context ?? '{}', error: e.error ?? '' })));
          entries.forEach(e => this._broadcastToWs(e));
          cb(null, { accepted: entries.length });
        } catch (e) {
          cb({ code: grpc.status.INTERNAL, message: String(e) });
        }
      },

      QueryLogs: (
        call: grpc.ServerUnaryCall<QueryLogsRequest, QueryLogsResponse>,
        cb: grpc.sendUnaryData<QueryLogsResponse>,
      ) => {
        try {
          const entries = this.store.query(call.request);
          cb(null, {
            entries: entries.map(e => ({ ...e, context: e.context, error: e.error ?? '' })),
            total: entries.length,
          });
        } catch (e) {
          cb({ code: grpc.status.INTERNAL, message: String(e) });
        }
      },

      StreamLogs: (call: grpc.ServerWritableStream<StreamLogsRequest, LogEntryMessage>) => {
        // Send recent logs first
        const recent = this.store.query({
          service: call.request.service,
          level:   call.request.level,
          limit:   call.request.tailLines ?? 50,
        });
        for (const e of recent.reverse()) {
          call.write({ ...e, context: e.context, error: e.error ?? '' });
        }
        // Register this streaming client for live forwarding
        const forwardFn = (entry: LogEntryRequest) => {
          if (!call.request.service || entry.service === call.request.service) {
            call.write({ ...entry, id: `live-${Date.now()}`, context: entry.context ?? '{}', error: entry.error ?? '' });
          }
        };
        this._streamForwarders.add(forwardFn);
        call.on('cancelled', () => this._streamForwarders.delete(forwardFn));
        call.on('close',     () => this._streamForwarders.delete(forwardFn));
      },

      RecordMetric: (
        call: grpc.ServerUnaryCall<MetricRequest, MetricResponse>,
        cb: grpc.sendUnaryData<MetricResponse>,
      ) => {
        try {
          const labels = JSON.parse(call.request.labels || '{}') as Record<string, string>;
          this.store.recordMetric(call.request.name, call.request.value, labels);
          cb(null, { success: true });
        } catch (e) {
          cb({ code: grpc.status.INTERNAL, message: String(e) });
        }
      },
    };

    return new Promise<void>((resolve, reject) => {
      this.grpcServer!.addService(
        this._buildServiceDefinition(),
        serviceImpl,
      );
      this.grpcServer!.bindAsync(
        `0.0.0.0:${PORT}`,
        grpc.ServerCredentials.createInsecure(),
        (err, port) => {
          if (err) { reject(err); return; }
          log.info('SyncTrace gRPC listening', { port });
          resolve();
        },
      );
    }).then(() => {
      const healthPort = getHealthCheckPort(PORT);
      const healthServer = http.createServer((_req, res) => {
        if (_req.method === 'GET' && _req.url === '/health') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ status: 'ok', service: 'synctrace', timestamp: new Date().toISOString() }));
        } else {
          res.writeHead(404);
          res.end();
        }
      });
      healthServer.listen(healthPort, '0.0.0.0', () => {
        log.info('Health check endpoint listening', { port: healthPort });
      });
    });
  }

  private readonly _streamForwarders = new Set<(e: LogEntryRequest) => void>();

  private _broadcastToWs(entry: LogEntryRequest): void {
    // Forward to gRPC streaming clients
    for (const fn of this._streamForwarders) fn(entry);

    // Forward to WebSocket dashboard clients
    if (this.wsClients.size === 0) return;
    const payload = JSON.stringify({ event: 'log', data: entry });
    for (const client of this.wsClients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payload);
      }
    }
  }

  private async _startWebSocket(): Promise<void> {
    this.wsServer = new WebSocketServer({ port: WS_PORT });
    this.wsServer.on('connection', (ws: WebSocket) => {
      this.wsClients.add(ws);
      log.debug('WS dashboard client connected', { total: this.wsClients.size });

      // Send recent 100 entries on connect
      const recent = this.store.query({ limit: 100 });
      ws.send(JSON.stringify({ event: 'history', data: recent.reverse() }));

      ws.on('close', () => {
        this.wsClients.delete(ws);
        log.debug('WS dashboard client disconnected');
      });

      ws.on('message', (raw: WebSocket.RawData) => {
        try {
          const msg = JSON.parse(raw.toString()) as { type: string; payload: QueryLogsRequest };
          if (msg.type === 'query') {
            const results = this.store.query(msg.payload);
            ws.send(JSON.stringify({ event: 'query-result', data: results }));
          }
        } catch { /* ignore malformed */ }
      });
    });
    log.info('SyncTrace WebSocket listening', { port: WS_PORT });
  }

  /** Build an inline gRPC service definition (avoids proto file dependency at runtime) */
  private _buildServiceDefinition(): grpc.ServiceDefinition {
    // Simplified inline definition — production uses loaded .proto
    return {
      LogEntry: {
        path: '/titan.synctrace.v1.SyncTrace/LogEntry',
        requestStream: false, responseStream: false,
        requestSerialize:   (r: unknown) => Buffer.from(JSON.stringify(r)),
        requestDeserialize: (b: Buffer) => JSON.parse(b.toString()) as LogEntryRequest,
        responseSerialize:  (r: unknown) => Buffer.from(JSON.stringify(r)),
        responseDeserialize:(b: Buffer) => JSON.parse(b.toString()) as LogEntryResponse,
      },
      LogBatch: {
        path: '/titan.synctrace.v1.SyncTrace/LogBatch',
        requestStream: false, responseStream: false,
        requestSerialize:   (r: unknown) => Buffer.from(JSON.stringify(r)),
        requestDeserialize: (b: Buffer) => JSON.parse(b.toString()) as LogBatchRequest,
        responseSerialize:  (r: unknown) => Buffer.from(JSON.stringify(r)),
        responseDeserialize:(b: Buffer) => JSON.parse(b.toString()) as LogBatchResponse,
      },
      QueryLogs: {
        path: '/titan.synctrace.v1.SyncTrace/QueryLogs',
        requestStream: false, responseStream: false,
        requestSerialize:   (r: unknown) => Buffer.from(JSON.stringify(r)),
        requestDeserialize: (b: Buffer) => JSON.parse(b.toString()) as QueryLogsRequest,
        responseSerialize:  (r: unknown) => Buffer.from(JSON.stringify(r)),
        responseDeserialize:(b: Buffer) => JSON.parse(b.toString()) as QueryLogsResponse,
      },
      StreamLogs: {
        path: '/titan.synctrace.v1.SyncTrace/StreamLogs',
        requestStream: false, responseStream: true,
        requestSerialize:   (r: unknown) => Buffer.from(JSON.stringify(r)),
        requestDeserialize: (b: Buffer) => JSON.parse(b.toString()) as StreamLogsRequest,
        responseSerialize:  (r: unknown) => Buffer.from(JSON.stringify(r)),
        responseDeserialize:(b: Buffer) => JSON.parse(b.toString()) as LogEntryMessage,
      },
      RecordMetric: {
        path: '/titan.synctrace.v1.SyncTrace/RecordMetric',
        requestStream: false, responseStream: false,
        requestSerialize:   (r: unknown) => Buffer.from(JSON.stringify(r)),
        requestDeserialize: (b: Buffer) => JSON.parse(b.toString()) as MetricRequest,
        responseSerialize:  (r: unknown) => Buffer.from(JSON.stringify(r)),
        responseDeserialize:(b: Buffer) => JSON.parse(b.toString()) as MetricResponse,
      },
    } as unknown as grpc.ServiceDefinition;
  }

  async stop(): Promise<void> {
    await new Promise<void>((resolve) => {
      this.grpcServer?.tryShutdown(() => resolve());
    });
    this.wsServer?.close();
    this.store.close();
    log.info('SyncTrace stopped');
  }

  /** Run periodic log retention cleanup */
  scheduleRetention(intervalMs = 3_600_000): NodeJS.Timeout {
    return setInterval(() => {
      const { deleted } = this.store.runRetention();
      if (deleted > 0) log.info('Retention pass complete', { deleted });
    }, intervalMs);
  }
}
