# Testing Strategy

## Overview

Titan follows a layered test pyramid: many unit tests, fewer integration tests, fewer still E2E tests. All layers run in CI on every relevant change.

## Test Layers

### 1. Unit Tests

**Tools:** Jest (TypeScript/React), Vitest (Node services), cargo test + proptest (Rust), Catch2 (C++)

**Scope:** Individual functions, classes, React components, and engine algorithms.

**Requirements:**
- Minimum 80% line coverage per package
- All public API surface covered
- Property-based tests for all geometric and color algorithms (Rust)
- React components tested with React Testing Library (behaviour, not implementation)

**Location:** `src/__tests__/` within each package.

```bash
# Run unit tests for all affected packages
pnpm nx affected --target=test

# Run with coverage
pnpm nx run-many --target=test --all -- --coverage
```

### 2. Integration Tests

**Tools:** Jest + testcontainers, grpc-mock

**Scope:** Cross-service interactions, database operations, gRPC APIs, file processing pipelines.

**Examples:**
- Submit a job to TitanFlow and verify DeviceSync receives the correct RPC call
- Import a PDF through Import Authority and verify the correct validation result
- Run a color transform through TitanColor and verify Delta-E accuracy

**Location:** `tests/integration/`

```bash
# Requires Docker for testcontainers
pnpm nx run tests-integration:test
```

### 3. End-to-End Tests

**Tools:** Cypress (Electron/web), Appium (mobile)

**Scope:** Full user workflows from UI interaction to final output.

**Critical workflows covered:**
- Login → Launch PlotSync → Import SVG → Cut job → Verify HPGL output
- Drop PDF into PrintSync hot folder → RIP → Verify raster output
- Submit job via CloudSync API → Verify Production Manager status update

**Location:** `tests/e2e/`

```bash
pnpm nx run tests-e2e:cypress
pnpm nx run tests-e2e:appium
```

### 4. Hardware-in-the-Loop Tests

**Scope:** Real device communication via DeviceSync with certified hardware in the test lab.

**Location:** `tests/hardware/`

These tests run weekly on the hardware test bench, not on every CI push. Required before any DeviceSync or driver release.

### 5. Performance Tests

**Tools:** k6 (service load), custom Rust benchmarks (engine performance)

**Key benchmarks:**
- TitanRIPpen: Rasterize a complex A1 PDF in < 30 seconds (8-core)
- TitanGeometry: Boolean union of 10,000 paths in < 100ms
- TitanFlow: Handle 500 concurrent job submissions without queue backup

**Location:** `tests/integration/perf/`

## Test Data

Test fixtures live in `tests/fixtures/`:
- Sample PDFs (simple, complex, PDF/X-4, corrupted)
- SVG and EPS files (clean and malformed)
- ICC profiles (sRGB, CMYK, custom)
- Font files (OTF, TTF, with varying embedding permissions)

## Coverage Reporting

Coverage is collected per package and aggregated in CI. PRs that reduce coverage below the 80% threshold will fail the quality gate.

## Shared Test Mock

A shared mock for `@titan/common` is available at `libs/common/__mocks__/@titan/common.ts`. Import it in test files that depend on common utilities to avoid duplicating mock setup.

## Current Test Counts

- **Rust tests:** 340 (across 9 engines)
- **TypeScript tests:** 231 (unit + integration)
