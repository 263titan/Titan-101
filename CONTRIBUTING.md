# Contributing to Titan Production Suite

Thank you for contributing to Titan. This guide covers everything you need to get changes merged quickly and safely.

---

## Table of Contents

- [Code of Conduct](#code-of-conduct)
- [Development Environment](#development-environment)
- [Branch Strategy](#branch-strategy)
- [Commit Convention](#commit-convention)
- [Pull Request Process](#pull-request-process)
- [Coding Standards](#coding-standards)
- [Testing Requirements](#testing-requirements)
- [Architecture Decision Records](#architecture-decision-records)
- [Security Vulnerabilities](#security-vulnerabilities)

---

## Code of Conduct

All contributors are expected to treat each other with respect. Harassment, personal attacks, or discriminatory language will not be tolerated. Report issues to `conduct@titan-suite.com`.

---

## Development Environment

See the [Getting Started](README.md#getting-started) section of the root README for prerequisites and setup instructions.

Before your first commit, install workspace dependencies:

```bash
corepack enable
pnpm install --frozen-lockfile
```

Husky is configured in the repository, but contributors should run the documented checks explicitly. The strict typecheck currently reports known pre-existing diagnostics; do not hide new errors inside that backlog.

---

## Branch Strategy

| Branch | Purpose |
|---|---|
| `main` | Production-ready. **No direct pushes.** |
| `develop` | Integration branch. All PRs target here. |
| `feature/<ticket>-<slug>` | New features, e.g. `feature/TIT-142-plotsync-nesting` |
| `fix/<ticket>-<slug>` | Bug fixes, e.g. `fix/TIT-201-colorsync-icc-crash` |
| `release/<version>` | Release prep, e.g. `release/1.2.0` |
| `hotfix/<ticket>-<slug>` | Emergency production patches |

Always branch from `develop`, never from `main`.

---

## Commit Convention

Titan uses [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>(<scope>): <short description>

[optional body]

[optional footer(s)]
```

### Types

| Type | When to Use |
|---|---|
| `feat` | New feature |
| `fix` | Bug fix |
| `docs` | Documentation only |
| `style` | Formatting, no logic changes |
| `refactor` | Code change that neither fixes a bug nor adds a feature |
| `perf` | Performance improvement |
| `test` | Adding or updating tests |
| `build` | Build system or external dependency changes |
| `ci` | CI/CD configuration changes |
| `chore` | Other changes (e.g. version bumps) |

### Scopes

Use the package name as the scope:

```
feat(titan-plotsync): add auto-nesting algorithm
fix(titangeometry): correct bezier offset for sharp corners
docs(devicesync): update Roland driver setup guide
ci(workflows): add rust engine build stage
```

### Breaking Changes

Append `!` to the type or include `BREAKING CHANGE:` in the footer:

```
feat(titancolor)!: replace Delta-E 1976 with Delta-E 2000

BREAKING CHANGE: ColorProfile.compare() return type changed from number to DeltaEResult
```

---

## Pull Request Process

1. **Open a draft PR** early — this signals work in progress to the team.
2. **Fill in the PR template** completely. Link to the Jira/GitHub issue.
3. **Ensure CI passes** before marking the PR as ready for review.
4. **Request 2 reviewers** — at least one must be a code owner of the affected packages.
5. **Address all review comments** before merging — resolve threads, don't just reply.
6. **Squash merge** into `develop`. The PR title becomes the commit message.

### PR Checklist

- [ ] Code follows the style guide
- [ ] Self-review completed
- [ ] Comments added to complex logic
- [ ] Tests added / updated
- [ ] All CI checks pass
- [ ] Documentation updated (if applicable)
- [ ] ADR created (if architectural change)
- [ ] No new security warnings from SAST scanner

---

## Coding Standards

### TypeScript / React

- Use **TypeScript strict mode** (`"strict": true` in tsconfig).
- Prefer **functional components** and React hooks.
- No `any` types — use `unknown` and type guards instead.
- Export types and interfaces from a module's `index.ts`.
- Use named exports; avoid default exports except for React components.
- All async functions must handle errors — no unhandled promise rejections.

### Rust (Engines)

- Follow `rustfmt` formatting (`cargo fmt`).
- Use `clippy` and resolve all warnings (`cargo clippy -- -D warnings`).
- Document all public APIs with `///` doc comments.
- Use `Result<T, E>` for all fallible operations — no `.unwrap()` in library code.
- Write property-based tests for geometric algorithms using `proptest`.

### C++ (Engines / SDK)

- Follow Google C++ Style Guide.
- Use `clang-format` (config in `.clang-format`).
- All memory allocation through smart pointers (`std::unique_ptr`, `std::shared_ptr`).
- No raw `new`/`delete` in library code.
- Document public APIs with Doxygen comments.

### General

- Max function length: 50 lines. Split larger functions.
- Max file length: 400 lines. Split larger files into modules.
- No commented-out code committed to `develop` or `main`.
- No `console.log` or `println!` debug statements in production code — use the `SyncTrace` logging API. FATAL exception handlers (`process.on('uncaughtException')`, `process.on('unhandledRejection')`) may use `console.error` as a last resort, but all other logging must use the structured logger from `@titan/common`.

---

## Testing Requirements

All PRs must maintain or improve test coverage. See [`docs/guides/testing.md`](docs/guides/testing.md) for the full strategy.

| Layer | Minimum Coverage |
|---|---|
| Unit tests | 80% line coverage per package |
| Integration tests | All public service APIs covered |
| E2E tests | All critical user workflows covered |

Run tests locally before pushing:

```bash
# Full software suite; excludes protected hardware-lab tests
pnpm run test

# Cross-service integration suite
pnpm run test:integration

# Rust workspace
cargo test --workspace
```

---

## Architecture Decision Records

For any change that affects system architecture, cross-package APIs, or technology choices, create an ADR:

```bash
# Copy the template
cp docs/adr/000-template.md docs/adr/NNN-short-title.md
```

Fill in the template and include the ADR in your PR. See [`docs/adr/`](docs/adr/) for existing records.

---

## Security Vulnerabilities

Do **not** open a public GitHub issue for security vulnerabilities. Email `security@titan-suite.com` with:

- Description of the vulnerability
- Steps to reproduce
- Potential impact
- Suggested fix (optional)

We will respond within 48 hours and aim to release a patch within 7 days of confirmation.
