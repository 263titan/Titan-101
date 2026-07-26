# Driver Authority

> Device driver signing, verification, and trust enforcement.

## Overview

Driver Authority ensures that only cryptographically signed, Titan-verified device drivers are loaded by DeviceSync. It maintains the driver trust store, verifies driver package signatures before installation, and provides runtime verification APIs.

## Responsibilities

- Verify `.ttd` (Titan Trusted Driver) package signatures
- Maintain the driver trust store (allowed signers and revoked drivers)
- Issue driver signing certificates to Titan Certified hardware partners
- Runtime integrity checks on loaded driver WASM modules

## Development

```bash
pnpm run build
pnpm run test -- --testPathPatterns=authorities\driver-authority
```
