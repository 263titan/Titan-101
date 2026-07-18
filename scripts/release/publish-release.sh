#!/usr/bin/env bash
set -euo pipefail
VERSION="${1:-}"
ROLLOUT="${2:-10}"
if [ -z "$VERSION" ]; then echo "Usage: ./publish-release.sh --version=X.Y.Z [--rollout=N]"; exit 1; fi
VERSION="${VERSION#--version=}"; ROLLOUT="${ROLLOUT#--rollout=}"
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
echo "🚀 Publishing Titan v$VERSION (rollout: ${ROLLOUT}%)"

git -C "$REPO_ROOT" tag -a "v$VERSION" -m "Release v$VERSION"
git -C "$REPO_ROOT" push origin "v$VERSION"
echo "  Tag v$VERSION pushed — CI will build and sign all installers"
echo "  Monitor: https://github.com/titan-suite/TitanMonorepo/actions"
echo ""
echo "  Rollout at ${ROLLOUT}% — update server will serve to ${ROLLOUT}% of installations."
echo "  Increase with: ./scripts/release/set-rollout.sh --version=$VERSION --percent=50"
