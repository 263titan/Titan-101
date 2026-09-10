# Titan Production Suite

Titan is a pnpm workspace for large-format print, cutting, color, production, and device-management software. The repository contains Electron and React applications, Node.js services, TypeScript libraries, Rust/C++ engines, SDKs, protocol definitions, and integration tests.

> **Repository status:** the source tree and workspace manifests are the authoritative description of Titan. The software Jest suite currently passes 19 suites / 324 tests. Hardware tests are deliberately opt-in. Strict TypeScript validation still reports known application-level diagnostics, primarily in PrintSync; see [Development status](docs/development-status.md).

## What is in this repository

| Area | Contents |
|---|---|
| `apps/` | Electron, React Native, and Node.js product applications such as PrintSync, PlotSync, Launcher, CloudSync, and MobileSync |
| `services/` | TypeScript services for device sync, workflows, update delivery, telemetry, color, production intelligence, and daemon IPC |
| `authorities/` | Policy and validation authorities for appearance, certificates, drivers, fonts, geometry, and imports |
| `libs/` | Shared common, database, networking, framework, UI, and certification libraries |
| `engines/` | Rust and C++ computational engines and engine bindings |
| `sdk/` | JavaScript/TypeScript and C++ SDKs |
| `proto/` | Protobuf contracts used by service integrations |
| `tests/` | Integration, end-to-end, and hardware-lab tests |
| `docs/` | Architecture decisions, API references, guides, and operational documentation |

## Toolchain

Use the versions pinned or resolved by the workspace, rather than copying version numbers from this page:

```bash
corepack enable
pnpm install --frozen-lockfile
```

The workspace currently uses pnpm, TypeScript, Jest, ESLint, Electron/electron-vite, Rust, and Cargo. Check actual resolved direct dependencies with:

```bash
pnpm outdated --recursive --format json
pnpm peers check
```

`pnpm outdated` is clean after the dependency refresh. Some current packages declare peer ranges that have not yet caught up with TypeScript 7, Vite 8, and Storybook 10; these are upstream metadata constraints, not a reason to downgrade the workspace. Details are recorded in [Development status](docs/development-status.md).

## Common commands

Run commands from the repository root.

```bash
# Build every workspace package that declares a build script
pnpm run build

# Run the complete software Jest suite (hardware tests excluded)
pnpm run test

# Run the cross-service integration suite only
pnpm run test:integration

# Run hardware tests on a configured lab machine only
$env:TITAN_LAB = 'true'; pnpm run test:hardware

# Lint the repository
pnpm run lint

# Run strict project TypeScript validation
pnpm run typecheck

# Test Rust workspace members
cargo test --workspace
```

On macOS/Linux, set the hardware flag as `TITAN_LAB=true pnpm run test:hardware`.

### Run one workspace package

Use its manifest name and an available package script:

```bash
pnpm --filter @titan/titan-printsync dev
pnpm --filter @titan/launcher dev
pnpm --filter @titan/updater start
pnpm --filter @titan/titan-cloudsync test
```

Not every workspace package has a `start`, `build`, or `test` script. Inspect its local `package.json` before invoking a package-specific command.

## Testing boundaries

- `pnpm run test` runs the configured software Jest projects, including `tests/integration`.
- `pnpm run test:hardware` is blocked unless `TITAN_LAB=true` is set. It must only run against the dedicated hardware lab.
- E2E tooling is located in `tests/e2e`; it requires a provisioned app stack and any required local binaries.
- Rust engines are validated separately with Cargo.

See [Testing guide](docs/guides/testing.md) for the exact commands and limitations.

## Documentation

- [Architecture](docs/architecture/README.md)
- [Full repository audit (2026-09)](docs/architecture/full-repo-audit-2026-09.md)
- [API and SDK references](docs/api/README.md)
- [Contributor guide](CONTRIBUTING.md)
- [Security policy](SECURITY.md)
- [Development status and known constraints](docs/development-status.md)
- [Architecture decisions](docs/adr/)

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) before submitting changes. In particular, do not document an unverified command or feature as available: package manifests, project configuration, and source code take precedence.

## License

No license file is currently present at the repository root. Confirm licensing terms with the repository owner before distributing Titan or its SDKs.
