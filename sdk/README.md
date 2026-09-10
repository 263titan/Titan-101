# Titan SDKs

> Public developer SDKs for building drivers, integrations, and extensions for Titan.

## Overview

`/sdk` contains the public SDK packages distributed to partners and developers:

| Package | Description | Docs |
|---|---|---|
| [`/sdk/cpp`](cpp/README.md) | C++ Device SDK — header-only `titan_device_sdk.h` for hardware partners (drivers, certified devices). | [API reference](../../docs/api/sdk-cpp.md) |
| [`/sdk/js`](js/README.md) | JS/TS SDK (`@titan/sdk`) — typed client for Titan services, published to npm. | [API reference](../../docs/api/sdk-js.md) |

Root-level `/sdk/src/index.ts` is the monorepo-internal barrel used during development of the JS SDK.

## Package Purpose

- **Partners:** build certified devices, drivers, and integrations without accessing Titan internals.
- **Consumers:** type-safe programmatic control of Titan services from external tooling.
- The C++ and JS packages are independent; the JS SDK ships independently from the C++ SDK.

## API Usage Examples

```js
// JS SDK (published as @titan/sdk)
import { TitanClient } from '@titan/sdk';
// C++ SDK
#include <titan_device_sdk.h>
```

See [`docs/api/sdk-js.md`](../../docs/api/sdk-js.md) and [`docs/api/sdk-cpp.md`](../../docs/api/sdk-cpp.md) for usage details.

## Distribution

- JS SDK: tsc build + npm publish (`sdk/js/package.json`).
- C++ SDK: header distribution via repository/artifact plan.

## Development

```bash
pnpm --filter @titan/sdk build          # JS SDK tsc build
pnpm --filter @titan/sdk typecheck      # tsc --noEmit
```

## Status

Implemented and documented. Publication pipeline (registry/releases) is a roadmap item.