# Security Policy

## Supported Versions

| Version | Supported |
|---|---|
| Latest stable | ✅ Security patches |
| Previous minor | ✅ Critical patches only |
| Older versions | ❌ Not supported |

## Reporting a Vulnerability

**Do not open a public GitHub issue for security vulnerabilities.**

Email `security@titan-suite.com` with:

1. **Summary** — brief description of the vulnerability
2. **Affected component** — which app, service, or engine is affected
3. **Reproduction steps** — minimal steps to trigger the issue
4. **Impact** — what an attacker could achieve
5. **Suggested fix** — optional, but appreciated

We will:
- Acknowledge your report within **48 hours**
- Provide an estimated fix timeline within **5 business days**
- Release a patch within **7 days** of confirming a critical vulnerability
- Credit you in the release notes (unless you prefer anonymity)

## Security Architecture

- All network traffic is **TLS 1.3** encrypted
- Authentication uses **OAuth2 / OpenID Connect** with short-lived tokens
- Sensitive data (credentials, licenses) is **AES-256 encrypted at rest**
- Installers and updates are **code-signed** via the Titan Cert Authority
- Role-based access control separates operator, supervisor, and admin permissions
- All incoming files are validated by the **Import Authority** before processing
- SAST scanning runs on every CI pipeline via integrated tooling
- Dependencies are scanned for CVEs on every merge to `develop`
