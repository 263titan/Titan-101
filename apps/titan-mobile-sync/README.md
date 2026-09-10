# Titan Mobile Sync (Expo prototype)

> Expo (React Native) prototype — AR/marquee camera scanning for the Titan field.

## Overview

`apps/titan-mobile-sync` (`titan-mobile-sync`) is the Expo repack of the mobile client. It is an experimental React Native prototype focused on camera-based scanning/AR capture (marquee-style detection) with SVG vector overlay rendering.

## Application Scope

- Expo SDK 56 application (React Native 0.85).
- Camera/scan capture prototype (AR marquee UX).
- `react-native-svg` for on-canvas vector rendering.
- Built/published via EAS; uses the workspace EAS post-install hook.

## UI Screen & Feature Matrix

| Screen / Feature | Status |
|---|---|
| Expo shell + splash + status bar | Implemented |
| Camera/scan capture (AR marquee) | Implemented (prototype) |
| SVG vector overlay | Implemented |
| Backend sync (jobs/devices) | Planned — not wired in this app |

## Local Development Scripts

```bash
# EAS build post-install hook (bootstrap workspace deps for Expo)
pnpm eas-build-post-install

# Typical Expo workflows (npx expo start / run:android / run:ios)
```

## Dependency Boundaries

- Depends on Expo runtimes, `@expo/vector-icons`, `react-native-svg` (+ transformer), `react-native-web`.
- Shares mobile logic with `@titan/mobilesync-shared`.