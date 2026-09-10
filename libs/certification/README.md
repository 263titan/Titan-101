# Titan Certification

> Titan Certified™ programs — print, cut, and device compliance evaluation.

## Overview

`libs/certification` (`@titan/certification`) implements the three Titan Certified™ certification programs. Each module evaluates measurements against industry criteria and returns a graded result object.

## Package Purpose

| Program | Module | Scope |
|---|---|---|
| **Titan Print Certified™** | `print-cert.ts` | G7 / Fogra print compliance: `evaluatePrintCompliance`, `runCertificationTest`, typed `CertMeasurement`/`CertCriterion`/`CertGrade`/`CertResult`/`CertSession` |
| **Titan Cut Certified™** | `cut-cert.ts` | Cutting precision test suites: `evaluateCutCompliance` (`CutTestPattern`/`CutMeasurement`/`CutCertGrade`/`CutCertResult`) |
| **Titan Device Certified™** | `device-cert.ts` | Hardware partner certification: `evaluateDeviceCompliance` (`DeviceDriverManifest`/`DeviceCriterion`/`DeviceCertGrade`/`DeviceCertResult`) |

## API Usage Examples

```ts
import { evaluatePrintCompliance, evaluateCutCompliance } from '@titan/certification';

const print = evaluatePrintCompliance(measurements, { target: 'G7' });
const cut = evaluateCutCompliance(cutTestMeasurements, criteria);
```

All evaluators are pure functions over measurement inputs — usable from servers, CLIs, or offline.

## Consumer Map

- PrintSync (ICC/DeviceLink compliance workflows)
- Production Manager certification flows
- Future: certification CLI/batch tooling

## Development

```bash
pnpm --filter @titan/certification build   # tsc --noEmit (types only; consumed at build time)
pnpm --filter @titan/certification test    # jest --passWithNoTests (suite pending)
```

## Status

Implemented (evaluation logic). Automated certification test batteries are pending test coverage — see [`docs/TODOS.md`](../../docs/TODOS.md).