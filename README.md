<<<<<<< HEAD
# ORBIT
Codeforces skill map for students, with an opt-in coach matrix. Written during the BATU Judge Hackathon sprint.

Stack: Node/Express, Memgraph (skill graph, Bolt, server-side only), SQLite (accounts, sessions, consent), React + Vite + Tailwind (web).

## Verify on Linux or WSL

From the repository root, run:

```bash
scripts/verify.sh
```

This installs the locked dependencies, starts an isolated development Memgraph, runs server tests with and without Memgraph, builds the web app, and exercises student and coach flows in Chrome. It uses synthetic demo identities plus one public Codeforces example for the live smoke. Screenshots go to `e2e/screenshots/` (git-ignored). See [browser test details](e2e/README.md).

Needs bash, curl, dpkg, python3 with libpython3, Node 22, and Google Chrome. Set `CHROME_PATH` if Chrome isn't at `/usr/bin/google-chrome`. Verified on Ubuntu 22.04 x86_64; WSL itself was not tested. Without `MEMGRAPH_URL`, `npm test` in `server/` skips the Bolt round trip explicitly.

## Open the app locally for a demo

Use an empty, disposable SQLite file for the demo. All three terminals start at the repository root. The local Memgraph is unauthenticated and bound to loopback; do not expose it or this demo setup to a network.

1. Run `scripts/local-memgraph.sh` in terminal one and leave it running.
2. In terminal two, start the API with team-agreed Codeforces demo handles. Enter a throwaway demo password when prompted; never reuse a personal password. This creates `student1`, `student2`, and `coach` with that local-only password.

```bash
cd server
npm ci
export MEMGRAPH_URL=bolt://127.0.0.1:7687
export SQLITE_FILE="$(mktemp -d)/orbit-demo.sqlite"
export SESSION_SECRET="$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')"
read -rp 'Codeforces demo handle 1: ' DEMO_HANDLE_A
read -rp 'Codeforces demo handle 2: ' DEMO_HANDLE_B
read -rsp 'Throwaway local demo password: ' SEED_PASSWORD; printf '\n'
SEED_PASSWORD="$SEED_PASSWORD" DEMO_HANDLE_A="$DEMO_HANDLE_A" DEMO_HANDLE_B="$DEMO_HANDLE_B" node src/seed.js
unset SEED_PASSWORD
npm start
```

3. In terminal three run `cd web && npm ci && npm run dev -- --host 127.0.0.1`. Open the localhost address Vite prints. The Vite server proxies `/api` to port 3001.
4. To demonstrate consent, sign in as `student1` and sync Codeforces. Share with `coach`, then sign in as `coach` in a separate browser profile and refresh the practice matrix. Revoke from the student view and refresh the coach matrix again. Only the opted-in student should appear, and their row should disappear after revocation.

Sync uses only the public Codeforces API, rate limited within the server process. Fewer than 3 attempted problems is "insufficient data", never weak. Coach reads check consent in SQLite each time. The demo requires a network connection for catalog import and live history sync. Catalog loading may take a moment; if loading fails, restart the API to try again. Fixtures use `SYN-` ids and are never recommended or linked.

## Windows / macOS
Not tested. `scripts/local-memgraph.sh` is Linux-only. Run Memgraph with Docker instead (`docker run -p 127.0.0.1:7687:7687 memgraph/memgraph`, see https://memgraph.com/docs/getting-started/install-memgraph/docker), set `MEMGRAPH_URL=bolt://127.0.0.1:7687`, and follow the manual steps in `e2e/README.md`. Node and the Chrome path (`CHROME_PATH`) are your responsibility there.
=======
"# ORBIT" 
>>>>>>> 3bcbdee839cc8b2b3fd8ab879215902f80f104b9
