# Cert Authority

> License issuance, device certificate management, and code-signing verification.

## Overview

Cert Authority is Titan's internal public key infrastructure (PKI). It issues and verifies Titan software licenses, signs code-update packages, and manages device certificates that allow DeviceSync to trust third-party driver plugins.

## Responsibilities

- **License Issuance:** Generate signed license tokens for activated installations
- **License Verification:** Validate license tokens on startup and periodically
- **Code Signing:** Sign installer and update packages for Authenticode / macOS notarization
- **Driver Signing:** Issue certificates for Titan Certified device driver packages
- **Certificate Revocation:** CRL distribution for revoked licenses and drivers
- **Floating Licenses:** Manage concurrent-use license pools for enterprise deployments

## Tech Stack

- **Language:** Rust (crypto core using `rustls` and `rcgen`) + Node.js (API)
- **Key Store:** HSM integration for production key storage
- **IPC:** gRPC (port 50061)

## Development

```bash
pnpm run build
pnpm run test -- --testPathPatterns=authorities\cert-authority
```

> ⚠️ **Production keys are never stored in this repository.** Development uses self-signed test certificates only.
