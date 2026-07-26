# Testing Guide

Titan has separate software, integration, hardware, end-to-end, and Rust validation paths. Choose the narrowest path that exercises the change, then run the complete software suite before merging.

## Software Jest suite

```bash
# All configured software projects, including tests/integration
pnpm run test

# A named Jest project or test path
pnpm run test -- --selectProjects updater
pnpm run test -- --testPathPatterns=devicesync
```

The root Jest configuration intentionally excludes `tests/hardware`. A verified clean run executes 19 suites / 324 tests. Do not use `--forceExit`: every timer, socket, server, database, and child process must be cleaned up by the test.

## Integration tests

```bash
pnpm run test:integration
```

The current integration suite is an in-process Jest smoke suite. It covers local database lifecycle, certificate crypto, SyncTrace storage, and TitanDaemon IPC. It does not depend on Docker or testcontainers.

## Hardware-lab tests

Hardware tests are safeguarded by `TITAN_LAB`. They must run only on the approved lab host with the intended devices connected.

```powershell
$env:TITAN_LAB = 'true'
pnpm run test:hardware
```

For macOS/Linux use `TITAN_LAB=true pnpm run test:hardware`. Never set this flag in general-purpose CI or on a developer workstation without the lab isolation controls.

## End-to-end tests

E2E tooling is under `tests/e2e` and uses Cypress. It requires a provisioned app stack, matching service configuration, and any expected test data or device simulators.

```bash
pnpm --filter tests-e2e exec cypress open --project tests/e2e
pnpm --filter tests-e2e exec cypress run --project tests/e2e
```

## Rust engines

```bash
cargo test --workspace
cargo fmt --check
cargo clippy --workspace -- -D warnings
```

Run these from the directory containing the applicable Cargo workspace if a package has its own workspace boundary.

## Quality checks

```bash
pnpm run lint
pnpm run typecheck
```

`typecheck` is intentionally strict and currently reports existing diagnostics in application code, chiefly PrintSync. Treat any new diagnostics as regressions; do not weaken the compiler settings to make the command pass. See [Development status](../development-status.md).

## Test-writing rules

- Keep unit tests beside the code they exercise as `*.test.ts` or `*.test.tsx`.
- Use the shared `@titan/common` mock when a service test requires it.
- Bind HTTP test servers to an ephemeral port and close them in `afterAll`.
- Close SQLite clients and IPC connections in teardown.
- Keep hardware, cloud credentials, signing keys, and real customer files out of software test runs.
