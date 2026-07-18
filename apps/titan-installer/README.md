# Titan Installer

> Custom cross-platform installer wizard for the Titan Production Suite.

## Overview

The Titan Installer handles first-time setup: detecting system requirements, selecting which Titan apps to install, configuring device connections, and setting up the TitanDaemon background service. It uses code-signed packages distributed from the Titan update server.

## Key Features

- **Component Selection:** Choose which Titan apps to install (PlotSync, PrintSync, etc.)
- **System Check:** Validates OS version, disk space, and required runtimes
- **Silent Install Mode:** Support for enterprise unattended deployment via CLI flags
- **License Activation:** Prompts for license key or SSO login during setup
- **Device Discovery:** Initial scan for connected printers and cutters
- **Service Setup:** Installs and starts TitanDaemon as a system service

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | Electron 30 |
| UI | React 18 + TypeScript |
| Packaging | electron-builder |
| Code Signing | Windows Authenticode / macOS Notarization |

## Development

```bash
pnpm nx build titan-installer
pnpm nx package titan-installer --platform=win32
pnpm nx package titan-installer --platform=darwin
pnpm nx package titan-installer --platform=linux
```
