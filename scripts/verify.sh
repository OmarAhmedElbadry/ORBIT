#!/usr/bin/env bash
# One-command verification on Linux or WSL (Ubuntu/Debian x86_64). Starts a local Memgraph on 127.0.0.1:7687,
# runs the server tests, builds the web app and runs the two-session browser test. Writes screenshots to e2e/screenshots.
# Needs: bash, curl, dpkg, python3 + libpython3 shared library, Node 22, Google Chrome (set CHROME_PATH if not /usr/bin/google-chrome).
# Contacts only 127.0.0.1, download.memgraph.com (first run) and the public Codeforces API.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
export MEMGRAPH_URL=bolt://127.0.0.1:7687
export SMOKE_HANDLE="${SMOKE_HANDLE:-Fefer_Ivan}"   # public example handle from the Codeforces API docs
export E2E_PASSWORD="$(head -c 12 /dev/urandom | od -An -tx1 | tr -d ' \n')"
export E2E_CATALOG="$(mktemp -d)/catalog.json"
PIDS=()
cleanup() { for p in "${PIDS[@]:-}"; do kill "$p" 2>/dev/null || true; done; }
trap cleanup EXIT
"$ROOT/scripts/local-memgraph.sh" > "${TMPDIR:-/tmp}/orbit-memgraph.out" 2>&1 & PIDS+=($!)
for _ in $(seq 1 90); do (exec 3<>/dev/tcp/127.0.0.1/7687) 2>/dev/null && break; sleep 1; done
sleep 2
( cd "$ROOT/server" && npm ci && env -u MEMGRAPH_URL npm test )
( cd "$ROOT/server" && MEMGRAPH_URL="$MEMGRAPH_URL" npm test )
( cd "$ROOT/web" && npm ci && npx vite build )
( cd "$ROOT/e2e" && npm ci )
cd "$ROOT/e2e"
node server.js > "${TMPDIR:-/tmp}/orbit-e2e-server.log" 2>&1 & PIDS+=($!)
for _ in $(seq 1 90); do grep -q 'e2e up' "${TMPDIR:-/tmp}/orbit-e2e-server.log" && break; sleep 2; done
node run.js
echo "ALL CHECKS PASSED. Screenshots: $ROOT/e2e/screenshots"
