#!/usr/bin/env bash
set -euo pipefail

VERSION="${1:-}"
if [ -z "$VERSION" ]; then
  echo "Usage: ./cut-release.sh --version=X.Y.Z"
  exit 1
fi
VERSION="${VERSION#--version=}"

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
echo "🏷️  Cutting Titan Release v$VERSION"
echo ""

# Validate semver
if ! echo "$VERSION" | grep -qE '^[0-9]+\.[0-9]+\.[0-9]+(-[a-z0-9.]+)?$'; then
  echo "❌ Invalid version: '$VERSION'. Must be semver (e.g. 1.2.0 or 1.2.0-beta.1)"
  exit 1
fi

# Ensure clean working tree
if ! git -C "$REPO_ROOT" diff --quiet HEAD; then
  echo "❌ Working tree is dirty. Commit or stash changes first."
  exit 1
fi

# Check we're on develop
BRANCH=$(git -C "$REPO_ROOT" rev-parse --abbrev-ref HEAD)
if [ "$BRANCH" != "develop" ]; then
  echo "⚠️  Not on develop (on '$BRANCH'). Proceeding anyway..."
fi

# Bump version in root package.json
node -e "
const fs = require('fs');
const pkg = JSON.parse(fs.readFileSync('$REPO_ROOT/package.json', 'utf8'));
pkg.version = '$VERSION';
fs.writeFileSync('$REPO_ROOT/package.json', JSON.stringify(pkg, null, 2) + '\n');
console.log('  Updated package.json → v$VERSION');
"

# Update CHANGELOG
DATE=$(date +%Y-%m-%d)
sed -i "s/## \[Unreleased\]/## [Unreleased]\n\n## [$VERSION] — $DATE/" "$REPO_ROOT/CHANGELOG.md"
echo "  Updated CHANGELOG.md"

# Create release branch
git -C "$REPO_ROOT" checkout -b "release/$VERSION"
git -C "$REPO_ROOT" add package.json CHANGELOG.md
git -C "$REPO_ROOT" commit -m "chore(release): prepare v$VERSION"

echo ""
echo "✅ Release branch 'release/$VERSION' ready."
echo "   Review changes, then run:"
echo "   git push origin release/$VERSION"
echo "   Open a PR: release/$VERSION → main"
