# End-to-End Tests

This directory contains Cypress project configuration and E2E test assets. E2E execution is environment-dependent: start the required application and service stack, configure any test accounts or simulators, and make the expected endpoint configuration available before running Cypress.

## Run Cypress

From the repository root:

```bash
pnpm --filter tests-e2e exec cypress open --project tests/e2e
pnpm --filter tests-e2e exec cypress run --project tests/e2e
```

The Cypress binary is installed by its package lifecycle step. If dependencies were installed with lifecycle scripts disabled, perform a normal trusted install before running E2E tests.

## Boundaries

- Do not claim E2E coverage for a workflow unless a corresponding spec exists in this directory.
- Do not point tests at production services, production devices, or customer data.
- Hardware validation belongs in `tests/hardware`, not Cypress.
- The default `pnpm run test` command does not execute E2E tests.
