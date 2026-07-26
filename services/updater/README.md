# Titan Update Server

> Central update distribution server — code-signed releases and delta patch hosting.

## Overview

The Updater service is the cloud-side counterpart to `apps/titan-updater`. It manages release channels (stable, beta, canary), generates delta patches between versions, signs release artifacts, and serves them to client workstations. It supports staged rollouts to control blast radius of new releases.

## Key Features

- **Release Channel Management:** Stable, Beta, Canary channels with subscriber controls
- **Delta Patch Generation:** Compute binary diffs between versions using `bsdiff`
- **Code Signing:** Sign all release artifacts via Cert Authority
- **Staged Rollouts:** Target % of installations per rollout stage
- **Rollback Publication:** Publish rollback packages if a release is retracted
- **Download CDN Integration:** Push artifacts to CDN edge for fast global distribution
- **Update Manifest API:** REST API consumed by `apps/titan-updater`

## Tech Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js 20 + TypeScript |
| Storage | S3-compatible object storage |
| CDN | CloudFront / Cloudflare |
| Signing | `cert-authority` integration |
| API | REST (Express) |

## Development

```bash
pnpm --filter @titan/updater start
pnpm --filter @titan/updater test
```
