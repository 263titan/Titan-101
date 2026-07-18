# ColorVision™ Service

> ICC profiling, G7/Fogra calibration, and automated color management.

## Overview

ColorVision is Titan's color science service. It drives spectrophotometers, creates and edits ICC/DeviceLink profiles, enforces G7 and Fogra compliance, manages spot color libraries, and powers PrintSync's ColorCheck QA workflows.

## Key Features

- **Device Profiling:** Create ICC profiles by reading measurement targets (IT8, ECI2002)
- **G7 Calibration:** Automate the G7 grayscale calibration workflow (Idealliance certified)
- **Fogra Compliance:** Validate print output against Fogra 39/51 standards
- **DeviceLink Profiles:** Create source-to-destination color space mappings
- **Spot Color Libraries:** Manage Pantone, HKS, and custom brand color libraries
- **White/Varnish Channel Mapping:** Map spot channels to printer white and varnish channels
- **ColorCheck:** Baseline verification tests for ISO/G7 pass/fail reporting
- **Spectrophotometer Support:** X-Rite, Barbieri, Konica Minolta instrument integration

## Tech Stack

| Layer | Technology |
|---|---|
| Color Math | `engines/titancolor` (Rust) |
| Instrument Drivers | C++ native bindings per manufacturer SDK |
| Profile Engine | LittleCMS 2 (LCMS2) |
| Service Wrapper | Node.js + TypeScript |
| IPC | gRPC (port 50055) |

## Development

```bash
pnpm nx build colorvision
pnpm nx serve colorvision
pnpm nx test colorvision
```
