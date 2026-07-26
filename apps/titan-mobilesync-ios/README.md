# Titan MobileSync™ — iOS

> Monitor production, approve jobs, and get push alerts — from anywhere.

## Overview

The iOS companion app connects to Titan CloudSync to give production operators real-time visibility and control from their iPhone or iPad. Operators receive push notifications on job completion, can view printer and cutter status, and approve or reroute queued jobs remotely.

## Key Features

- **Live Job Queue:** View and reorder the active print/cut queue
- **Push Notifications:** Alerts for job completion, errors, and device warnings
- **Device Status Dashboard:** Real-time ink levels, cutter status, error codes
- **Job Approval:** Approve or reject held jobs with one tap
- **Job Rerouting:** Redirect a queued job to a different device remotely
- **Production Reports:** Daily/weekly output summaries and ink cost snapshots
- **Multi-Site Support:** Switch between multiple production facilities

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | React Native 0.74 |
| State | Zustand |
| Navigation | React Navigation 6 |
| Push Notifications | APNs via `@notifee/react-native` |
| API | REST + WebSocket (live status) via `libs/networking` |
| Shared UI | Adapted components from `libs/ui` |

## Development

```bash
# iOS only (requires macOS + Xcode)
pnpm --filter @titan/titan-mobilesync-ios start

# Run on simulator
pnpm nx run titan-mobilesync-ios:run-ios --simulator="iPhone 15 Pro"
```

## Dependencies

- `libs/networking` — CloudSync API client
- `libs/common` — Shared types & utilities
- `apps/titan-cloudsync` — Backend API (remote)
