# @titan/device-profiles

Workspace-level hardware profile registry for Titan printers and cutters.

## Overview

Device-profiles provides the shared TypeScript shape and in-memory registry for printer/cutter capability profiles. It is a lookup helper for device-facing code; discovery, drivers, persistence, transport, and native bindings live elsewhere.

## Technical Scope & Responsibility Boundary

- Owns the in-memory registry shape for printer and cutter hardware profiles.
- Provides lookup helpers used by device-facing services and apps.
- Does not own USB discovery, drivers, job spooling, persistence, gRPC transport, or native engine bindings.

## Implemented vs. Planned Feature Matrix

| Feature | Status | Notes |
|---|---|---|
| In-memory profile registry | Implemented | Keyed by model name with `profileId` fallback. |
| Profile lookup and support checks | Implemented | `getProfile`, `isSupported`, `listModels`. |
| Capabilities summary | Implemented | `getCapabilities` returns bed, baud-rate, protocol, ARMS, cut/print, speed, pressure, and tooling limits. |
| USB auto-detection | Planned | Belongs with discovery/drivers, not this registry. |
| Persistent profile storage | Planned | No database or file-backed store yet. |
| gRPC profile service | Planned | No service transport is implemented here. |

## Public API

Source: `services/device-profiles/src/index.ts`.

- `ExtendedProfile`
- `PrinterProfile`
- `CutterProfile`
- `registerProfile(profile: ExtendedProfile): void`
- `getProfile(model: string): ExtendedProfile | undefined`
- `isSupported(model: string): boolean`
- `listModels(): string[]`
- `getCapabilities(model: string): Record<string, unknown> | undefined`

No FFI exports or gRPC protocols are implemented by this package.

## Local Development/Test/Build Commands

```bash
pnpm --filter @titan/device-profiles build
pnpm --filter @titan/device-profiles test
pnpm nx run device-profiles:lint
```
