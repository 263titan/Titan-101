#!/usr/bin/env bash
set -euo pipefail
echo "🚀 Titan Production Suite — Dev Environment Setup"
echo "=================================================="

# Check prerequisites
command -v node  >/dev/null 2>&1 || { echo "❌ Node.js 20+ required. Install from https://nodejs.org"; exit 1; }
command -v yarn  >/dev/null 2>&1 || { echo "❌ Yarn required: npm install -g yarn"; exit 1; }
command -v cargo >/dev/null 2>&1 || { echo "❌ Rust required: https://rustup.rs"; exit 1; }
command -v cmake >/dev/null 2>&1 || { echo "⚠️  CMake not found — C++ engine (titanrippen) won't build"; }
command -v docker>/dev/null 2>&1 || { echo "⚠️  Docker not found — dev databases won't start"; }

NODE_VER=$(node -v | sed 's/v//' | cut -d. -f1)
if [ "$NODE_VER" -lt 20 ]; then echo "❌ Node.js 20+ required (found v$NODE_VER)"; exit 1; fi

echo ""
echo "📦 Installing npm dependencies..."
yarn install --frozen-lockfile

echo ""
echo "🦀 Building Rust engines..."
cd engines && cargo build --workspace 2>&1 | tail -5 && cd ..

echo ""
echo "🐳 Starting dev infrastructure (PostgreSQL + Redis)..."
if command -v docker >/dev/null 2>&1; then
  docker compose -f scripts/dev/docker-compose.dev.yml up -d
  echo "   PostgreSQL: localhost:5432 (titan/titan)"
  echo "   Redis:      localhost:6379"
else
  echo "   Skipped (Docker not available)"
fi

echo ""
echo "🔑 Generating dev certificates..."
mkdir -p ~/.titan/cert-authority/keys
echo "   Dev certificates will be auto-generated on first CertAuthority startup"

echo ""
echo "✅ Setup complete!"
echo ""
echo "   Start all services:  yarn start:all"
echo "   Start the launcher:  yarn nx serve titan-launcher"
echo "   Run all tests:       yarn test"
echo "   View dependency graph: yarn graph"
