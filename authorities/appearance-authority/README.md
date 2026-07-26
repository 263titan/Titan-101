# Appearance Authority

> Color profile and device appearance validation.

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
