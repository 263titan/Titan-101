# Titan Shared App Utilities

> Shared non-package modules used by the Titan desktop application shells.

## ⚙️ Tech Stack

| Tool | Version |
|------|---------|
| Node.js | 22.14.0 |
| pnpm | 11.25.0 |
| TypeScript | ~5.8.3 |
| ESLint | ^10.x |
| Jest | ^30.x |

## Overview

`apps/shared` is a dependency-free folder (no `package.json`, no Nx project) of reusable app-shell pieces that sibling apps import directly:

- `app-template.js` — generates the branded HTML window content for each Titan desktop application (CSP-safe inline styles, feature list, phase/version branding). The base for legacy app shells.
- `grpc-client.ts` — small gRPC client bootstrap shared by shells that talk to Titan services.

## Application Scope

This is **not** a product. It exists to:

1. Keep identical window markup out of every Electron app's main process.
2. Provide a common gRPC client entry point consistent with `@titan/networking`.

## Dependency Boundaries

- No runtime dependencies. Content is generated as plain strings.
- Consumers: any Titan desktop/renderer shell (e.g. launcher-era app shells, admin/web/workflow shells).

## Development

```bash
# No build. Changes take effect immediately for consumers.
# Rebuild consumers after editing (electron-vite apps bundle it in).
```

## Status

Implemented. Docs note: treat as legacy scaffolding; new shells use the framework/UI libraries.