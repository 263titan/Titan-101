# Integration Tests

This project verifies the cross-package flows implemented in `phase1-smoke.test.ts`. It runs in-process with Jest; it does not currently provision Docker containers or testcontainers.

### Core Languages & Runtime

<a href="https://nodejs.org">![Node.js](https://img.shields.io/badge/Node.js-5FA04E?style=for-the-badge&logo=node.js&logoColor=white)</a> <a href="https://pnpm.io">![pnpm](https://img.shields.io/badge/pnpm-F69220?style=for-the-badge&logo=pnpm&logoColor=white)</a> <a href="https://www.typescriptlang.org">![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)</a>

### Testing

<a href="https://jestjs.io">![Jest](https://img.shields.io/badge/Jest-C21325?style=for-the-badge&logo=jest&logoColor=white)</a>

### Tools

<a href="https://nx.dev">![Nx](https://img.shields.io/badge/Nx-ACB6C2?style=for-the-badge&logo=nx&logoColor=white)</a>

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
