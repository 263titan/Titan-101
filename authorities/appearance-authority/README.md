# Appearance Authority

> Color profile and device appearance validation.

## ⚙️ Tech Stack

| Tool | Version |
|------|---------|
| Node.js | 22.14.0 |
| pnpm | 11.25.0 |
| TypeScript | ~5.8.3 |
| Nx | 23.1.1 |
| ESLint | ^10.x |
| Jest | ^30.x |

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
