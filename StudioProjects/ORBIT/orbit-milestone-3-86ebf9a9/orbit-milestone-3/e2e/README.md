Two-session browser test: synthetic identities (synthetic_*, fixture problems SYN-*) plus one minimal live smoke with a public example handle.

Easiest: from the repo root, on Linux or WSL (Ubuntu/Debian x86_64):

    scripts/verify.sh

It starts a local Memgraph, runs the server tests (with and without Memgraph), builds the web app, runs this browser test and writes screenshots to `e2e/screenshots/` (git-ignored). Override Chrome with `CHROME_PATH=/path/to/chrome`.

Manual run (already have Memgraph, Chrome, `cd web && npm ci && npx vite build` and `cd e2e && npm ci`), from `e2e/`:

    export MEMGRAPH_URL=bolt://127.0.0.1:7687
    export SMOKE_HANDLE=Fefer_Ivan
    export E2E_PASSWORD="$(head -c 12 /dev/urandom | od -An -tx1 | tr -d ' \n')"
    node server.js &
    node run.js

Catalog parity compares Memgraph with the exact payload the server imported (saved to the temp dir), never with a second live fetch. Only the smoke step reads a live Codeforces user history. Passwords are random per run and never stored; the harness uses an in-memory SQLite database.
