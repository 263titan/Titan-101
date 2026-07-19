# Titan Production Suite Build System

This directory contains the Makefile for building and managing the Titan Production Suite monorepo.

## Purpose

The Makefile provides a unified interface for common development and deployment tasks, reducing the need to remember different pnpm/nx/cargo commands for routine operations.

## Installation and Setup

### Prerequisites
```bash
# Ensure you have the following tools installed:
# - bash (macOS/Linux) or Git Bash (Windows)
# - node.js (v20+)
# - pnpm (v10+)
# - Rust (v1.85+)
# - Docker (for production deployment)
# - cargo (for Rust engine testing)
```

### Initial Setup
```bash
# Clone the repository
git clone https://github.com/263titan/Titan-101.git
cd Titan-101

# The Makefile will be automatically available after this setup
```

## Build Targets

### Development Targets

**`make setup`** - Install dependencies
```bash
pnpm install
```

**`make build`** - Build all packages
```bash
pnpm run build:all
```

**`make build:affected`** - Build only changed packages
```bash
pnpm run build:affected
```

**`make test`** - Run all tests
```bash
pnpm run test:all
```

**`make test:affected`** - Run tests for affected packages
```bash
pnpm run test:affected
```

**`make lint`** - Lint all packages
```bash
pnpm run lint:ci
```

**`make lint:affected`** - Lint affected packages
```bash
pnpm run lint:affected
```

**`make typecheck`** - Type check all packages
```bash
pnpm run typecheck:ci
```

**`make graph`** - Display workspace dependency graph
```bash
pnpm run graph
```

### Testing Targets

**`make test:integration`** - Run integration tests
```bash
pnpm run test:integration
```

**`make test:engines`** - Run Rust engine tests
```bash
cd engines && cargo test --workspace
```

**`make test:full`** - Run complete CI test suite
```bash
pnpm run test:ci && pnpm run test:integration && cd engines && cargo test --workspace
```

### Development Server Targets

**`make start:all`** - Start all services
```bash
pnpm run start:all
```

**`make start:titan-printsync`** - Start PrintSync application
```bash
pnpm nx serve titan-printsync
```

**`make start:titan-plotsync`** - Start PlotSync application
```bash
pnpm nx serve titan-plotsync
```

### Production Targets

**`make docker:login`** - Login to container registry
```bash
echo "$$GHCR_TOKEN" | docker login ghcr.io -u 263titan --password-stdin
```

**`make docker:build:all`** - Build all Docker images
```bash
for service in titanflow titandaemon devicesync synctrace colorvision production-intel updater titan-cloudsync; do
  if [ -f "services/$service/Dockerfile" ]; then
    echo "Building $service..."
    docker buildx build \
      --platform linux/amd64,linux/arm64 \
      --tag ghcr.io/titan-suite/$service:latest \
      services/$service
  else
    echo "Skipping $service (no Dockerfile)"
  fi
done
```

**`make docker:push:all`** - Push all Docker images to registry
```bash
for service in titanflow titandaemon devicesync synctrace colorvision production-intel updater titan-cloudsync; do
  if [ -f "services/$service/Dockerfile" ]; then
    echo "Pushing $service..."
    docker push ghcr.io/titan-suite/$service:latest
done
```

### CI/CD Targets

**`make ci`** - Run complete CI workflow
```bash
pnpm run build:ci && pnpm run test:ci && pnpm run lint:ci && pnpm run typecheck:ci
```

**`make ci:short`** - Run lightweight CI checks
```bash
pnpm run build:affected && pnpm run test:affected && pnpm run lint:affected
```

### Maintenance Targets

**`make clean`** - Clean build artifacts
```bash
pnpm run nx reset
cd engines && cargo clean
rm -rf node_modules .pnpm-store
rm -rf dist/ dist-electron/ release/
rm -rf .turbo .nx-cache
```

**`make info`** - Display system information
```bash
pnpm --version
node --version
cargo --version
echo "Node.js $$NODE_VERSION"
echo "Rust $$
"