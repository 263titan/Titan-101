// ─────────────────────────────────────────────────────────────────────────────
// DeviceSync Client — Promise/stream wrapper over generated gRPC stubs.
// Consumes StreamConnectedDevices (auto-detection) + GetCutterProfile
// (ARMS/cutter capabilities from @titan/motion-hal) from services/devicesync.
// ─────────────────────────────────────────────────────────────────────────────
import * as grpc from '@grpc/grpc-js';
import { callRpc } from './client.js';
import {
  DeviceSyncServiceClient,
  type DeviceStreamRequest,
  type DeviceStatusRequest,
  type DeviceStatusResponse,
  type CutterProfileRequest,
  type CutterProfileResponse,
  type ListDevicesRequest,
  type ListDevicesResponse,
  type SendJobRequest,
  type SendJobResponse,
  type CancelJobRequest,
  type CancelJobResponse,
} from './generated/devicesync.js';

const SERVICE_NAME = 'devicesync';

/** Options for creating a DeviceSync client. */
export interface DeviceSyncClientOptions {
  host?: string;
  port: number;
  tls?: boolean;
  caCert?: Buffer;
  clientCert?: Buffer;
  clientKey?: Buffer;
  defaultDeadlineMs?: number;
  maxMessageBytes?: number;
}

function buildCredentials(opts: DeviceSyncClientOptions): grpc.ChannelCredentials {
  if (opts.tls && opts.caCert && opts.clientCert && opts.clientKey) {
    return grpc.credentials.createSsl(opts.caCert, opts.clientKey, opts.clientCert);
  }
  if (opts.tls) {
    return grpc.credentials.createSsl();
  }
  return grpc.credentials.createInsecure();
}

function adaptUnary<Req, Res>(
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

export interface DeviceStreamHandlers {
  onDevice: (device: DeviceStatusResponse) => void;
  onError?: (error: grpc.ServiceError) => void;
  onEnd?: () => void;
}

/** Promise/client for the Titan DeviceSync gRPC service. */
export class DeviceSyncClient {
  private readonly raw: DeviceSyncServiceClient;
  private readonly defaultDeadlineMs: number;

  constructor(opts: DeviceSyncClientOptions) {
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

    this.raw = new DeviceSyncServiceClient(target, buildCredentials(opts), channelOptions);
  }

  static connect(host: string, port: number, opts: Partial<DeviceSyncClientOptions> = {}): DeviceSyncClient {
    return new DeviceSyncClient({ ...opts, host, port });
  }

  dispose(): void {
    this.raw.close();
  }

  /**
   * Subscribe to the live auto-detection stream. Returns a cancel function;
   * calling it ends the server-side polling stream and removes handlers.
   */
  streamConnectedDevices(
    request: DeviceStreamRequest,
    handlers: DeviceStreamHandlers,
  ): () => void {
    const metadata = new grpc.Metadata();
    let done = false;
    const finishOnce = (fn?: () => void) => {
      if (!done) {
        done = true;
        fn?.();
      }
    };

    const call = this.raw.streamConnectedDevices(request, metadata);
    call.on('data', (device: DeviceStatusResponse) => handlers.onDevice(device));
    call.on('error', (error: grpc.ServiceError) => {
      if (error.code === grpc.status.CANCELLED) {
        finishOnce(handlers.onEnd);
        return;
      }
      handlers.onError?.(error);
      // Non-fatal transport errors keep arriving while disconnected; surface
      // them but do not tear down — grpc-js emits 'error' then retries? No:
      // a streaming call is dead after 'error'. Report end so callers can
      // implement their own reconnect policy.
      finishOnce(handlers.onEnd);
    });
    call.on('end', () => finishOnce(handlers.onEnd));

    return () => {
      try {
        call.cancel();
      } catch {
        // already finished
      }
      finishOnce(handlers.onEnd);
    };
  }

  async getCutterProfile(profileId: string, deadlineMs?: number): Promise<CutterProfileResponse | null> {
    const rpc = adaptUnary(this.raw.getCutterProfile.bind(this.raw));
    const request: CutterProfileRequest = { profileId };
    try {
      return await callRpc(rpc, request, { deadlineMs: deadlineMs ?? this.defaultDeadlineMs, serviceName: SERVICE_NAME, retries: 1 });
    } catch (error) {
      const code = (error as { code?: number }).code;
      if (code === grpc.status.NOT_FOUND) return null;
      throw error;
    }
  }

  async listDevices(deadlineMs?: number): Promise<ListDevicesResponse> {
    const rpc = adaptUnary(this.raw.listDevices.bind(this.raw));
    return callRpc(rpc, {} as ListDevicesRequest, { deadlineMs: deadlineMs ?? this.defaultDeadlineMs, serviceName: SERVICE_NAME, retries: 1 });
  }

  /** Query a single device's live status (spooler health / ink / errors). */
  async getDeviceStatus(deviceId: string, deadlineMs?: number): Promise<DeviceStatusResponse | null> {
    const rpc = adaptUnary(this.raw.getDeviceStatus.bind(this.raw));
    const request: DeviceStatusRequest = { deviceId };
    try {
      return await callRpc(rpc, request, { deadlineMs: deadlineMs ?? this.defaultDeadlineMs, serviceName: SERVICE_NAME, retries: 1 });
    } catch (error) {
      const code = (error as { code?: number }).code;
      if (code === grpc.status.NOT_FOUND) return null;
      throw error;
    }
  }

  /** Spool raw job payload to a connected device. `data` is base64-encoded. */
  async sendJob(request: SendJobRequest, deadlineMs?: number): Promise<SendJobResponse> {
    const rpc = adaptUnary(this.raw.sendJob.bind(this.raw));
    return callRpc(rpc, request, { deadlineMs: deadlineMs ?? this.defaultDeadlineMs, serviceName: SERVICE_NAME, retries: 1 });
  }

  /** Cancel a running job on a connected device. */
  async cancelJob(jobId: string, deadlineMs?: number): Promise<CancelJobResponse> {
    const rpc = adaptUnary(this.raw.cancelJob.bind(this.raw));
    const request: CancelJobRequest = { jobId };
    return callRpc(rpc, request, { deadlineMs: deadlineMs ?? this.defaultDeadlineMs, serviceName: SERVICE_NAME, retries: 1 });
  }
}

// Re-export generated types so consumers don't need a separate import
export {
  ConnectionType,
  DeviceState,
  DeviceSyncServiceClient,
  DeviceSyncServiceService,
  type DeviceStreamRequest,
  type DeviceStatusResponse,
  type InkLevel,
  type CutterProfileRequest,
  type CutterProfileResponse,
  type RegistrationMarkConfig,
  type CutterCapabilities,
  type RasterTileRequest,
  type RasterTileResponse,
  type ListDevicesRequest,
  type ListDevicesResponse,
  type SendJobRequest,
  type SendJobResponse,
  type CancelJobRequest,
  type CancelJobResponse,
} from './generated/devicesync.js';
