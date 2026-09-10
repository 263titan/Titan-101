# ERP Bridge (scaffold)

> Supply-chain integration scaffold — simulated ink telemetry drafting purchase orders.

## Overview

`services/erp-bridge` is an unimplemented service scaffold. It contains a single `src/main.ts` demonstrating the intended design: consume machine ink-level telemetry and auto-draft purchase orders when consumables run low.

## Service Responsibility

- **Planned:** receive ink/media consumption telemetry from Titan and emit draft purchase orders to an ERP system.
- **Implemented (simulation):** an in-process `ERPBridgeService` with hard-coded CMYK ink levels, a `simulateTelemetry()` decrement, a low-ink threshold (20%) that drafts a `PO-<ts>` order, and a `setInterval` that simulates CYAN usage every 15s.

## Transport Protocols & Interfaces

- **None yet.** No gRPC server is started. `start()` only logs and simulates.
- A comment in source marks the target integration: connect to `titandaemon`'s gRPC telemetry stream and listen for updates.

## Data Storage & State Management

- In-memory only (`inkLevels`, `pendingOrders`).

## Environment Configuration

- None.

## Health Check & Docker Deployments

- No server or health endpoint. Dev-only harness.

## Status

**Planned.** When implemented, replace the mock with a real child of `ERPBridgeService` wired to `@titan/networking` telemetry streams and a real ERP adapter; keep algorithmic behavior (threshold → draft order) behind tests.

## Development

```bash
# No package.json yet — run the scaffold with tsx from the workspace root:
npx tsx services/erp-bridge/src/main.ts
```