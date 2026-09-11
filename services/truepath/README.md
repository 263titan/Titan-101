# TruePath™ Service

> Cut-path optimization service — corner smoothing, blade compensation, and overcut control.

## Overview

TruePath is the service wrapper around the `truepath-engine` (Rust). It receives raw contour paths from PlotSync, applies a suite of optimization algorithms, and returns production-ready cut paths for DeviceSync to stream to the cutter.

## Key Features

- **Corner Smoothing:** Convert sharp vector corners to smooth blade arcs
- **Blade Offset Compensation:** Adjust paths for cutter blade offset (tangential vs drag-knife)
- **Overcut Control:** Add tiny overcuts at path ends to ensure clean separation
- **Path Sequencing:** Optimal cut order to minimize head travel distance
- **Perforation Lines:** Convert solid lines to dashed perforation sequences
- **Weeding Guides:** Auto-generate weeding frame lines
- **Multi-Pass:** Generate pass sequences for thick or laminated materials

### Core Languages & Runtime

<a href="https://nodejs.org">![Node.js](https://img.shields.io/badge/Node.js-5FA04E?style=for-the-badge&logo=node.js&logoColor=white)</a> <a href="https://pnpm.io">![pnpm](https://img.shields.io/badge/pnpm-F69220?style=for-the-badge&logo=pnpm&logoColor=white)</a> <a href="https://www.typescriptlang.org">![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)</a>

### Protocols

<a href="https://gRPC.io">![gRPC](https://img.shields.io/badge/gRPC-244C5A?style=for-the-badge&logo=grpc&logoColor=white)</a>

### Tools

<a href="https://nx.dev">![Nx](https://img.shields.io/badge/Nx-ACB6C2?style=for-the-badge&logo=nx&logoColor=white)</a>

## Development

```bash
pnpm run build
See this package.json for supported local commands.
pnpm run test -- --testPathPatterns=services\truepath
```
