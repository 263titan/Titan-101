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

### Core Languages & Runtime

<a href="https://nodejs.org">![Node.js](https://img.shields.io/badge/Node.js-5FA04E?style=for-the-badge&logo=node.js&logoColor=white)</a> <a href="https://pnpm.io">![pnpm](https://img.shields.io/badge/pnpm-F69220?style=for-the-badge&logo=pnpm&logoColor=white)</a> <a href="https://www.typescriptlang.org">![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)</a>

### Frameworks & Desktop

<a href="https://electronjs.org">![Electron](https://img.shields.io/badge/Electron-47848F?style=for-the-badge&logo=electron&logoColor=white)</a>

### Tools

<a href="https://nx.dev">![Nx](https://img.shields.io/badge/Nx-ACB6C2?style=for-the-badge&logo=nx&logoColor=white)</a>

## Development

```bash
pnpm nx build titan-installer
pnpm nx package titan-installer --platform=win32
pnpm nx package titan-installer --platform=darwin
pnpm nx package titan-installer --platform=linux
```
