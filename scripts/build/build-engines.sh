#!/usr/bin/env bash
set -euo pipefail
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
echo "🦀 Building Rust engines..."
cd "$REPO_ROOT/engines"
cargo build --release --workspace
echo ""
echo "⚙️  Building C++ RIP engine..."
cd "$REPO_ROOT/engines/titanrippen"
cmake -B build -S . -DCMAKE_BUILD_TYPE=Release -DCMAKE_EXPORT_COMPILE_COMMANDS=ON
cmake --build build --parallel "$(nproc 2>/dev/null || sysctl -n hw.ncpu 2>/dev/null || echo 4)"
echo ""
echo "✅ All engines built"
echo "   Rust: $REPO_ROOT/engines/target/release/"
echo "   C++:  $REPO_ROOT/engines/titanrippen/build/"
