# Geometry Authority

> Vector and contour integrity checks before processing.

## Overview

Geometry Authority validates vector paths before they are sent to engines or devices. It detects degenerate geometry that would cause processing failures or dangerous cutter behaviour.

## Checks Performed

- Self-intersecting paths (detected via Bentley-Ottmann sweep)
- Zero-length and duplicate segments
- Extremely small features below device resolution limits
- Open paths where closed paths are required (e.g. fill regions)
- Path coordinate range (within printable/cuttable bounds)
- Maximum node count limits

## Development

```bash
pnpm run build
pnpm run test -- --testPathPatterns=authorities\geometry-authority
```
