# Common Library (`libs/common`)

> Shared utilities, type definitions, logging interfaces, and helpers.

## ⚙️ Tech Stack

| Tool | Version |
|------|---------|
| Node.js | 22.14.0 |
| pnpm | 11.25.0 |
| TypeScript | ~5.8.3 |
| Nx | 23.1.1 |
| ESLint | ^10.x |
| Jest | ^30.x |

## Overview

`libs/common` is the lowest-level shared library in the Titan monorepo. It has no dependencies on other `libs/` packages and provides the building blocks every other package can import safely.

## Contents

### Logging

```ts
import { logger } from '@titan/common/logging';

logger.info('Job submitted', { jobId, deviceId });
logger.error('RIP failed', { error, jobId });
```

The logger forwards to SyncTrace in production and to the console in development.

### Types

```ts
import type { Job, Device, ColorProfile, FontInfo } from '@titan/common/types';
```

### Utilities

```ts
import { generateId, formatBytes, clamp, sleep, retry } from '@titan/common/utils';
import { EventEmitter } from '@titan/common/events';
import { Result, Ok, Err } from '@titan/common/result'; // Railway-oriented result type
```

### Constants

```ts
import { TITAN_VERSION, SUPPORTED_FILE_FORMATS, MAX_JOB_SIZE_BYTES } from '@titan/common/constants';
```

## Development

```bash
pnpm nx build libs-common
pnpm nx test libs-common
```
