# Networking Library (`libs/networking`)

> Typed gRPC clients, REST/HTTP + WebSocket helpers, and JWT auth utilities for Titan.

## ⚙️ Tech Stack

| Tool | Version |
|------|---------|
| Node.js | 22.14.0 |
| pnpm | 11.25.0 |
| TypeScript | ~5.8.3 |
| gRPC | ^1.14.x |
| Nx | 23.1.1 |
| ESLint | ^10.x |
| Jest | ^30.x |

## Overview

`libs/networking` centralizes network plumbing for Titan apps/services: generated gRPC clients for the service set, REST/FormData helpers, a WebSocket client, and JWT auth helpers. It is a plain TypeScript package with no runtime Node-only coupling beyond the documented deps.

## Contents

### gRPC Clients

Generated (ts-proto) typed clients for Titan services:

- `TitanFlowClient` — submit/get/queue + fluid-cost streaming.
- `DeviceSyncClient` — device registry, status, jobs.
- `ColorVisionClient` — calibration + color workflows.
- `TruePathClient` — path optimization.
- `CertSrvClient` — license/introspection (protocols re-exported under namespaces: `truepath`, `certSrv`, `titanflow`, `colorvision`).
- Shared `grpc/client.ts` connection helpers (creds, `getClient`).

```ts
import { TitanFlowClient } from '@titan/networking/grpc';
const flow = new TitanFlowClient({ host: 'localhost', port: 50051 });
const job = await flow.submitJob({ pipelineId: 'print-basic', ... });
```

### REST/CloudSync API Client

- `rest/client.ts` — REST calls via `axios` (multipart via `form-data`), used by CloudSync and updater paths.
- There is **no GraphQL** in this package.

### WebSocket Client

- `ws/client.ts` — `WsClient` over the `ws` package (used by SyncTrace live tail and apps).

### Auth Helpers

- `auth/index.ts` — JWT signing/verifying with `jose` (used for service auth/dev tokens).

## Development

```bash
# Regenerate gRPC TypeScript types from .proto files (root workspace script).
pnpm run codegen:proto

pnpm run test -- --testPathPatterns=libs/networking
```