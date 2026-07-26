# Import Authority

> File security and integrity validation for all incoming files.

## Overview

Import Authority is the security gateway for every file that enters Titan. Before any PDF, EPS, SVG, or AI file is processed by the RIP or plotted, Import Authority scans it for malformed structures, embedded malware, excessive path complexity, and compliance with Titan's accepted file standards.

## Checks Performed

- **Structure Validation:** PDF header, cross-reference table, and object graph integrity
- **Malware Scanning:** Embedded JavaScript, launch actions, and URI exfiltration patterns
- **Path Complexity Limits:** Flag files with pathologically complex vector data (DoS prevention)
- **Embedded Content Inspection:** Scan embedded fonts, images, and ICC profiles
- **File Format Whitelist:** Only accept explicitly supported formats and versions
- **Size Limits:** Enforce per-format maximum file size limits

## Tech Stack

- **Language:** Rust (core scanner) + Node.js TypeScript (gRPC service wrapper)
- **IPC:** gRPC (port 50060)

## Development

```bash
pnpm run build
pnpm run test -- --testPathPatterns=authorities\import-authority
```
