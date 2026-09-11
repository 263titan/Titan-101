# Titan FontSync™

> Font library browser with cloud sync, network activation, and license validation.

## Overview

FontSync is Titan's font management application. It maintains a curated font library, syncs it across workstations, detects missing fonts in incoming jobs, and works with the FontSrv service for network-wide activation and Font Authority license validation.

## Application Scope

Implemented:
- Font library browsing (React UI, Zustand state).
- Cloud sync of the font library.
- Missing-font detection/repair flows.
- License validation integration with `services/fontsrv` + `authorities/font-authority`.
- Network font serving backend (`services/fontsrv`).

## UI Screen & Feature Matrix

| Feature | Status |
|---|---|
| Font browser (preview/filter/tag) | Implemented |
| Cloud sync | Implemented |
| Missing font repair / substitution | Implemented (flow via fontsrv) |
| Network activation | Implemented (via fontsrv) |
| Font packaging with job export | Planned |

### Core Languages & Runtime

<a href="https://nodejs.org">![Node.js](https://img.shields.io/badge/Node.js-5FA04E?style=for-the-badge&logo=node.js&logoColor=white)</a> <a href="https://pnpm.io">![pnpm](https://img.shields.io/badge/pnpm-F69220?style=for-the-badge&logo=pnpm&logoColor=white)</a> <a href="https://www.typescriptlang.org">![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)</a>

### Frameworks & Desktop

<a href="https://electronjs.org">![Electron](https://img.shields.io/badge/Electron-47848F?style=for-the-badge&logo=electron&logoColor=white)</a> <a href="https://react.dev">![React](https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)</a>

### Tools

<a href="https://nx.dev">![Nx](https://img.shields.io/badge/Nx-ACB6C2?style=for-the-badge&logo=nx&logoColor=white)</a>

## Local Development Scripts

```bash
pnpm --filter @titan/titan-fontsync dev
pnpm --filter @titan/titan-fontsync build
# See package.json for the canonical local commands.
```

## Dependency Boundaries

- Depends on `@titan/ui`, `@titan/common`, `@titan/networking`, React, Zustand; backends: `services/fontsrv`, `authorities/font-authority`.