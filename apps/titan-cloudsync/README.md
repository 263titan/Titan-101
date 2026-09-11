# Titan CloudSync™

> Cloud synchronization client, remote job gateway, and storefront webhook receiver.

## Overview

CloudSync is the background service that bridges a local Titan installation with Titan's cloud infrastructure. It syncs jobs and device state, accepts remote job submissions, and receives storefront order events (Shopify, WooCommerce) via webhooks. Its cloud-adjacent licensing and team features are roadmap items.

## Application Scope

Implemented:
- **Sync engine** (`src/sync`) — bi-directional job/device sync with a conflict resolver.
- **REST API** (`src/api`) — jobs, devices, and webhook receivers.
- **Auth** — token validation middleware (`jsonwebtoken`).
- **Config** — environment & feature flags.
- **Storefront webhooks** — Shopify and WooCommerce receivers.

## UI Screen & Feature Matrix

| Feature | Status |
|---|---|
| Job/device sync engine + conflict resolution | Implemented |
| REST API (jobs, devices) | Implemented |
| Shopify + WooCommerce webhooks | Implemented |
| Remote job submission from portals | Implemented (REST) |
| License sync / floating licenses | Planned |
| Team collaboration & templates | Planned |
| Backup & restore | Planned |
| ERP connector | Planned |
| GraphQL (Apollo) / BullMQ-queue / PostgreSQL backend | **Not implemented** — do not rely on these |

## IPC & FFI Integrations

- HTTP only (no gRPC, no native FFI).

### Core Languages & Runtime

<a href="https://nodejs.org">![Node.js](https://img.shields.io/badge/Node.js-5FA04E?style=for-the-badge&logo=node.js&logoColor=white)</a> <a href="https://pnpm.io">![pnpm](https://img.shields.io/badge/pnpm-F69220?style=for-the-badge&logo=pnpm&logoColor=white)</a> <a href="https://www.typescriptlang.org">![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)</a>

### Frameworks

<a href="https://expressjs.com">![Express](https://img.shields.io/badge/Express-000000?style=for-the-badge&logo=express&logoColor=white)</a>

### Tools

<a href="https://nx.dev">![Nx](https://img.shields.io/badge/Nx-ACB6C2?style=for-the-badge&logo=nx&logoColor=white)</a>

## Directory Structure

```
titan-cloudsync/
├── src/
│   ├── api/            # jobs, devices, webhook route handlers
│   ├── auth/           # token validation middleware
│   ├── config/         # environment & feature flags
│   ├── sync/           # sync engine — conflict resolution, delta sync
│   └── webhooks/       # Shopify, WooCommerce receivers
├── package.json
└── project.json
```

## Local Development Scripts

```bash
pnpm --filter @titan/titan-cloudsync start   # tsx src/index.ts
pnpm --filter @titan/titan-cloudsync build   # tsc
pnpm --filter @titan/titan-cloudsync test    # jest
```

## Dependency Boundaries

- Manifests: `@titan/common`, `@titan/database`, `@titan/networking`, `express`, `cors`, `jsonwebtoken`.