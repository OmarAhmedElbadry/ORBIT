#!/usr/bin/env bash
# Isolated LOCAL Memgraph for development/tests. Bolt on 127.0.0.1 only, no auth, in-memory data under $DIR.
# Needs Linux x86_64, glibc >= 2.31, python3 with libpython3 shared lib (Ubuntu: libpython3.x). No root, no Docker.
# Usage: scripts/local-memgraph.sh   (leave running; Ctrl-C to stop), then MEMGRAPH_URL=bolt://127.0.0.1:7687 npm test
set -euo pipefail
V=3.15.0; DIR=${DIR:-/tmp/orbit-memgraph}; mkdir -p "$DIR/lib" "$DIR/data"; cd "$DIR"
[ -f mg.deb ] || curl -fL -o mg.deb "https://download.memgraph.com/memgraph/v$V/x86_64-deb/memgraph_$V-1_amd64.deb"
[ -d root ] || dpkg -x mg.deb root
PYLIB=$(ls /usr/lib/x86_64-linux-gnu/libpython3.*.so.1.0 | head -1)
ln -sf "$PYLIB" lib/libpython3.so
export LD_LIBRARY_PATH="$DIR/lib:$DIR/root/usr/lib/memgraph"
exec root/usr/lib/memgraph/memgraph --bolt-address=127.0.0.1 --bolt-port=7687 --data-directory="$DIR/data" \
  --log-file="$DIR/mg.log" --telemetry-enabled=false --query-modules-directory="$DIR/root/usr/lib/memgraph/query_modules"
