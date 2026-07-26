# Titan MobileSync™ — Android

> Monitor production, approve jobs, and get push alerts — from anywhere.

## Overview

The Android companion app mirrors the iOS MobileSync feature set, connecting to Titan CloudSync for real-time production monitoring and remote job control.

## Key Features

Same feature set as the iOS app — see [`titan-mobilesync-ios`](../titan-mobilesync-ios/README.md).

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | React Native 0.74 |
| State | Zustand |
| Navigation | React Navigation 6 |
| Push Notifications | FCM via `@notifee/react-native` |
| API | REST + WebSocket via `libs/networking` |

## Development

```bash
# Android (requires Android Studio + emulator or device)
pnpm --filter @titan/titan-mobilesync-android start

# Run on emulator
pnpm nx run titan-mobilesync-android:run-android
```

## Dependencies

- `libs/networking`, `libs/common`
- `apps/titan-cloudsync` — Backend API (remote)
