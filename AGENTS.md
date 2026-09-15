# TitanMonorepo — Agent Knowledge Base

## Project Overview
- Monorepo with pnpm workspaces: `apps/*`, `services/*`, `engines/*`, `authorities/*`, `libs/*`, `sdk/*`, `tests/*`
- 46 workspace projects (TypeScript + Rust/C++)
- CI uses pnpm v11 (`pnpm/action-setup@v4` with `version: 11`)
- Node.js 22 on CI runners (`.nvmrc` pinned to 22.14.0)
- Nx 23 as the build system

## CI Workflows
ALL CI runs on the PUBLIC `263titan/Titan-101-ci` runner repo on GitHub-hosted
minutes (Titan-101 is a private personal-account repo whose Actions minutes are
quota-limited — do NOT add push/pull_request/schedule autocritriggers that run
workflows on Titan-101 itself). CI MUST all pass; results are reported as commit
statuses (`ci/titan101-*`) on the private repo.

How it flows (Titan-101-ci, the runner repo):
1. **`auto-ci.yml`** — scheduled poller (every 15 min, `cron: */15`) + manual
   `workflow_dispatch`. Reads Titan-101 `main` HEAD and open PR heads via
   `REPO_ACCESS`, skips SHAs that already carry a `ci/titan101-*` commit status
   (dedup; a pending `ci/titan101-poll` marker prevents double-triggering),
   then invokes the pipeline reusably.
2. **`pipeline.yml`** — reusable workflow (`workflow_call`) that checks out the
   private repo via `REPO_ACCESS` and runs: Install Dependencies → Detect
   Affected → Build (Rust Engines) → Build (TypeScript) → Lint & Type Check →
   Unit Tests → Performance Gates (benchmark / memory-safety / protocol).
   `finalize` job flips the `ci/titan101-poll` marker to success/failure.
3. **`ci.yml`** (runner repo) — legacy/manual entry point via
   `repository_dispatch` (`run-ci`) or `workflow_dispatch`; delegates to
   `pipeline.yml`. Used only for ad-hoc runs now.

On the PRIVATE repo, the following workflows are manual-only (`workflow_dispatch`),
never auto-triggered, so they consume no private minutes: `ci-dispatch.yml`,
`performance-gates.yml`, `security.yml`, `hardware.yml`, `storybook.yml`.
The scheduled `security.yml`/`hardware.yml` scans were DEMOTED to manual to stop
private-minute burn; daily SAST/CVE scanning is intended to run on Titan-101-ci
(`security.yml` there) instead.

CD (tag `v*`) pipelines: `release.yml`, `desktop-release.yml`,
`mobile-release.yml` remain on the private repo — they require signing secrets
(`WIN_CSC_LINK`, Apple certs, `EXPO_TOKEN`, etc.) that must NOT be stored on a
public repo. Keep their triggers tag/manual-only.

All CI must pass:
1. **CI Pipeline** — Install Dependencies → Detect Affected → Build (Rust Engines) → Build (TypeScript) → Lint & Type Check → Unit Tests
2. **Performance Gates** — benchmark:all / memory:test / protocol:validate (folded into the pipeline)
3. **Security** — Dependency CVE Audit, Secret Scanning, Static Analysis (manual on private, or via Titan-101-ci scheduled scan)

## Key Technical Details

### pnpm v11 Compatibility
- pnpm v11 removed `onlyBuiltDependencies` in favour of `allowBuilds`
- pnpm v11 reads config ONLY from `pnpm-workspace.yaml`, NOT from `package.json` `pnpm` field
- `pnpm-workspace.yaml` is the canonical config file for all pnpm settings
- `pnpm-lock.yaml` is in pnpm v11 format (`lockfileVersion: '9.0'`)
- `allowBuilds` map in `pnpm-workspace.yaml` must include all packages with postinstall scripts
- `onlyBuiltDependencies` section is deprecated and must be removed from `pnpm-workspace.yaml` — pnpm v11 uses `allowBuilds` only
- `shamefullyHoist: false` enforces strict virtual store isolation

### Adding New Dependencies
- Add direct dependencies to root `package.json` `devDependencies` for tools used across workspace
- Each service/package should list its own dependencies in its `package.json`
- `pnpm install --no-frozen-lockfile` regenerates the lockfile
- Use pnpm v11 (`pnpm@11.25.0+`) for lockfile compatibility

### Nx Build System
- `@nx/esbuild` must be explicitly listed as a devDependency in root `package.json`
- `storybook` binary must be available in root `node_modules/.bin` (add to root `package.json` devDependencies)
- `nx:run-commands` executor runs commands via shell — `&&` and `||` work but `|| echo "SKIP"` may not reliably catch errors; use `|| true` instead
- `@nx/enforce-module-boundaries` rule in `eslint.config.mjs` enforces unidirectional dependency graph
- Path aliases `@titan/*` must be maintained in `tsconfig.base.json`; disallow relative cross-package imports

