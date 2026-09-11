# Titan Shared App Utilities

> Shared non-package modules used by the Titan desktop application shells.

### Core Languages & Runtime

<a href="https://nodejs.org">![Node.js](https://img.shields.io/badge/Node.js-5FA04E?style=for-the-badge&logo=node.js&logoColor=white)</a> <a href="https://pnpm.io">![pnpm](https://img.shields.io/badge/pnpm-F69220?style=for-the-badge&logo=pnpm&logoColor=white)</a> <a href="https://www.typescriptlang.org">![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)</a>

### Tools

<a href="https://eslint.org">![ESLint](https://img.shields.io/badge/ESLint-4B32C3?style=for-the-badge&logo=eslint&logoColor=white)</a> <a href="https://jestjs.io">![Jest](https://img.shields.io/badge/Jest-C21325?style=for-the-badge&logo=jest&logoColor=white)</a>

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