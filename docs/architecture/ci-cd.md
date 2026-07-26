# CI/CD Architecture

CI must execute the same supported commands a contributor can run locally. The repository does not currently support an Nx-affected execution path with TypeScript 7, so workflows should not claim affected-only Nx validation.

## Baseline software pipeline

```text
Install locked dependencies
        ↓
Lint source
        ↓
Run configured software Jest projects
        ↓
Run strict TypeScript validation and report diagnostics
        ↓
Run Rust formatting, tests, and clippy where native engines changed
        ↓
Build packages that expose a build script
        ↓
Package/sign only from an approved release environment
```

## Commands

```bash
pnpm install --frozen-lockfile
pnpm run lint
pnpm run test
pnpm run typecheck
pnpm run build
cargo test --workspace
cargo fmt --check
cargo clippy --workspace -- -D warnings
```

Use `pnpm run test:integration` for an explicitly separated integration job. Do not run `pnpm run test:hardware` in ordinary CI; the command is protected by `TITAN_LAB=true` and belongs only to the hardware-lab pipeline.

## Release-only work

Desktop packaging, signing, notarization, cloud deployment, and hardware certification require environment-specific credentials and infrastructure. They must be represented by explicit, reviewed workflow configuration before being described as automated release steps.

## Supply-chain checks

```bash
pnpm install --frozen-lockfile
pnpm outdated --recursive --format json
pnpm audit
```

`pnpm outdated` should remain empty for direct dependencies. Peer-range warnings must be reviewed against upstream release metadata; see [Development status](../development-status.md).
