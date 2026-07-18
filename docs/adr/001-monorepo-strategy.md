# ADR-001: Monorepo Strategy

- **Status:** Accepted
- **Date:** 2024-01-15
- **Authors:** Titan Architecture Team

## Context

Titan Production Suite consists of 10+ applications, 10 background services, 7 performance-critical engines, 6 security authority modules, and 4 shared libraries. We needed to decide how to organise this code across repositories.

Options considered:
1. **Polyrepo** — one repository per app/service/engine
2. **Monorepo (Nx)** — all code in one repository, managed with Nx
3. **Monorepo (Turborepo)** — all code in one repository, managed with Turborepo

## Decision

Adopt a **single monorepo managed by Nx** for all Titan code.

## Rationale

- **Code sharing without publishing:** `libs/ui`, `libs/common`, `libs/networking`, and `libs/database` are consumed by every app and service. In a polyrepo, each would need to be published to an npm registry and versioned independently — creating version drift and release overhead. In a monorepo, they are local packages.
- **Atomic changes:** A breaking change to a shared gRPC proto definition, a design system component, or a shared type can update all consumers in a single commit and PR. No coordination across repos required.
- **Dependency visibility:** Nx builds a precise dependency graph. We can see exactly what depends on what and run affected-only builds in CI.
- **Consistent tooling:** One set of TypeScript, lint, and test configurations for all TS/JS projects.

### Why Nx over Turborepo?

Nx was chosen over Turborepo because:
- Better support for multi-language projects (Nx has Rust and C++ plugins)
- More mature affected-build detection
- Built-in project graph visualisation (`pnpm nx graph`)
- Active ecosystem with Electron and React Native plugins

## Consequences

### Positive
- Eliminates npm package publishing overhead for internal libraries
- Atomic cross-package changes are trivial
- CI only rebuilds affected projects — fast feedback even at scale

### Negative
- Large repository clone size (mitigated by sparse checkout for contributors focused on one area)
- All engineers need to understand Nx workspace concepts
- CI infra must be able to cache and analyse the dependency graph efficiently

### Neutral
- Rust engines use Cargo workspaces nested within the Nx monorepo (Nx Rust plugin bridges them)
