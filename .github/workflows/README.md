# GitHub Actions Workflows

## GitHub-hosted runner model

All automated workflows use Node.js 24 and ephemeral GitHub-hosted runners; no workflow
requires a private or self-hosted runner. Use the runner OS that matches the
build target: Windows for MSVC/Electron packaging and Linux for audits,
performance checks, mobile EAS orchestration, and publishing.

| Workflow | Runner | Trigger | Purpose |
|---|---|---|---|
| `ci.yml` | `windows-latest` | push `main`, PR, manual | Affected TS + Rust builds, unit tests, lint/typecheck, clippy, gRPC sync, commitlint |
| `e2e.yml` | `windows-latest` | nightly + manual | Playwright + Electron smoke of titan-printsync / titan-plotsync |
| `hardware.yml` | `ubuntu-26.04` | manual | DeviceSync/TruePath build validation; no physical lab access |
| `security.yml` | `ubuntu-26.04` | push `main`, PR, daily + manual | pnpm/Cargo audit + TruffleHog + artifact-only CodeQL matrix; GitHub default setup uploads code-scanning alerts |
| `performance-gates.yml` | `ubuntu-26.04` | manual | benchmark / memory-safety / protocol-validation |
| `release.yml` | `windows-latest` + `ubuntu-26.04` | tag `v*` + manual | Build/sign/package, GitHub Release, npm publish, then dispatch to spokes |
| `desktop-release.yml` | `windows-latest` | tag `v*.*.*` + manual | napi-rs + C++ titanrippen + Electron packaging (win32-x64) |
| `mobile-release.yml` | `ubuntu-26.04` | tag `v*.*.*` + manual | EAS builds for iOS / Android |

### Security boundaries

- CI grants only `contents: read`; third-party fork pull requests do not receive
  repository secrets. The Codecov upload step is skipped for fork PRs.
- Signing, Expo, and spoke-dispatch credentials are scoped to release workflows
  and are never exposed to pull-request validation jobs.
- Release jobs run only from version tags or an explicit workflow dispatch by
  an authorized repository writer. Protect release tags and review dispatches.
- Publishing jobs use the minimum required token permissions.
- Actions are pinned to immutable commit SHAs where maintained in the workflow.

### Spokes (public, outward dispatch)

`release.yml` sends `release-published` via `repository_dispatch` to
`263titan/titan-sdk`, `263titan/titan-installer`, `263titan/titan-plugins`,
and `263titan/titan-docs-portal`. Requires the `SPOKE_DISPATCH_TOKEN` secret
with access only to those repositories.

### Required secrets

- Signing: `WIN_CSC_LINK`, `WIN_CSC_KEY_PASSWORD`, `CSC_LINK`,
  `CSC_KEY_PASSWORD`, `APPLE_ID`, `APPLE_TEAM_ID`,
  `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_CERTIFICATE_P12`,
  `APPLE_CERTIFICATE_PASSWORD`.
- Mobile: `EXPO_TOKEN`.
- CI: `CODECOV_TOKEN` (required for trusted-repository coverage uploads).
- Optional CI: `NX_CLOUD_ACCESS_TOKEN`.
- Hub-to-spoke dispatch: `SPOKE_DISPATCH_TOKEN`.

### Hardware testing limitation

GitHub-hosted runners cannot access devices on a private LAN. The hosted
`hardware.yml` workflow therefore performs compile validation only and
explicitly does not claim to execute hardware-in-loop tests. Run physical
device tests through a separately controlled lab process; no self-hosted
runner is required or configured by this repository.
