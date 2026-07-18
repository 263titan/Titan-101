# Titan Launcher™

> The entry point to the Titan Production Suite — account management, app hub, and single sign-on.

## Overview

Titan Launcher is the first application users install. It handles authentication (OAuth2/OIDC), license validation, software updates, and launches all other Titan apps. Think of it as the control centre and trusted gatekeeper for the entire suite.

## Responsibilities

- **Single Sign-On (SSO):** OAuth2 / OpenID Connect login shared across all Titan apps
- **License Management:** Validates Titan licenses against the Cert Authority service
- **App Hub:** Displays installed Titan apps with version info and update status
- **Software Updates:** Triggers `titan-updater` for delta patch downloads
- **User Profile Sync:** Syncs preferences and cloud credentials to CloudSync
- **System Health:** Shows device connection status via DeviceSync

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | Electron 30 |
| UI | React 18 + TypeScript |
| State | Zustand |
| Design System | `libs/ui` (Titan Design System) |
| IPC | Electron IPC + gRPC (to backend services) |
| Auth | OAuth2 PKCE via `libs/networking` |

## Directory Structure

```
titan-launcher/
├── src/
│   ├── main/          # Electron main process
│   ├── renderer/      # React UI (login, dashboard, app grid)
│   ├── preload/       # Electron preload scripts (context bridge)
│   └── shared/        # Types shared between main & renderer
├── assets/            # Icons, splash screens
├── package.json
├── tsconfig.json
└── project.json       # Nx project config
```

## Development

```bash
# Start in development mode
pnpm nx serve titan-launcher

# Build for production
pnpm nx build titan-launcher

# Run unit tests
pnpm nx test titan-launcher

# Package installer
pnpm nx package titan-launcher
```

## Environment Variables

| Variable | Description |
|---|---|
| `TITAN_AUTH_URL` | OAuth2 authorization server URL |
| `TITAN_CLIENT_ID` | OAuth2 client ID for this app |
| `TITAN_LICENSE_URL` | License validation endpoint |
| `TITAN_UPDATE_URL` | Auto-update server URL |

## Dependencies

- `libs/ui` — Design system components
- `libs/common` — Logging, utilities
- `libs/networking` — Auth and API clients
- `services/cert-authority` — License validation (via IPC/gRPC)
- `services/updater` — Update checks
