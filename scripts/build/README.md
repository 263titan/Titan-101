# Build Scripts

## build-all-platforms.sh
Builds Electron apps for Windows (x64), macOS (arm64 + x64), and Linux (x64, AppImage + .deb):

```bash
./scripts/build/build-all-platforms.sh
```

Requires code-signing certificates to be configured in environment variables:
- `WIN_CERTIFICATE_BASE64` — Base64-encoded PFX for Windows Authenticode
- `APPLE_ID`, `APPLE_TEAM_ID`, `APPLE_APP_SPECIFIC_PASSWORD` — macOS notarization
- `CSC_LINK`, `CSC_KEY_PASSWORD` — electron-builder signing config

## build-engines.sh
Compiles all Rust and C++ engines for the current platform:

```bash
./scripts/build/build-engines.sh
```
