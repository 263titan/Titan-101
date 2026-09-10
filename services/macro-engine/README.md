# Macro Engine

> In-process macro recording/playback scaffolding for workflow automation.

## Overview

`services/macro-engine` (`@titan/macro-engine`) is a minimal TypeScript package exposing a `MacroRecorder` class. It records ordered action streams (e.g. `IMPORT_FILE` → `ADD_REGISTRATION_MARKS` → `SEND_TO_RIP`) with timestamps, and can play them back locally. It is the seed of workflow macro automation, not a deployed service.

## Service Responsibility

- **Implemented:** record a named sequence of `MacroAction`s and retrieve the saved macro.
- **Planned:** persist macro libraries, drive TitanFlow pipeline steps, and expose a gRPC/HTTP surface.

## Public API

- `MacroRecorder.startRecording(name)` — begin a recording session (throws if already recording).
- `MacroRecorder.recordAction(type, payload)` — append a timestamped action (ignored while not recording).
- `MacroRecorder.stopRecording()` — return `{ name, actions }` snapshot.
- `startMacroEngine()` — demo entry that records an illustrative "import_and_rip" macro.

## Transport Protocols & Interfaces

- **None.** Library entry point only; `startMacroEngine()` runs a dummy simulation when executed directly.

## Data Storage & State Management

- In-memory (`MacroAction[]`). No persistence.

## Development

```bash
pnpm --filter @titan/macro-engine build   # nx macro-engine:build
pnpm --filter @titan/macro-engine start   # node dist/services/macro-engine/index.js (demo)
pnpm --filter @titan/macro-engine lint
```

## Status

Partial — prototyping the API shape. Consumers and transport are roadmap items (see [`docs/TODOS.md`](../../docs/TODOS.md)).