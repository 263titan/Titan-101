# Update Server

> Central release/update distribution server.

## Overview

`services/updater` is the backend that serves update manifests and artifacts to Titan update clients. It is the HTTP service counterpart to `apps/titan-updater` and exposes REST API endpoints.

## Service Responsibility

- **Serves update manifests** and **artifacts** over REST.
- **Channels** — beta/stable/canary channel awareness.
- **Staged rollout** — supports staged rollout/percentage rollout.

## Transport Protocols & Interfaces

- **Protocol:** REST/HTTP **(Express)**. Consumed by `apps/titan-updater` (own update client).
- **Port:** from `@titan/common` (UPDATER) service ports.

## Data Storage & State Management

- Manifest/artifact storage in-memory/filesystem; no DB.

## Environment Configuration

| Variable | Purpose | Default |
|---|---|---|
| Port | REST listener | from `@titan/common` |

## Health Check & Docker Deployments

- Graceful shutdown + uncaught-exception handlers.

## Development

```bash
pnpm --filter @titan/update-server start
pnpm --filter @titan/update-server test
# See package.json for the canonical local commands.
```

## Status

Implemented: REST manifest/served update feed. Direction/orientation of future work (automated update/diffing, signing via Cert Authority, delta binary diffing) is roadmap — details under [`docs/TODOS.md`](../../docs/TODOS.md). Not currently hosted on S3/CDN; no bsdiff-based deltas yet.