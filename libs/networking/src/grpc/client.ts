// ─────────────────────────────────────────────────────────────────────────────
// Titan gRPC Channel Factory
// Creates type-safe gRPC clients for all Titan internal services.
// Handles: Unix socket / TLS TCP transports, retry, circuit breaker, deadlines.
// ─────────────────────────────────────────────────────────────────────────────
import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';
import path from 'path';
import { createLogger } from '@titan/common';
import type { SERVICE_PORTS } from '@titan/common';

const log = createLogger('grpc-factory');

export type ServiceName = keyof typeof SERVICE_PORTS;

export interface GrpcChannelOptions {
  /** Host to connect to. Defaults to 'localhost'. */
  host?: string;
  /** Port number. Use SERVICE_PORTS constants. */
  port: number;
  /** Use TLS. Defaults to false for local services (Unix socket or localhost). */
  tls?: boolean;
  /** Path to CA cert PEM (for mTLS). */
  caCert?: Buffer;
  /** Path to client cert PEM (for mTLS). */
  clientCert?: Buffer;
  /** Path to client key PEM (for mTLS). */
  clientKey?: Buffer;
  /** Default deadline in ms for all RPCs. Default: 10_000 */
  defaultDeadlineMs?: number;
  /** Max message size in bytes. Default: 100MB */
  maxMessageBytes?: number;
}

/** Circuit breaker states */
type CircuitState = 'closed' | 'open' | 'half-open';

interface CircuitBreaker {
  state: CircuitState;
  failures: number;
  lastFailureAt: number;
  successesInHalfOpen: number;
}

const CIRCUIT_FAILURE_THRESHOLD = 5;
const CIRCUIT_RESET_TIMEOUT_MS  = 30_000;
const CIRCUIT_HALF_OPEN_OK      = 2;

class GrpcCircuitBreaker {
  private readonly circuits = new Map<string, CircuitBreaker>();

  private get(service: string): CircuitBreaker {
    if (!this.circuits.has(service)) {
      this.circuits.set(service, {
        state: 'closed', failures: 0,
        lastFailureAt: 0, successesInHalfOpen: 0,
      });
    }
    return this.circuits.get(service)!;
  }

  canProceed(service: string): boolean {
    const cb = this.get(service);
    if (cb.state === 'closed') return true;
    if (cb.state === 'open') {
      if (Date.now() - cb.lastFailureAt >= CIRCUIT_RESET_TIMEOUT_MS) {
        cb.state = 'half-open';
        cb.successesInHalfOpen = 0;
        return true;
      }
      return false;
    }
    // half-open: allow through
    return true;
  }

  recordSuccess(service: string): void {
    const cb = this.get(service);
    if (cb.state === 'half-open') {
      cb.successesInHalfOpen++;
      if (cb.successesInHalfOpen >= CIRCUIT_HALF_OPEN_OK) {
        cb.state = 'closed';
        cb.failures = 0;
        log.info('Circuit closed', { service });
      }
    } else {
      cb.failures = 0;
    }
  }

  recordFailure(service: string): void {
    const cb = this.get(service);
    cb.failures++;
    cb.lastFailureAt = Date.now();
    if (cb.failures >= CIRCUIT_FAILURE_THRESHOLD) {
      if (cb.state !== 'open') {
        cb.state = 'open';
        log.warn('Circuit opened — too many failures', { service, failures: cb.failures });
      }
    }
  }
}

const circuitBreaker = new GrpcCircuitBreaker();

// ── Channel factory ───────────────────────────────────────────────────────────
export function createGrpcChannel(opts: GrpcChannelOptions): grpc.Channel {
  const host    = opts.host ?? 'localhost';
  const maxMsg  = opts.maxMessageBytes ?? 100 * 1024 * 1024;

  const channelOptions: grpc.ChannelOptions = {
    'grpc.max_receive_message_length': maxMsg,
    'grpc.max_send_message_length':    maxMsg,
    'grpc.keepalive_time_ms':          30_000,
    'grpc.keepalive_timeout_ms':       10_000,
    'grpc.keepalive_permit_without_calls': 1,
  };

  let credentials: grpc.ChannelCredentials;
  if (opts.tls && opts.caCert && opts.clientCert && opts.clientKey) {
    credentials = grpc.credentials.createSsl(opts.caCert, opts.clientKey, opts.clientCert);
  } else if (opts.tls) {
    credentials = grpc.credentials.createSsl();
  } else {
    credentials = grpc.credentials.createInsecure();
  }

  const target = `${host}:${opts.port}`;
  return new grpc.Channel(target, credentials, channelOptions);
}

// ── Proto loader ──────────────────────────────────────────────────────────────
export function loadProto(protoFile: string): protoLoader.PackageDefinition {
  const protoPath = path.resolve(process.cwd(), 'docs/api', protoFile);
  return protoLoader.loadSync(protoPath, {
    keepCase: false,
    longs: String,
    enums: String,
    defaults: true,
    oneofs: true,
  });
}

// ── Generic RPC wrapper with deadline + circuit breaker ───────────────────────
export interface RpcOptions {
  deadlineMs?: number;
  serviceName?: string;
  retries?: number;
}

export async function callRpc<Req, Res>(
  rpcFn: (req: Req, deadline: grpc.Deadline, cb: grpc.requestCallback<Res>) => grpc.ClientUnaryCall,
  request: Req,
  opts: RpcOptions = {},
): Promise<Res> {
  const { deadlineMs = 10_000, serviceName = 'unknown', retries = 2 } = opts;
  const deadline = new Date(Date.now() + deadlineMs);

  if (!circuitBreaker.canProceed(serviceName)) {
    throw new Error(`Circuit open for service '${serviceName}' — too many recent failures`);
  }

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const result = await new Promise<Res>((resolve, reject) => {
        rpcFn(request, deadline, (err, response) => {
          if (err) reject(err);
          else resolve(response!);
        });
      });
      circuitBreaker.recordSuccess(serviceName);
      return result;
    } catch (e) {
      const grpcErr = e as grpc.ServiceError;
      const isRetryable = grpcErr.code === grpc.status.UNAVAILABLE
        || grpcErr.code === grpc.status.DEADLINE_EXCEEDED;

      if (!isRetryable || attempt === retries) {
        circuitBreaker.recordFailure(serviceName);
        throw e;
      }

      const backoffMs = 100 * Math.pow(2, attempt);
      log.debug('RPC retrying', { service: serviceName, attempt: attempt + 1, backoffMs });
      await new Promise(r => setTimeout(r, backoffMs));
    }
  }

  throw new Error('Unreachable');
}

// ── Health check ──────────────────────────────────────────────────────────────
export async function checkServiceHealth(host: string, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const channel = createGrpcChannel({ host, port });
    const state = channel.getConnectivityState(true);
    const deadline = new Date(Date.now() + 3_000);
    channel.watchConnectivityState(state, deadline, (err) => {
      channel.close();
      resolve(!err);
    });
  });
}
