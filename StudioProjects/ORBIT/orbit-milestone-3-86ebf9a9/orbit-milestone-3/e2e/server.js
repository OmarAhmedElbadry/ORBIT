// E2E-only harness. Synthetic, clearly labeled data; real Codeforces for any non-synthetic handle.
import { createApp } from '../server/src/app.js';
import { openDb, hashPw } from '../server/src/db.js';
import { MemgraphGraph } from '../server/src/graph.js';
import { fetchHistory } from '../server/src/codeforces.js';
import os from 'node:os';
import path from 'node:path';
const pw = process.env.E2E_PASSWORD;
if (!pw || !process.env.SMOKE_HANDLE || !process.env.MEMGRAPH_URL) { console.error('Set E2E_PASSWORD, SMOKE_HANDLE, MEMGRAPH_URL (or run scripts/verify.sh)'); process.exit(1); }
process.env.E2E_CATALOG ||= path.join(os.tmpdir(), 'orbit-catalog.json'); // generated per run, never committed
const db = openDb(':memory:');
const ins = db.prepare('INSERT INTO users(username,role,pw_hash,cf_handle,coach_id) VALUES(?,?,?,?,?)');
ins.run('synthetic_coach', 'coach', hashPw(pw), null, null);
ins.run('synthetic_student_a', 'student', hashPw(pw), 'synthetic_a', 1);
ins.run('synthetic_student_b', 'student', hashPw(pw), 'synthetic_b', 1);
ins.run('smoke_student', 'student', hashPw(pw), process.env.SMOKE_HANDLE, null); // live public handle, no coach, never consented
const P = (id, tags, solved, rating) => ({ id, name: `SYNTHETIC problem ${id}`, rating, tags, solved });
const synth = {
  synthetic_a: [P('SYN-1001', ['dp'], true, 900), P('SYN-1002', ['dp'], false, 1000), P('SYN-1003', ['dp'], false, 1100), P('SYN-1004', ['graphs'], true, 900), P('SYN-1005', ['graphs'], true, 1000), P('SYN-1006', ['graphs'], true, 1100), P('SYN-1007', ['math'], true, 800)],
  synthetic_b: [P('SYN-1001', ['dp'], true, 900), P('SYN-1008', ['strings'], false, 900), P('SYN-1009', ['strings'], false, 1000), P('SYN-1010', ['strings'], false, 1100)],
};
const graph = new MemgraphGraph({ url: process.env.MEMGRAPH_URL });
const { ensurePool } = await import('../server/src/pool.js');
// Fetch the public catalog ONCE; import exactly this payload and save it for the parity check.
const { cfGet } = await import('../server/src/codeforces.js');
const fs = await import('node:fs');
const payload = await cfGet('problemset.problems');
fs.writeFileSync(process.env.E2E_CATALOG, JSON.stringify(payload));
console.log('pool', await ensurePool(graph, { cf: async () => payload }));
const app = createApp({ db, graph, sessionSecret: 'e2e-' + pw, fetchHistoryImpl: async (h) => synth[h] || fetchHistory(h) });
app.use((await import('../server/node_modules/express/index.js')).default.static(new URL('../web/dist', import.meta.url).pathname));
app.listen(3001, '127.0.0.1', () => console.log('e2e up'));
