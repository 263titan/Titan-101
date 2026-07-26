# Development Status and Tooling Constraints

This page records the verified development state of the repository. It is not a product roadmap or release promise; source code, package manifests, lockfiles, and CI configuration remain authoritative.

## Verified software validation

The complete configured software Jest run has been verified with:

```bash
pnpm run test
```

It executes 19 suites and 324 tests. The run includes the `tests/integration` Jest project and excludes the protected hardware-lab project. The targeted hardware command requires `TITAN_LAB=true`.

## Dependency posture

Direct workspace dependencies were refreshed to their current published releases. Verify the resolved state locally:

```bash
pnpm outdated --recursive --format json
pnpm peers check
```

`pnpm outdated` is currently empty. `pnpm peers check` can still report peer-range warnings because the latest releases of several upstream packages have not yet declared compatibility with the workspace's current releases:

| Installed current release | Upstream package with narrower declared peer range |
|---|---|
| TypeScript 7 | `typescript-eslint` 8.x and transitive `ts-jest` 29.x |
| Vite 8 | `electron-vite` 5.x |
| Storybook 10 | Storybook packages whose last published addon release is 8.6.x |

These warnings must not be "fixed" by downgrading direct dependencies. Reassess them when an upstream current release expands its declared peer range.

## TypeScript validation

`pnpm run typecheck` uses `scripts/typecheck.mjs` to validate each workspace TypeScript configuration. It deliberately returns non-zero for real diagnostics. Existing errors remain, with the highest concentration in `apps/titan-printsync`; they include strict nullability, stale Electron/Vite typings, and inconsistent UI state types.

The command is retained as an honest quality gate. Do not suppress it with relaxed strictness or blanket error ignores.

## Nx compatibility

The repository still contains Nx project metadata, but current Nx graph processing calls a TypeScript compiler API that changed in TypeScript 7. Root build, test, lint, and typecheck commands therefore use direct package tools rather than relying on Nx task graph execution. `pnpm run graph` is not a supported validation path until Nx publishes TypeScript 7-compatible graph support.

## Documentation rules

- Document only package scripts that exist in the relevant `package.json`.
- Use `pnpm --filter <package-name> <script>` for package commands.
- Treat hardware, E2E, cloud, signing, distribution, and mobile deployment steps as environment-dependent unless the source contains a reproducible local command.
- Keep historical releases in `CHANGELOG.md` unchanged; record current operational facts here instead.
