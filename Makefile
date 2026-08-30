# Titan Production Suite — Root Build System
# This Makefile provides a unified interface for all workspace operations.
# Run `make help` for a full list of targets.

.PHONY: help setup build build-affected test test-affected test-integration \
        test-engines test-full lint lint-affected typecheck graph \
        start-all start-printsync start-plotsync \
        docker-login docker-build docker-push \
        ci ci-short clean info

# ── Default target ───────────────────────────────────────────────────────────

help:
	@echo ""
	@echo "Titan Production Suite — Available Make Targets"
	@echo "================================================"
	@echo "  setup              Install all workspace dependencies"
	@echo "  build              Build all packages"
	@echo "  build-affected     Build only changed packages"
	@echo "  test               Run all tests"
	@echo "  test-affected      Run tests for affected packages"
	@echo "  test-integration   Run integration tests"
	@echo "  test-engines       Run Rust engine tests"
	@echo "  test-full          Run complete CI test suite"
	@echo "  lint               Lint all packages"
	@echo "  lint-affected      Lint affected packages"
	@echo "  typecheck          Type check all packages"
	@echo "  graph              Display workspace dependency graph"
	@echo "  ci                 Run complete CI workflow"
	@echo "  ci-short           Run lightweight CI checks"
	@echo "  clean              Clean all build artifacts"
	@echo "  info               Display system information"
	@echo ""

# ── Setup ────────────────────────────────────────────────────────────────────

setup:
	pnpm install

# ── Build ────────────────────────────────────────────────────────────────────

build:
	pnpm run build:all

build-affected:
	pnpm run build:affected

# ── Test ─────────────────────────────────────────────────────────────────────

test:
	pnpm run test:all

test-affected:
	pnpm run test:affected

test-integration:
	pnpm run test:integration

test-engines:
	cd engines && cargo test --workspace

test-full:
	pnpm run test:ci && pnpm run test:integration && cd engines && cargo test --workspace

# ── Lint & Type Check ────────────────────────────────────────────────────────

lint:
	pnpm run lint:ci

lint-affected:
	pnpm run lint:affected

typecheck:
	pnpm run typecheck:ci

# ── Dependency Graph ─────────────────────────────────────────────────────────

graph:
	pnpm run graph

# ── Dev Servers ──────────────────────────────────────────────────────────────

start-all:
	pnpm run start:all

start-printsync:
	pnpm nx serve titan-printsync

start-plotsync:
	pnpm nx serve titan-plotsync

# ── Docker ───────────────────────────────────────────────────────────────────

SERVICES := cert-srv titanflow titandaemon devicesync synctrace colorvision production-intel updater titan-cloudsync
REGISTRY := ghcr.io/titan-suite

docker-login:
	echo "$$GHCR_TOKEN" | docker login ghcr.io -u 263titan --password-stdin

docker-build:
	@for service in $(SERVICES); do \
	  if [ -f "services/$$service/Dockerfile" ]; then \
	    echo "Building $$service..."; \
	    docker buildx build \
	      --platform linux/amd64,linux/arm64 \
	      --tag $(REGISTRY)/$$service:latest \
	      services/$$service; \
	  else \
	    echo "Skipping $$service (no Dockerfile)"; \
	  fi; \
	done

docker-push:
	@for service in $(SERVICES); do \
	  if [ -f "services/$$service/Dockerfile" ]; then \
	    echo "Pushing $$service..."; \
	    docker push $(REGISTRY)/$$service:latest; \
	  fi; \
	done

# ── CI/CD ────────────────────────────────────────────────────────────────────

ci:
	pnpm run build:ci && pnpm run test:ci && pnpm run lint:ci && pnpm run typecheck:ci

ci-short:
	pnpm run build:affected && pnpm run test:affected && pnpm run lint:affected

# ── Maintenance ──────────────────────────────────────────────────────────────

clean:
	pnpm run nx reset
	cd engines && cargo clean
	rm -rf node_modules .pnpm-store
	rm -rf dist/ dist-electron/ release/
	rm -rf .turbo .nx-cache

info:
	@echo "pnpm:  $$(pnpm --version)"
	@echo "node:  $$(node --version)"
	@echo "cargo: $$(cargo --version)"
	@echo "rust:  $$(rustc --version)"