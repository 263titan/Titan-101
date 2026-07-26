# Titan CloudSync™

> Cloud synchronization client, remote job submission gateway, and licensing backend.

## Overview

CloudSync is the background service that bridges local Titan installations with Titan's cloud infrastructure. It syncs jobs, device status, fonts, and licenses across workstations and provides web APIs for third-party integrations (ERP, e-commerce storefronts like Shopify and WooCommerce).

## Key Features

- **Project & Job Sync:** Bi-directional sync of jobs, presets, and device configs
- **Remote Job Submission:** Accept print/cut jobs from web portals or external APIs
- **License Sync:** Floating license management across networked workstations
- **Team Collaboration:** Share job queues and templates across team members
- **Backup & Restore:** Automatic encrypted backups of critical job data
- **Storefront Integration:** Webhook receivers for Shopify, WooCommerce order events
- **ERP Connector:** REST/GraphQL API for ERP system integration
- **Update Server Proxy:** Distributes update packages from the central updater service

## Tech Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js 20 + TypeScript |
| API | REST (Express) + GraphQL (Apollo) |
| Queue | BullMQ (Redis-backed) |
| Database | PostgreSQL (cloud) + SQLite (local cache) |
| Auth | OAuth2 + JWT (via `libs/networking`) |

## Directory Structure

```
titan-cloudsync/
├── src/
│   ├── api/            # REST & GraphQL route handlers
│   ├── sync/           # Sync engine — conflict resolution, delta sync
│   ├── webhooks/       # Storefront webhook handlers
│   ├── queue/          # BullMQ job processors
│   ├── auth/           # Token validation middleware
│   └── config/         # Environment & feature flags
├── package.json
└── project.json
```

## Development

```bash
pnpm --filter @titan/titan-cloudsync start
pnpm --filter @titan/titan-cloudsync build
pnpm --filter @titan/titan-cloudsync test

# Start with local PostgreSQL via Docker
docker compose -f ../../scripts/dev/docker-compose.dev.yml up -d
```

## Dependencies

- `libs/database` — ORM & migrations
- `libs/common` — Logging, utilities
- `libs/networking` — Auth helpers
- `services/synctrace` — Telemetry
