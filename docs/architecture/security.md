# Security Architecture

## Trust Model

Titan operates on a layered trust model:

```
┌──────────────────────────────────────────────┐
│  EXTERNAL (untrusted)                        │
│  Incoming files, webhooks, user uploads      │
└──────────────────────┬───────────────────────┘
                       │  Authority validation
┌──────────────────────▼───────────────────────┐
│  INTERNAL (trusted)                          │
│  Titan services, engines, signed drivers     │
└──────────────────────────────────────────────┘
```

All data crossing the external → internal boundary passes through an Authority module.

## Authentication & Authorisation

- **SSO:** OAuth2 / OpenID Connect via Titan Launcher (PKCE for desktop, auth code for web)
- **Session Tokens:** Short-lived JWTs (15 min access, 7 day refresh)
- **RBAC:** Three built-in roles: `operator`, `supervisor`, `admin`. Custom roles configurable in enterprise.
- **Service-to-Service:** mTLS with certificates issued by Cert Authority

## Data Protection

| Data Category | Protection |
|---|---|
| Credentials & tokens | AES-256-GCM, OS keychain |
| Job files (local) | Filesystem permissions + optional AES encryption |
| Job files (cloud) | TLS in transit, AES-256 at rest in S3 |
| License keys | Signed JWT, validated against Cert Authority |
| Audit logs | Append-only, SHA-256 chained (tamper-evident) |
| Telemetry (cloud) | Anonymised before upload; opt-in only |

## Code Signing

- **Windows:** Authenticode EV certificate
- **macOS:** Apple Developer ID + Notarization
- **Linux:** GPG-signed `.deb` / `.rpm` packages
- **Driver packages (`.ttd`):** Titan Cert Authority signature (ECDSA P-256)

## Vulnerability Management

- SAST (static analysis) runs on every CI push
- Dependency CVE scan runs on every merge to `develop`
- Penetration testing conducted before each major release
- 30-day responsible disclosure policy for reported vulnerabilities
