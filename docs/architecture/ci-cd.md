# CI/CD Pipeline Architecture

## Overview

Titan's CI/CD is designed for a large, multi-language monorepo. The core principle is **affected-only builds** — only projects touched by a change (or that depend on something that changed) are rebuilt and tested.

## Pipeline Stages

```
┌─────────────────────────────────────────────────────────────────┐
│  TRIGGER: Push to feature/*, fix/*, develop, main              │
└──────────────────────┬──────────────────────────────────────────┘
                       ▼
┌─────────────────────────────────────────────────────────────────┐
│  1. INSTALL                                                      │
│     pnpm install --frozen-lockfile                              │
└──────────────────────┬──────────────────────────────────────────┘
                       ▼
┌─────────────────────────────────────────────────────────────────┐
│  2. DETECT AFFECTED                                              │
│     pnpm nx affected:apps --base=origin/develop                 │
│     pnpm nx affected:libs --base=origin/develop                 │
└──────────────────────┬──────────────────────────────────────────┘
                       ▼
┌───────────────────────────────────────────────────────────────────────┐
│  3. BUILD (parallel matrix)                                           │
│     ┌─────────────────┐  ┌─────────────────┐  ┌────────────────────┐ │
│     │ TypeScript apps │  │ Node.js 22.x   │  │ Rust/C++ engines   │ │
│     │ (Electron build)│  │ services       │  │ (cargo/cmake build)│ │
│     │                 │  │ (tsc + bundle)  │  │                    │ │
│     └─────────────────┘  └─────────────────┘  └────────────────────┘ │
└──────────────────────┬────────────────────────────────────────────────┘
                       ▼
┌─────────────────────────────────────────────────────────────────┐
│  4. UNIT TESTS (parallel)                                        │
│     Jest (TS/React) │ Vitest (services) │ cargo test (Rust)    │
│     Catch2 (C++)                                                 │
└──────────────────────┬──────────────────────────────────────────┘
                       ▼
┌─────────────────────────────────────────────────────────────────┐
│  5. INTEGRATION TESTS                                            │
│     tests/integration/ — testcontainers (PostgreSQL, Redis)     │
└──────────────────────┬──────────────────────────────────────────┘
                       ▼
┌─────────────────────────────────────────────────────────────────┐
│  6. QUALITY GATES                                                │
│     ESLint │ TypeScript strict │ clippy │ SAST │ Dependency CVE │
└──────────────────────┬──────────────────────────────────────────┘
                       ▼
┌─────────────────────────────────────────────────────────────────┐
│  7. PACKAGE & SIGN (main / release/* only)                       │
│     electron-builder (Win/Mac/Linux) │ Docker images            │
│     Code signing (Authenticode / macOS notarization)            │
└──────────────────────┬──────────────────────────────────────────┘
                       ▼
┌─────────────────────────────────────────────────────────────────┐
│  8. DEPLOY                                                       │
│     Desktop: GitHub Releases + auto-update server               │
│     Services: Docker → Kubernetes (cloud)                       │
└─────────────────────────────────────────────────────────────────┘
```

## Branch Policies

| Branch | Triggers | Required Checks |
|---|---|---|
| `feature/*`, `fix/*` | Push | Install, detect, build, unit tests |
| `develop` | PR merge | All stages through integration tests |
| `main` | PR merge from `release/*` | All stages including package + sign |

## GitHub Actions Workflows

See [`.github/workflows/`](../../.github/workflows/) for workflow YAML files.

### Security Scanning

A dedicated `security.yml` workflow runs on a daily schedule:
- **CVE Scanning** — Automated dependency vulnerability scanning via `pnpm audit` and GitHub Dependabot alerts.
- **CodeQL Analysis** — Static analysis (SAST) for TypeScript, JavaScript, Rust, and C++ code paths.
