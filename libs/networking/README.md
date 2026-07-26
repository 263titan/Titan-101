# Networking Library (`libs/networking`)

> gRPC clients, REST/GraphQL API wrappers, WebSocket helpers, and auth utilities.

## Overview

`libs/networking` abstracts all network communication in the Titan suite. Titan apps and services import typed clients from this library rather than writing raw HTTP or gRPC calls. This ensures consistent retry logic, authentication, and error handling across the entire platform.

## Contents

### gRPC Clients

Pre-generated, typed clients for all Titan internal services:

```ts
import { TitanFlowClient } from '@titan/networking/grpc';

const flow = new TitanFlowClient({ host: 'localhost', port: 50051 });
const job = await flow.submitJob({ pipelineId: 'print-basic', assets: [...] });
```

### REST / CloudSync API Client

```ts
import { CloudSyncClient } from '@titan/networking/rest';

const cloud = new CloudSyncClient({ baseUrl: process.env.TITAN_CLOUD_API_URL });
await cloud.syncJob(job);
```

### WebSocket Client

```ts
import { WsClient } from '@titan/networking/ws';

const ws = new WsClient('/api/live');
ws.on('job:update', (event) => updateQueueUI(event));
```

### Auth Helpers

```ts
import { getAccessToken, refreshToken, logout } from '@titan/networking/auth';
```

## Development

```bash
# Regenerate gRPC TypeScript types from .proto files
pnpm nx run libs-networking:codegen

pnpm run build
pnpm run test -- --testPathPatterns=libs\networking
```
