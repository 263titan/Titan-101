# Titan Framework

> Shared application framework: graphics engine, document model, plugin API, and script engine.

## Overview

`libs/framework` (`@titan/framework`) is the shared framework layer used by Titan client applications. It provides the in-app rendering engine, the Titan document model, a plugin manager, and a script engine.

## Package Purpose

| Module | Purpose |
|---|---|
| `graphics/gfx-engine.ts` | Abstraction over the on-screen graphics engine used by design surfaces. |
| `document/titan-document.ts` | The Titan document model (artwork/layers/objects persistence contract). |
| `plugins/plugin-manager.ts` | Plugin registration, discovery, and lifecycle hooks. |
| `scripting/script-engine.ts` | In-app script execution surface (feeds workflow/macro automation). |

## API Usage Examples

```ts
import { GfxEngine } from '@titan/framework';
import { TitanDocument } from '@titan/framework';
import { PluginManager } from '@titan/framework';
import { ScriptEngine } from '@titan/framework';
```

Consumers import named symbols from the barrel (`libs/framework/src/index.ts`).

## Consumer Map

- PlotSync / PrintSync (graphics + document)
- TitanDaemon `FrameworkService` (framework service integrated in 9-step startup)
- Script/plugin-driven workflow hosts (macro-engine roadmaps)

## Development

```bash
pnpm --filter @titan/framework build   # tsc
pnpm --filter @titan/framework test    # jest
```

## Status

Implemented. Deep per-module feature lists are defined by consumer requirements.