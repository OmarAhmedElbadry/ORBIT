# ORBIT
Codeforces skill map for students, with an opt-in coach matrix. Written during the BATU Judge Hackathon sprint.

Stack: Node/Express, Memgraph (skill graph, Bolt, server-side only), SQLite (accounts, sessions, consent), React + Vite + Tailwind (web).

## Server
    cd server && npm ci && npm test            # 8 pass, 1 skipped without Memgraph
Local isolated Memgraph on Linux/WSL (no Docker/root, 127.0.0.1 only): `scripts/local-memgraph.sh`, then `MEMGRAPH_URL=bolt://127.0.0.1:7687 npm test` (9 pass).
Run: `MEMGRAPH_URL=bolt://host:7687 SESSION_SECRET=... node src/index.js` (loads the public problem catalog once). Demo accounts: `src/seed.js`.

## Web and browser test
    cd web && npm ci && npx vite build
See `e2e/README.md` (synthetic identities, two-session browser test, minimal live smoke).

Rules: sync uses only the public Codeforces API, rate limited. Fewer than 3 attempted problems is "insufficient data", never weak. Coach reads only consented students; consent is checked in SQL on every request. Fixtures use `SYN-` ids and are never recommended or linked.

## Verify everything (Linux or WSL)
    scripts/verify.sh
Needs bash, curl, dpkg, python3 with libpython3, Node 22 and Google Chrome. Verified on Ubuntu 22.04 x86_64 only.

## Windows / macOS
Not tested. `scripts/local-memgraph.sh` is Linux-only. Run Memgraph with Docker instead (`docker run -p 127.0.0.1:7687:7687 memgraph/memgraph`, see https://memgraph.com/docs/getting-started/install-memgraph/docker), set `MEMGRAPH_URL=bolt://127.0.0.1:7687`, and follow the manual steps in `e2e/README.md`. Node and the Chrome path (`CHROME_PATH`) are your responsibility there.
