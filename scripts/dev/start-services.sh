#!/usr/bin/env bash
set -euo pipefail
echo "🔧 Starting Titan background services..."

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

start_service() {
  local name=$1 cmd=$2
  echo "  ▶ $name"
  eval "$cmd" &
  echo $! >> /tmp/titan-pids.txt
}

# Ensure clean pid file
> /tmp/titan-pids.txt

start_service "SyncTrace"      "yarn --cwd \"$REPO_ROOT\" workspace @titan/synctrace start"
sleep 1
start_service "CertAuthority"  "yarn --cwd \"$REPO_ROOT\" workspace @titan/cert-authority start"
sleep 1
start_service "TitanFlow"      "yarn --cwd \"$REPO_ROOT\" workspace @titan/titanflow start"
sleep 1
start_service "DeviceSync"     "yarn --cwd \"$REPO_ROOT\" workspace @titan/devicesync start"
sleep 1
start_service "TitanDaemon"    "yarn --cwd \"$REPO_ROOT\" workspace @titan/titandaemon start"

echo ""
echo "✅ All services started (PIDs in /tmp/titan-pids.txt)"
echo "   Stop with: kill \$(cat /tmp/titan-pids.txt)"
echo ""
echo "   SyncTrace:     grpc://localhost:50070"
echo "   CertAuthority: grpc://localhost:50061"
echo "   TitanFlow:     grpc://localhost:50051"
echo "   DeviceSync:    grpc://localhost:50052"
echo ""
echo "Press Ctrl+C to stop all services..."
wait
