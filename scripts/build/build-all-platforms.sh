#!/usr/bin/env bash
set -euo pipefail
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
echo "📦 Building Titan Production Suite — All Platforms"
echo ""

# Build shared libs first
echo "📚 Building shared libraries..."
cd "$REPO_ROOT"
pnpm nx run-many --target=build --projects=libs/common,libs/database,libs/networking,libs/ui --parallel=4

# Build Electron apps
for app in titan-launcher titan-plotsync titan-printsync; do
  if [ -f "$REPO_ROOT/apps/$app/package.json" ]; then
    echo "⚡ Building $app..."
    cd "$REPO_ROOT"
    pnpm nx build "$app"
  fi
done

# Package installers
echo "📀 Packaging installers..."
for app in titan-launcher; do
  if [ -f "$REPO_ROOT/apps/$app/electron-builder.yml" ]; then
    echo "  Packaging $app..."
    cd "$REPO_ROOT/apps/$app"
    pnpm electron-builder --config electron-builder.yml
  fi
done

echo ""
echo "✅ Build complete. Installers in dist/installers/"
