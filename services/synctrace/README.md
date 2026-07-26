# SyncTrace™

> Unified logging, diagnostics, and telemetry service.

## Overview

SyncTrace is Titan's centralized observability service. Every app and service in the suite logs through SyncTrace, which aggregates logs, metrics, crash reports, and audit trails — both locally (for compliance) and optionally to the cloud (for support and analytics).

## Key Features

- **Structured Logging:** JSON log ingestion from all Titan components
- **Real-Time Log Streaming:** Live tail via WebSocket for support dashboards
- **Crash Reporting:** Automatic stack trace capture and symbolication
- **Performance Metrics:** Operation timing, queue depths, throughput counters
- **Audit Trail:** Tamper-evident log of user actions and job events
- **Log Rotation:** Automatic archival and compression of old log files
- **Cloud Upload:** Optional secure upload of diagnostic bundles for Titan Support
- **Alert Rules:** Trigger alerts (push notification / email) on error patterns

## Tech Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js 20 + TypeScript |
| Log Storage | SQLite (local) / ClickHouse (cloud) |
| Streaming | WebSocket server |
| Metrics | OpenTelemetry SDK |
| Compression | `zstd` |

## Development

```bash
pnpm --filter @titan/synctrace dev
pnpm --filter @titan/synctrace test
```
