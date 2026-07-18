# Integration Tests

## Overview

Integration tests verify that Titan services work correctly together. They use [testcontainers](https://testcontainers.com/) to spin up real PostgreSQL and Redis instances for database and queue tests.

## Test Suites

### Service Integration
- `titanflow.test.ts` — Job submission → routing → DeviceSync RPC verification
- `import-authority.test.ts` — Malicious PDF detection, valid PDF pass-through
- `colorvision.test.ts` — ICC profile application, Delta-E accuracy verification
- `devicesync.test.ts` — Mock device driver loading, job streaming, status polling

### Database Integration
- `jobs-repository.test.ts` — CRUD operations on jobs schema
- `migrations.test.ts` — Migration forward and rollback correctness

### API Integration
- `cloudsync-api.test.ts` — REST endpoint coverage for CloudSync
- `titanflow-grpc.test.ts` — gRPC API coverage for TitanFlow

## Running

```bash
# Requires Docker
pnpm nx run tests-integration:test

# Run a specific suite
pnpm nx run tests-integration:test -- --testPathPattern=titanflow
```