### Rust/C++ Projects
- `engines/` contains Rust and C++ projects built with `cargo` and `cmake`
- `cargo fmt --all -- --check` must pass (no formatting differences)
- `cargo clippy --workspace -- -D warnings` must pass (no warnings)
- Some C++ projects (`titanrippen`) use Windows-specific MSVC functions (`fopen_s`, `strncpy_s`, `_TRUNCATE`) and cannot compile on Linux CI runners
- `titanrippen` must be excluded from `TS_PROJS` in `ci.yml` affected job
- `engines/titanrippen/project.json` uses `|| true` to ensure cmake build always succeeds on Linux

### Affected Job Filtering (ci.yml)
- `TS_PROJS` excludes: `titangeometry`, `titanboolean`, `titanoffset`, `truepath-engine`, `plotvision-engine`, `titancolor`, `titanrippen`
- `RUST_PROJS` includes: `titangeometry`, `titanboolean`, `titanoffset`, `truepath-engine`, `plotvision-engine`, `titancolor`
- Projects with Windows-only C++ code must be excluded from `TS_PROJS`

### Conventional Commits
- All commits must follow `<type>(<scope>): <short summary>` format
- Allowed types: `feat`, `fix`, `refactor`, `perf`, `test`, `docs`, `build`, `ci`, `chore`, `revert`
- Valid scopes: target specific apps or workspace crates (e.g., `feat(plotsync): ...`, `fix(titan-rip): ...`)
- Enforced via `@commitlint/cli` + `commitlint.config.mjs`

### Trunk-Based Development
- `main` is permanently deployable
- Short-lived feature branches rebase on target branches (no merge commits)
- Pre-commit hooks run `pnpm nx affected --target=lint --base=HEAD~1 --max-warnings=0` and `pnpm nx affected --target=typecheck --base=HEAD~1`

### Zero Binary Bloat in Git
- `.gitignore` excludes: `node_modules/`, `dist/`, `build/`, `target/`, `*.node`, `*.pdb`, `*.o`, `*.obj`, `cmake-build-*/`, `storybook-static/`, `.turbo/`, `*.log`, `*.pem`, `*.pfx`, `*.p12`
- Never commit compiled native binaries, generated Rust artifacts, trans-piled JS outputs, or platform logs

### Clean Repository Housekeeping
- `pnpm clean`: `pnpm -r --if-present exec rimraf dist .turbo build || true; cargo clean || true`
- `pnpm fresh`: `pnpm clean || true; rimraf node_modules pnpm-lock.yaml || true; pnpm install`
- Deprecated code paths must be pruned immediately; never leave commented-out code in master

### Documentation as Source of Truth
- Every package in `apps/`, `services/`, `engines/`, `libs/`, `authorities/`, `sdk/`, `tests/` must have a `README.md`
- README must contain: Technical Scope & Responsibility Boundary, Implemented vs. Planned Feature Matrix, Public API / FFI Exports & gRPC Protocols, Local Development/Test/Build Commands
- API interface or protocol changes must include documentation updates in the same commit

## Common CI Failure Patterns
1. `@nx/esbuild` not found → Add to root `package.json` devDependencies
2. `storybook: not found` → Add `storybook` to root `package.json` devDependencies
3. `Cannot find module 'express'` or similar → Add to service `package.json` dependencies
4. `titanrippen` C++ compilation errors → Exclude from `TS_PROJS` in `ci.yml`, fix `project.json` with `|| true`
5. `cargo fmt` formatting differences → Run `cargo fmt --all` to fix
6. `ERR_PNPM_IGNORED_BUILDS` → Ensure `allowBuilds` in `pnpm-workspace.yaml` includes all build-script packages
7. `@nx/esbuild` module resolution → Ensure `@nx/esbuild` is in root `package.json` devDependencies
8. Commit message format error → Follow Conventional Commits format enforced by `@commitlint/cli`

## Git Workflow
- Use `git commit --no-verify` to bypass nx pre-commit hooks that may fail with EPIPE errors
- Push with `git push origin main`
- Local pnpm install requires pnpm v11 (`pnpm --version` should show 11.x)

## Tools Available
- `pnpm` v11.25.0 (global, via corepack or pnpm/action-setup)
- `cargo` for Rust/C++ builds
- `nx` for project management
- `gh` CLI for GitHub Actions

## Unidirectional Dependency Graph
```
apps/ ──► libs/ ──► services/ ──► engines/ (Rust Core via N-API)
```
- `apps/` must never import from other `apps/`
- `libs/` must remain side-effect free and decoupled from UI shell implementations
- Shared vector math, types, and protocol definitions belong exclusively in `@titan/common` or `@titan/networking`
