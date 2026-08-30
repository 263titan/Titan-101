// ─────────────────────────────────────────────────────────────────────────────
// ColorVision Client — Promise-based wrapper over generated gRPC stubs
// Plugs into @titan/networking's circuit breaker + retry + deadline infra.
// Aligned to the actual service capabilities documented in proto/colorvision.proto:
// delta-E validation, ICC profiling, gamut mapping, spot-color matching,
// G7 verification, color conversion, spectral inference, inline corrections.
// ─────────────────────────────────────────────────────────────────────────────
import * as grpc from '@grpc/grpc-js';
import { callRpc } from './client.js';
import {
  ColorVisionServiceClient,
  type ComputeDeltaERequest,
  type ComputeDeltaEResponse,
  type ValidateICCRequest,
  type ValidateICCResponse,
  type MapToGamutRequest,
  type MapToGamutResponse,
  type FindNearestSpotColorRequest,
  type FindNearestSpotColorResponse,
  type VerifyG7Request,
  type VerifyG7Response,
  type ConvertColorRequest,
  type ConvertColorResponse,
  type InferSpectralFromRGBRequest,
  type InferSpectralFromRGBResponse,
  type ComputeInlineCorrectionsRequest,
  type ComputeInlineCorrectionsResponse,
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

  async computeDeltaE(request: ComputeDeltaERequest, deadlineMs?: number): Promise<ComputeDeltaEResponse> {
    const rpc = adaptUnary(this.raw.computeDeltaE, this.raw.computeDeltaE.bind(this.raw));
    return callRpc(rpc, request, { deadlineMs: deadlineMs ?? this.defaultDeadlineMs, serviceName: SERVICE_NAME, retries: 2 });
  }

  async validateICC(request: ValidateICCRequest, deadlineMs?: number): Promise<ValidateICCResponse> {
    const rpc = adaptUnary(this.raw.validateIcc, this.raw.validateIcc.bind(this.raw));
    return callRpc(rpc, request, { deadlineMs: deadlineMs ?? this.defaultDeadlineMs, serviceName: SERVICE_NAME, retries: 2 });
  }

  async mapToGamut(request: MapToGamutRequest, deadlineMs?: number): Promise<MapToGamutResponse> {
    const rpc = adaptUnary(this.raw.mapToGamut, this.raw.mapToGamut.bind(this.raw));
    return callRpc(rpc, request, { deadlineMs: deadlineMs ?? this.defaultDeadlineMs, serviceName: SERVICE_NAME, retries: 2 });
  }

  async findNearestSpotColor(request: FindNearestSpotColorRequest, deadlineMs?: number): Promise<FindNearestSpotColorResponse> {
    const rpc = adaptUnary(this.raw.findNearestSpotColor, this.raw.findNearestSpotColor.bind(this.raw));
    return callRpc(rpc, request, { deadlineMs: deadlineMs ?? this.defaultDeadlineMs, serviceName: SERVICE_NAME, retries: 2 });
  }

  async verifyG7(request: VerifyG7Request, deadlineMs?: number): Promise<VerifyG7Response> {
    const rpc = adaptUnary(this.raw.verifyG7, this.raw.verifyG7.bind(this.raw));
    return callRpc(rpc, request, { deadlineMs: deadlineMs ?? this.defaultDeadlineMs, serviceName: SERVICE_NAME, retries: 2 });
  }

  async convertColor(request: ConvertColorRequest, deadlineMs?: number): Promise<ConvertColorResponse> {
    const rpc = adaptUnary(this.raw.convertColor, this.raw.convertColor.bind(this.raw));
    return callRpc(rpc, request, { deadlineMs: deadlineMs ?? this.defaultDeadlineMs, serviceName: SERVICE_NAME, retries: 2 });
  }

  async inferSpectralFromRgb(request: InferSpectralFromRGBRequest, deadlineMs?: number): Promise<InferSpectralFromRGBResponse> {
    const rpc = adaptUnary(this.raw.inferSpectralFromRgb, this.raw.inferSpectralFromRgb.bind(this.raw));
    return callRpc(rpc, request, { deadlineMs: deadlineMs ?? 30_000, serviceName: SERVICE_NAME, retries: 1 });
  }

  async computeInlineCorrections(request: ComputeInlineCorrectionsRequest, deadlineMs?: number): Promise<ComputeInlineCorrectionsResponse> {
    const rpc = adaptUnary(this.raw.computeInlineCorrections, this.raw.computeInlineCorrections.bind(this.raw));
    return callRpc(rpc, request, { deadlineMs: deadlineMs ?? this.defaultDeadlineMs, serviceName: SERVICE_NAME, retries: 1 });
  }
}

// Re-export generated types so consumers don't need a separate import
export {
  DeltaEFormula,
  GamutIntent,
  SpotLibrary,
  ColorVisionServiceClient,
  type LabColor,
  type SpectralVector,
  type ComputeDeltaERequest,
  type ComputeDeltaEResponse,
  type ValidateICCRequest,
  type ValidateICCResponse,
  type MapToGamutRequest,
  type MapToGamutResponse,
  type FindNearestSpotColorRequest,
  type FindNearestSpotColorResponse,
  type PatchMeasurement,
  type NPDCPoint,
  type VerifyG7Request,
  type VerifyG7Response,
  type ColorValue,
  type ConvertColorRequest,
  type ConvertColorResponse,
  type InferSpectralFromRGBRequest,
  type InferSpectralFromRGBResponse,
  type TargetAnalysis,
  type FrameAnalysis,
  type ComputeInlineCorrectionsRequest,
  type ComputeInlineCorrectionsResponse,
} from './generated/colorvision.js';