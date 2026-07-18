# FontSrv

> Font activation, scanning, and network font server.

## Overview

FontSrv is the backend that powers FontSync. It scans the local font library, activates fonts for use by Titan apps and the OS, detects duplicates and licensing issues via Font Authority, and serves fonts to remote workstations on the network.

## Key Features

- **Font Library Scanning:** Index all fonts from system and custom directories
- **Font Activation:** Temporarily activate fonts without permanent OS installation
- **Duplicate Detection:** SHA-256 hashing to identify duplicate font files
- **Network Font Server:** Serve fonts to other Titan workstations on the LAN
- **Job Font Analysis:** Scan incoming job files and report required fonts
- **Missing Font Resolution:** Suggest substitutes or trigger CloudSync font fetch

## Tech Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js 20 + TypeScript |
| Font Rendering | HarfBuzz / FreeType (native bindings — Titan Font Engine) |
| IPC | gRPC (port 50056) |
| Authority | `font-authority` |

## Development

```bash
pnpm nx serve fontsrv
pnpm nx test fontsrv
```
