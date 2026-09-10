# Cert-Srv — License Certificate Authority

> gRPC license authority issuing, validating, revoking, and seat-managing JWT licenses.

## Overview

`services/cert-srv` (`@titan/cert-srv`) is a Node.js gRPC service implementing the `titan.cert.v1.CertAuthority` contract ([`proto/cert_srv.proto`](../../proto/cert_srv.proto)). It issues Titan licenses as signed JWT bearer tokens, tracks revocation, and records an audit ledger.

## Service Responsibility

- **License lifecycle** — issue, validate, revoke, and release seats.
- **Trust anchor** — exposes the signing public key for client-side verification.
- **Anti-tamper** — licenses bind a machine fingerprint claim; revoked tokens are rejected even if cryptographically valid.
- **Audit** — all lifecycle events are appended to a persistent audit ledger.

## Transport Protocols & Interfaces

- **Protocol:** gRPC (grpc-js), unary RPCs.
- **Port:** `CERT_SRV` 50061 (default; `libs/common` service-port constants).
- **RPCs:** `IssueLicense`, `ValidateLicense`, `ReleaseSeat`, `RevokeLicense`, `GetPublicKey`.
- **Contract:** [`proto/cert_srv.proto`](../../proto/cert_srv.proto) — generated client via `pnpm run codegen:proto`.

## Data Storage & State Management

- **SQLite** via `better-sqlite3` in `${CERT_AUTHORITY_DATA_DIR}` (license table: id, token, status, issued/expiry, revocation).
- **In-memory revocation set** loaded at startup from the DB.
- **Audit ledger** — append-only event records for security review.

## Environment Configuration

| Variable | Purpose | Default |
|---|---|---|
| `CERT_AUTHORITY_DATA_DIR` | Directory for the SQLite store | unset (service-local default) |

## Health Check & Docker Deployments

- Graceful shutdown on `SIGTERM`/`SIGINT` (`server.stop()`), plus uncaughtException/unhandledRejection handlers.
- Runs standalone from the workspace or alongside `@titan/titandaemon` (see `pnpm run start:all`).

## Development

```bash
pnpm --filter @titan/cert-srv start    # tsx src/index.ts
pnpm --filter @titan/cert-srv build    # tsc
pnpm --filter @titan/cert-srv test     # jest
```

## Security Notes

- Keep `CERT_AUTHORITY_DATA_DIR` on a protected volume — it holds the signing key material.
- Do not log license tokens or private keys.