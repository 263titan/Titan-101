# Font Authority

> Font license validation and missing font resolution.

## Overview

Font Authority validates that fonts used in incoming jobs are properly licensed for the intended use (print, digital, embedding) and resolves missing fonts by searching the local library, network font server, or cloud library.

## Checks Performed

- Font file integrity (checksum + format validation)
- Embedding permission flags (fsType bits in OpenType/TrueType)
- License metadata cross-reference against Titan's license database
- Missing font detection in incoming PDF/AI/EPS jobs
- Substitute font suggestion (similarity scoring by metrics and glyph coverage)

## Development

```bash
pnpm run build
pnpm run test -- --testPathPatterns=authorities\font-authority
```
