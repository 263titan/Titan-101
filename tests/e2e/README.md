# End-to-End Tests

## Overview

E2E tests cover complete user workflows from UI interaction through to device output or cloud operation. They run against a fully assembled Titan stack (all services running).

## Test Scenarios

### PlotSync Workflows
- `plotsync-import-svg.cy.ts` — Import SVG, inspect canvas, send cut job
- `plotsync-nesting.cy.ts` — Auto-nest multiple shapes, verify packing efficiency
- `plotsync-contour-cut.cy.ts` — Import print-then-cut artwork, align via PlotVision mock

### PrintSync Workflows
- `printsync-hot-folder.cy.ts` — Drop PDF into hot folder, verify queue entry
- `printsync-rip-output.cy.ts` — RIP a complex PDF, verify raster output checksum
- `printsync-color-profile.cy.ts` — Apply ICC profile, verify colour transform

### Cloud Workflows
- `cloudsync-job-submit.cy.ts` — Submit job via REST API, verify Production Manager update
- `mobilesync-push-notify.cy.ts` — Complete a job, verify push notification payload

## Running

```bash
# Start the dev stack first
pnpm nx run-many --target=serve --projects=titan-launcher,titanflow,devicesync,synctrace

# Then run Cypress
pnpm cypress open --project tests/e2e
# or headless
pnpm cypress run --project tests/e2e
```
