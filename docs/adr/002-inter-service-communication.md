# ADR-002: Inter-Service Communication (gRPC)

- **Status:** Accepted
- **Date:** 2024-01-20
- **Authors:** Titan Architecture Team

## Context

Titan's services need to communicate efficiently. On a local workstation, services are co-located processes. In cloud/enterprise deployments, services may be distributed across machines. We evaluated:

1. **gRPC** (HTTP/2 + Protobuf)
2. **REST** (HTTP/1.1 + JSON)
3. **Message Queue** (Redis/BullMQ)
4. **Named Pipes / Unix Sockets** (local-only IPC)

## Decision

Use **gRPC** as the primary inter-service communication protocol, over Unix sockets for local communication and mTLS TCP for cloud/network communication.

## Rationale

- **Type safety:** Protobuf schemas define contracts between services. Generated TypeScript and Rust clients are type-safe by construction.
- **Performance:** Protobuf binary encoding is significantly smaller and faster to serialise than JSON. HTTP/2 multiplexing eliminates head-of-line blocking.
- **Streaming:** gRPC server-streaming is ideal for PlotVision's camera feed and SyncTrace's live log stream. Bidirectional streaming supports real-time device telemetry.
- **Code generation:** `libs/networking` can generate typed clients from `.proto` files — consistent across all service consumers.
- **Transport flexibility:** The same proto definition works over Unix socket (local, fast) and TLS TCP (remote, secure) with a one-line transport swap.

### Why not REST?

REST with JSON is used for external-facing APIs (CloudSync web API, SDK endpoints) where human readability and broad client compatibility matter. For internal service-to-service calls, the overhead of JSON serialisation and HTTP/1.1 is unnecessary.

### Why not Message Queue for everything?

Message queues (BullMQ) are used within TitanFlow and CloudSync for async job processing where eventual consistency is acceptable. For synchronous request-response patterns (e.g. "validate this file", "get device status"), gRPC's request-response model is more appropriate.

## Consequences

### Positive
- Type-safe service contracts enforced at compile time
- Excellent performance for high-frequency telemetry streams
- Streaming support built-in

### Negative
- Protobuf schemas require regenerating code on changes (automated in CI)
- gRPC is harder to inspect manually than REST (mitigated by grpcurl tooling)
- Browser-native gRPC requires grpc-web proxy (for web portal; REST used there instead)
