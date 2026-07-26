# Hardware-in-the-Loop Tests

## Overview

Hardware tests run against physical printers and cutters in Titan's certified test lab. These tests are not part of the standard CI pipeline but run on the lab infrastructure weekly and before every DeviceSync release.

## Lab Setup

The test lab contains:
- Roland CAMM-1 GS-24 (vinyl cutter)
- Mimaki CJV150 (print-and-cut)
- Graphtec CE7000 (precision cutter)
- HP Latex 315 (wide-format printer)
- Epson SC-S60600 (wide-format printer)

All devices are connected to a dedicated test workstation running TitanDaemon and DeviceSync.

## Test Suites

- `roland-gs24.test.ts` — Cut accuracy, HPGL streaming, status telemetry
- `mimaki-cjv150.test.ts` — Print-and-cut workflow, registration mark detection
- `graphtec-ce7000.test.ts` — TruePath accuracy test pattern
- `hp-latex-315.test.ts` — Job streaming, ink level telemetry
- `epson-s60600.test.ts` — Color profile application, print quality spot check

## Running (Lab Only)

```bash
# Must be run on the hardware test bench
$env:TITAN_LAB = 'true'; pnpm run test:hardware

# Run for a specific device
$env:TITAN_LAB = 'true'; pnpm --filter tests-hardware test -- --device=roland-gs24
```

## Adding a New Device Test

1. Ensure the device driver passes the basic DeviceSync smoke test
2. Create `tests/hardware/<device-name>.test.ts`
3. Implement the `HardwareTestSuite` interface
4. Submit a PR — hardware team will run it in the lab
