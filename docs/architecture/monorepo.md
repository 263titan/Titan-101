# Monorepo Architecture

Titan is a pnpm workspace containing applications, services, authorities, shared libraries, SDKs, tests, protocol definitions, and native engines. A single change can update a TypeScript contract, service implementation, desktop consumer, test, and engine binding atomically.

## Workspace layout

| Directory | Role |
|---|---|
| `apps/` | Desktop, mobile, and Node.js applications |
| `services/` | Service implementations and local daemons |
| `authorities/` | Validation and policy boundaries |
| `libs/` | Shared TypeScript packages imported with `workspace:*` |
| `sdk/` | Public SDK source and reference material |
| `engines/` | Native Rust and C++ engines |
| `proto/` | gRPC/protobuf contracts |
| `tests/` | Integration, E2E, and protected hardware tests |

`pnpm-workspace.yaml` defines the JavaScript/TypeScript workspace. Cargo manifests define native-engine workspaces independently.

## Package execution

Root scripts are the supported cross-workspace interface:

```bash
pnpm run build
pnpm run test
pnpm run lint
pnpm run typecheck
```

For a package, use its actual manifest name and script:

```bash
pnpm --filter @titan/launcher dev
pnpm --filter @titan/updater start
pnpm --filter @titan/titan-cloudsync test
```

Do not assume every package has every lifecycle script. Authorities and libraries can be consumed by tests or builds without publishing an individual command.

## Nx metadata

Project metadata and Nx packages remain in the repository, but Nx graph processing is currently incompatible with TypeScript 7's changed compiler API. Direct pnpm, Jest, ESLint, TypeScript, and Cargo commands are therefore the operational source of truth. Do not add new documentation that instructs contributors to use `pnpm nx affected`, `pnpm nx run-many`, or `pnpm nx graph` until that compatibility issue is resolved.

## Dependency rules

- Internal JavaScript/TypeScript dependencies use `workspace:*`.
- Cross-service contracts belong in `proto/` or an explicitly shared package, not in ad hoc relative imports.
- Native engines own their Cargo/C++ dependencies; Node bindings should expose a stable, narrow API.
- Generated output such as `dist/` is not a source-of-truth documentation location.
