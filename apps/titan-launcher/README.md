# Titan Launcher™

> The entry point to the Titan Production Suite — account management, app hub, and single sign-on.

## Overview

Titan Launcher is the first application users install. It is an **Electron** desktop app (electron-vite) that handles authentication (OAuth2/OIDC), license validation, app launching, and software updates for the rest of the suite.

## UI Screens & Features

- **LoginScreen** — OAuth2/OIDC sign-in via `AuthClient` (`@titan/networking`), with `import.meta.env`-driven dev bypass (`TITAN_DEV_MODE=1`).
- **DashboardScreen** — app hub; launches installed Titan apps as children.
- **ScreeningPanel** — system screening/readiness checks.

## Core Responsibilities

- **SSO** — OAuth2/OIDC via `titan://` deep-link callback redirect (`TITAN_AUTH_URL` / `TITAN_TOKEN_URL` env-overridable).
- **Credential storage** — secure keychain via `keytar`.
- **Daemon IPC** — communicates with `services/titandaemon`.
- **Auto-update** — `electron-updater`-based; `titan://` custom protocol registration.
- **App launching** — spawns Titan apps as child processes with logging + process handling.

## Local Development

```bash
pnpm --filter titan-launcher dev     # electron-vite via scripts/launcher-dev.mjs
pnpm --filter titan-launcher build
pnpm --filter titan-launcher test
```

## Dependency Boundaries

- **Main:** `@titan/networking`, `@titan/common`, `keytar`, `electron-updater`.
- **Renderer:** `react`, `@titan/ui`, `zustand`, `framer-motion`, `lucide-react`.
- **Do not** rely on `node-windows`/`node-linux` — there is no native OS service wrapping in this package.