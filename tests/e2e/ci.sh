#!/usr/bin/env bash
# Execute dans `firebase emulators:exec` : lance Vite (mode emulateurs) puis tous les scenarios.
set -euo pipefail
cd "$(dirname "$0")/../.."
(cd apps/web && VITE_USE_EMULATORS=true pnpm exec vite --port 5173 --strictPort > /tmp/vite.log 2>&1 &)
for i in $(seq 1 60); do
  curl -sf -o /dev/null http://localhost:5173/ && break
  sleep 1
done
node tests/e2e/run-all.cjs "$@"
