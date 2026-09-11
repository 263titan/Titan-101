# Integration Tests

This project verifies the cross-package flows implemented in `phase1-smoke.test.ts`. It runs in-process with Jest; it does not currently provision Docker containers or testcontainers.

## ⚙️ Tech Stack

| Tool | Version |
|------|---------|
| Node.js | 22.14.0 |
| pnpm | 11.25.0 |
| TypeScript | ~5.8.3 |
| Jest | ^30.x |
| Nx | 23.1.1 |

## Covered flows

- `libs/common` utilities and structured logging
- Local SQLite creation and migration through `libs/database`
- Certificate authority key generation, persistence, signing, and verification
- SyncTrace log storage and retention
- TitanDaemon named-pipe / Unix-socket IPC registration and heartbeat handling

## Run

From the repository root:

```bash
# Integration project only
pnpm run test:integration

# One integration test file
pnpm --filter tests-integration test -- --testPathPatterns=phase1-smoke
```

The normal software test command also includes this project:

```bash
pnpm run test
```

Use temporary directories for database and key material in new tests, close every database or server handle in teardown, and never point a test at a production service or credential.
