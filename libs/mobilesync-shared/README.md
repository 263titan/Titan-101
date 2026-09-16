# MobileSync Shared

> Shared screens, store, API client, and notification service for all MobileSync clients.

## Overview

`libs/mobilesync-shared` (`@titan/mobilesync-shared`) is the shared feature layer for Titan mobile/monitoring clients. It contains the four monitoring screens, the Zustand store, the Titan gRPC API client, and a platform-agnostic notification service.

## Package Purpose

| Exported symbol | Purpose |
|---|---|
| `TitanApiClient` | gRPC client surface for job/device data (`@titan/networking`). |
| `useMobileSyncStore` / `MobileSyncState` | Zustand shared state (jobs, devices, reports). |
| `createNotificationService` | Platform-agnostic push/notification plumbing (`NotificationPayload`, `NotificationHandler`). |
| `JobQueueScreen`, `JobDetailScreen`, `DeviceStatusScreen`, `ProductionReportScreen` | Shared React Native screens. |
| `AppNavigator` | React Navigation stack/bottom-tab navigator wiring the screens. |

## API Usage Examples

```ts
import { AppNavigator, TitanApiClient } from '@titan/mobilesync-shared';

const api = new TitanApiClient(host, port);       // gRPC via @titan/networking
// <NavigationContainer>{<AppNavigator/>}</NavigationContainer>
```

## Consumer Map

- `apps/titan-mobile-sync` (Expo prototype)
- (Removed 2026-09-16, audit cleanup: `titan-mobilesync` desktop shell + `titan-mobilesync-ios` / `-android` RN bootstraps were deleted as unbuildable stubs with no CI/release wiring.)

## Development

```bash
# Type-level dependency of consumers; no build/test scripts declared.
pnpm --filter @titan/mobilesync-shared build   # consumed via tsconfig paths
```

## Status

Implemented. Platform push providers (APNs/FCM) are TODO — see [`docs/TODOS.md`](../../docs/TODOS.md).