# End-to-End Tests

This directory contains Playwright + Cypress project configuration and E2E test assets.

Two E2E suites live here:

| Suite | Tool | Entry | Run command |
|---|---|---|---|
| **Electron smoke** | Playwright (`_electron`) | `src/specs/electron-smoke.spec.ts` | `pnpm --filter tests-e2e e2e` |
| **Web UI (launcher)** | Cypress | `src/specs/*.cy.ts` | `pnpm --filter tests-e2e exec cypress run --project tests/e2e` |

## Electron smoke (Playwright)

Boots the packaged Electron binaries of `titan-printsync` and `titan-plotsync`,
waits for a renderer window, and asserts the window title. Requires the app
`out/` bundles to exist (run the app builds first):

```bash
pnpm --filter @titan/titan-printsync build
pnpm --filter @titan/titan-plotsync build
pnpm --filter tests-e2e e2e
```

Run nightly on the private hub runner via `.github/workflows/e2e.yml`
(Titan-101, `runs-on: [self-hosted, titan-hub]`); no `xvfb-run` is needed on
the Windows hub.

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
