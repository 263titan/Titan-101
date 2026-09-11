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

### Core Languages & Runtime

<a href="https://nodejs.org">![Node.js](https://img.shields.io/badge/Node.js-5FA04E?style=for-the-badge&logo=node.js&logoColor=white)</a> <a href="https://pnpm.io">![pnpm](https://img.shields.io/badge/pnpm-F69220?style=for-the-badge&logo=pnpm&logoColor=white)</a> <a href="https://www.typescriptlang.org">![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)</a>

### Tools

<a href="https://nx.dev">![Nx](https://img.shields.io/badge/Nx-ACB6C2?style=for-the-badge&logo=nx&logoColor=white)</a>

## Development

```bash
pnpm run build
pnpm run test -- --testPathPatterns=authorities\import-authority
```
