# GitHub Actions Workflows

## Workflow Files

| File | Trigger | Purpose |
|---|---|---|
| `ci.yml` | Push to any branch | Affected build + unit tests |
| `integration.yml` | PR to `develop` | Integration + E2E tests |
| `release.yml` | Push to `main` | Build, sign, and publish installers |
| `security.yml` | Daily schedule | Dependency CVE scan + SAST |
| `hardware.yml` | Weekly schedule | Hardware-in-the-loop lab tests |
| `storybook.yml` | Push affecting `libs/ui` | Deploy Storybook preview |
