# Build Scripts

## build-all-platforms.sh
Builds Electron apps for Windows (x64), macOS (arm64 + x64), and Linux (x64, AppImage + .deb):

```bash
./scripts/build/build-all-platforms.sh
```

Requires code-signing certificates to be configured in environment variables
(consumed natively by electron-builder; no intermediate files needed):
- `CSC_LINK`, `CSC_KEY_PASSWORD` — Windows Authenticode PFX and password
  (`WIN_CSC_LINK`, `WIN_CSC_KEY_PASSWORD` overrides also honored)
- `APPLE_ID`, `APPLE_TEAM_ID`, `APPLE_APP_SPECIFIC_PASSWORD` — macOS notarization

## build-engines.sh
Compiles all Rust and C++ engines for the current platform:

```bash
./scripts/build/build-engines.sh
```
