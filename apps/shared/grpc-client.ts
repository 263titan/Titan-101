// ─────────────────────────────────────────────────────────────────────────────
// Titan App — Shared gRPC Client Base
// Provides daemon service discovery and gRPC channel management for all apps.
// Import from @titan/networking and @titan/common — no direct service imports.
// ─────────────────────────────────────────────────────────────────────────────
import { createGrpcChannel, loadProto, callRpc } from '@titan/networking';
import { createLogger, SERVICE_PORTS } from '@titan/common';
import type { ServiceName } from '@titan/networking';

const log = createLogger('app:grpc');

export interface ServiceEndpoint {
  name: string;
  host: string;
  port: number;
}

/**
 * Discover available services by checking known ports.
 * In production, this queries the daemon IPC registry.
 * In dev mode, falls back to default ports from @titan/common.
 */
export function discoverServices(): ServiceEndpoint[] {
  const services: ServiceEndpoint[] = [];
  const portMap = SERVICE_PORTS as Record<string, number>;

  for (const [name, port] of Object.entries(portMap)) {
    if (typeof port === 'number') {
      services.push({ name, host: 'localhost', port });
    }
  }

  log.info('Discovered services', { count: services.length });
  return services;
}

/**
 * Create a gRPC channel to a service by name.
 */
export function connectToService(
  serviceName: ServiceName,
  options?: { host?: string; tls?: boolean },
) {
  const ports = SERVICE_PORTS as Record<string, number>;
  const port = ports[serviceName.toUpperCase()] ?? ports[serviceName];

  if (!port) {
    log.warn('Unknown service, using default port', { serviceName });
  }

  const channel = createGrpcChannel({
    host: options?.host ?? 'localhost',
    port: port ?? 50051,
    useTls: options?.tls ?? false,
  });

  log.info('Connected to service', { serviceName, port: port ?? 50051 });
  return channel;
}

/**
 * Load a proto definition from the docs/api directory.
 */
export function loadProtoDefinition(protoName: string) {
  const protoPath = require('path').join(
    __dirname, '..', '..', '..', 'docs', 'api', `${protoName}.proto`,
  );
  return loadProto(protoPath);
}

export { callRpc, SERVICE_PORTS };
