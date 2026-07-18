// ─────────────────────────────────────────────────────────────────────────────
// ColorVision Client — Promise-based wrapper over generated gRPC stubs
// Plugs into @titan/networking's circuit breaker + retry + deadline infra.
// ─────────────────────────────────────────────────────────────────────────────
import * as grpc from '@grpc/grpc-js';
import { callRpc } from './client.js';
import {
  ColorVisionServiceClient,
  type SpectralToLabRequest,
  type SpectralToLabResponse,
  type SpectralEstimationRequest,
  type SpectralEstimationResponse,
  type MetamerismRequest,
  type MetamerismResponse,
  type OptimizeInkRecipeRequest,
  type OptimizeInkRecipeResponse,
  type HealthCheckRequest,
  type HealthCheckResponse,
} from './generated/colorvision.js';

const SERVICE_NAME = 'colorvision';

/** Options for creating a ColorVision client. */
export interface ColorVisionClientOptions {
  host?: string;
  port: number;
  tls?: boolean;
  caCert?: Buffer;
  clientCert?: Buffer;
  clientKey?: Buffer;
  defaultDeadlineMs?: number;
  maxMessageBytes?: number;
}

function buildCredentials(opts: ColorVisionClientOptions): grpc.ChannelCredentials {
  if (opts.tls && opts.caCert && opts.clientCert && opts.clientKey) {
    return grpc.credentials.createSsl(opts.caCert, opts.clientKey, opts.clientCert);
  }
  if (opts.tls) {
    return grpc.credentials.createSsl();
  }
  return grpc.credentials.createInsecure();
}

/**
 * Adapt a ts-proto generated callback method into the (req, deadline, cb)
 * signature expected by callRpc.
 */
function adaptUnary<Req, Res>(
  method: (
    request: Req,
    metadata: grpc.Metadata,
    options: Partial<grpc.CallOptions>,
    callback: grpc.requestCallback<Res>,
  ) => grpc.ClientUnaryCall,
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

/** Promise-based client for the Titan ColorVision gRPC service. */
export class ColorVisionClient {
  private readonly raw: ColorVisionServiceClient;
  private readonly defaultDeadlineMs: number;

  constructor(opts: ColorVisionClientOptions) {
    const host = opts.host ?? 'localhost';
    const target = `${host}:${opts.port}`;
    const maxMsg = opts.maxMessageBytes ?? 100 * 1024 * 1024;
    this.defaultDeadlineMs = opts.defaultDeadlineMs ?? 10_000;

    const channelOptions: Record<string, unknown> = {
      'grpc.max_receive_message_length': maxMsg,
      'grpc.max_send_message_length': maxMsg,
      'grpc.keepalive_time_ms': 30_000,
      'grpc.keepalive_timeout_ms': 10_000,
      'grpc.keepalive_permit_without_calls': 1,
    };

    this.raw = new ColorVisionServiceClient(
      target,
      buildCredentials(opts),
      channelOptions,
    );
  }

  static connect(host: string, port: number, opts: Partial<ColorVisionClientOptions> = {}): ColorVisionClient {
    return new ColorVisionClient({ ...opts, host, port });
  }

  dispose(): void {
    this.raw.close();
  }

  async spectralToLab(
    request: SpectralToLabRequest,
    deadlineMs?: number,
  ): Promise<SpectralToLabResponse> {
    const rpc = adaptUnary(this.raw.spectralToLab, this.raw.spectralToLab.bind(this.raw));
    return callRpc(rpc, request, { deadlineMs: deadlineMs ?? this.defaultDeadlineMs, serviceName: SERVICE_NAME, retries: 2 });
  }

  async estimateSpectral(
    request: SpectralEstimationRequest,
    deadlineMs?: number,
  ): Promise<SpectralEstimationResponse> {
    const rpc = adaptUnary(this.raw.estimateSpectral, this.raw.estimateSpectral.bind(this.raw));
    return callRpc(rpc, request, { deadlineMs: deadlineMs ?? this.defaultDeadlineMs, serviceName: SERVICE_NAME, retries: 2 });
  }

  async evaluateMetamerism(
    request: MetamerismRequest,
    deadlineMs?: number,
  ): Promise<MetamerismResponse> {
    const rpc = adaptUnary(this.raw.evaluateMetamerism, this.raw.evaluateMetamerism.bind(this.raw));
    return callRpc(rpc, request, { deadlineMs: deadlineMs ?? this.defaultDeadlineMs, serviceName: SERVICE_NAME, retries: 1 });
  }

  async optimizeInkRecipe(
    request: OptimizeInkRecipeRequest,
    deadlineMs?: number,
  ): Promise<OptimizeInkRecipeResponse> {
    const rpc = adaptUnary(this.raw.optimizeInkRecipe, this.raw.optimizeInkRecipe.bind(this.raw));
    return callRpc(rpc, request, { deadlineMs: deadlineMs ?? 30_000, serviceName: SERVICE_NAME, retries: 1 });
  }

  async healthCheck(deadlineMs?: number): Promise<HealthCheckResponse> {
    const rpc = adaptUnary(this.raw.healthCheck, this.raw.healthCheck.bind(this.raw));
    return callRpc(rpc, {} as HealthCheckRequest, { deadlineMs: deadlineMs ?? 5_000, serviceName: SERVICE_NAME, retries: 0 });
  }
}

// Re-export generated types so consumers don't need a separate import
export {
  StandardIlluminant,
  StandardObserver,
  ColorVisionServiceClient,
  type SpectralVector,
  type LabColor as ProtoLabColor,
  type CustomIlluminant,
  type SpectralToLabRequest,
  type SpectralToLabResponse,
  type SpectralEstimationRequest,
  type SpectralEstimationResponse,
  type MetamerismRequest,
  type MetamerismResponse,
  type MetamerismResult,
  type OptimizeInkRecipeRequest,
  type OptimizeInkRecipeResponse,
  type InkRecipe,
  type MetamericIndex,
  type HealthCheckRequest,
  type HealthCheckResponse,
} from './generated/colorvision.js';
