# Titan Test Suites

This directory contains cross-package tests that span multiple services and require orchestration beyond unit tests.

## Structure

```
tests/
├── e2e/          # End-to-end workflow tooling (Cypress)
├── integration/  # Cross-service Jest smoke tests
└── hardware/     # Hardware-in-the-loop tests (physical device lab)
```

For unit tests, see each package's own `src/__tests__/` directory.

## Running Tests

```bash
# Complete software Jest suite (includes integration)
pnpm run test

# Integration project only
pnpm run test:integration

# E2E tests (requires a provisioned app stack)
pnpm --filter tests-e2e exec cypress run --project tests/e2e

# Hardware tests (dedicated lab only)
$env:TITAN_LAB = 'true'; pnpm run test:hardware
```

See [`docs/guides/testing.md`](../docs/guides/testing.md) for the full testing strategy.
