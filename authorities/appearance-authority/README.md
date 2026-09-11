# Appearance Authority

> Color profile and device appearance validation.

### Core Languages & Runtime

<a href="https://nodejs.org">![Node.js](https://img.shields.io/badge/Node.js-5FA04E?style=for-the-badge&logo=node.js&logoColor=white)</a> <a href="https://pnpm.io">![pnpm](https://img.shields.io/badge/pnpm-F69220?style=for-the-badge&logo=pnpm&logoColor=white)</a> <a href="https://www.typescriptlang.org">![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)</a>

### Tools

<a href="https://nx.dev">![Nx](https://img.shields.io/badge/Nx-ACB6C2?style=for-the-badge&logo=nx&logoColor=white)</a> <a href="https://eslint.org">![ESLint](https://img.shields.io/badge/ESLint-4B32C3?style=for-the-badge&logo=eslint&logoColor=white)</a> <a href="https://jestjs.io">![Jest](https://img.shields.io/badge/Jest-C21325?style=for-the-badge&logo=jest&logoColor=white)</a>

## Overview

Appearance Authority validates all ICC profiles, device appearance settings, and color configuration before they are applied. It prevents corrupt profiles, out-of-gamut misconfiguration, and unsupported color space combinations from causing incorrect print output.

## Checks Performed

- ICC profile structure and checksum validation
- Color space compatibility checking (source vs destination)
- Rendering intent applicability
- Spot channel name uniqueness and channel count limits
- Device appearance (linearisation curves) monotonicity checks

## Development

```bash
pnpm run build
pnpm run test -- --testPathPatterns=authorities\appearance-authority
```
