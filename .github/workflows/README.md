# GitHub Actions Workflows

## Hub-and-Spoke model

This private repo is the **hub**. All proprietary CI/CD runs here **on the
private self-hosted runner** (`runs-on: [self-hosted, titan-hub]`) so no
GitHub-hosted minutes are consumed, no billing gate can block runs, and
production secrets (`APPLE_*`, `CSC_*`, `WIN_CSC_*`, `EXPO_TOKEN`,
`TITAN_LAB_HOST`) never leave this repo. Public repos are **spokes**: they
only receive `repository_dispatch` events (outward, from this hub) and run
their own isolated, secret-free jobs on free public runners.

| Workflow | Trigger | Purpose |
|---|---|---|
| `ci.yml` | push `main`, PR, manual | Affected TS + Rust builds, unit tests, lint/typecheck, clippy, gRPC sync, commitlint |
| `e2e.yml` | schedule nightly + manual | Playwright + Electron smoke of titan-printsync / titan-plotsync |
| `hardware.yml` | manual | Hardware-in-loop lab tests (`hardware-lab` env, `TITAN_LAB_HOST`) |
| `security.yml` | schedule daily + manual | pnpm/cargo CVE audit + TruffleHog + CodeQL SAST |
| `performance-gates.yml` | manual | benchmark / memory-safety / protocol-validation |
| `release.yml` | tag `v*` + manual | Build/sign/package, GitHub Release, GHCR + npm publish, then dispatch to spokes |
| `desktop-release.yml` | tag `v*.*.*` + manual | napi-rs + C++ titanrippen + Electron packaging (win32-x64) on the hub |
| `mobile-release.yml` | tag `v*.*.*` + manual | EAS builds for iOS / Android |

### Spokes (public, outward dispatch)

`release.yml` sends `release-published` via `repository_dispatch` to
`263titan/titan-sdk`, `263titan/titan-installer`, `263titan/titan-plugins`,
`263titan/titan-docs-portal` on success. Requires the `SPOKE_DISPATCH_TOKEN`
secret (a PAT with repo scope over those public repos). Storybook previews and
PR/community validation live in the spoke repos themselves.

### Required secrets/variables (this repo)

- Signing: `WIN_CSC_LINK`, `WIN_CSC_KEY_PASSWORD`, `CSC_LINK`,
  `CSC_KEY_PASSWORD`, `APPLE_ID`, `APPLE_TEAM_ID`,
  `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_CERTIFICATE_P12`,
  `APPLE_CERTIFICATE_PASSWORD`.
- Mobile: `EXPO_TOKEN`.
- CI: `CODECOV_TOKEN`, `NX_CLOUD_ACCESS_TOKEN` (optional; Nx Cloud disabled).
- Hub→spoke: `SPOKE_DISPATCH_TOKEN`.
- Environment `hardware-lab` → variable `TITAN_LAB_HOST` (leave unset to skip).
- Self-hosted runner toolchain: Node 22, pnpm 11, Rust 1.97 (MSVC) +
  rustfmt/clippy, protoc, Git for Windows bash, VS Build Tools + C++ workload,
  CMake + Ninja for `titanrippen`.

### Constraints / known limits

- The hub runner is Windows: macOS/Linux installer matrices (desktop-release
  darwin targets, release matrix) and macOS code-signing are not part of the
  hub path.
- The former public poller pipeline on `263titan/Titan-101-ci` is retired
  (see its README) to enforce the IP boundary.