# Tools: protoc

> Vendored precompiled `protobuf-compiler` (`protoc`) distribution for workspace codegen.

## Overview

`tools/protoc` vendors Google's precompiled `protoc` binary and its `include/` well-known types. It is used by contract generation flows for the protobuf files in [`/proto`](../../proto).

## Contents

- `bin/protoc` — precompiled Protocol Buffers compiler (v3.x).
- `include/` — well-known type definitions (needed for `import "google/protobuf/*.proto"`).
- `readme.txt` — vendored upstream README (Google, 2008).

## Usage

```bash
# Either add bin/ to PATH, or invoke directly:
tools/protoc/bin/protoc.exe --version

# Normal repo flow (uses the workspace devDependencies, not this binary):
pnpm run codegen:proto
```

## Notes

- This is an offline vendored copy retained for hermetic builds.
- Keep `include/` alongside the binary (well-known types).
- Upstream: https://github.com/protocolbuffers/protobuf

## Status

Vendored. Simplification to the npm `protobufjs`/`ts-proto` codegen path is tracked in [`docs/TODOS.md`](../../docs/TODOS.md).