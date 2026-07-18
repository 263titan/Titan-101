# Titan Test Suites

This directory contains cross-package tests that span multiple services and require orchestration beyond unit tests.

## Structure

```
tests/
├── e2e/          # End-to-end workflow tests (Cypress + Appium)
├── integration/  # Cross-service integration tests (testcontainers)
└── hardware/     # Hardware-in-the-loop tests (physical device lab)
```

For unit tests, see each package's own `src/__tests__/` directory.

## Running Tests

```bash
# Integration tests (requires Docker)
pnpm nx run tests-integration:test

# E2E tests (requires running app stack)
pnpm nx run tests-e2e:cypress

# Hardware tests (lab environment only)
pnpm nx run tests-hardware:test
```

See [`docs/guides/testing.md`](../docs/guides/testing.md) for the full testing strategy.
