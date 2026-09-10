# Tools: Scripts

> Small cross-platform repo helper scripts used by build/EAS hooks.

## Overview

`tools/scripts` holds operational helper scripts invoked from package.json or CI.

## Contents

| Script | Purpose |
|---|---|
| `eas-build-post-install.mjs` | EAS (Expo Application Services) build post-install hook. Bootstraps the pnpm workspace dependency tree into the Expo project directory before the native build. Called from `apps/titan-mobile-sync` via `pnpm eas-build-post-install`. |

## Usage

```bash
node tools/scripts/eas-build-post-install.mjs <workspaceRoot> <expoProjectDir>
```

## Status

Implemented.