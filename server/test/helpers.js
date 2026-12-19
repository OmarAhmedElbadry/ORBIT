import { openDb, hashPw } from '../src/db.js';
import { createApp } from '../src/app.js';
import { buildSnapshot } from '../src/skills.js';

// TEST DOUBLE ONLY: in-memory stand-in for MemgraphGraph, used for fast isolated tests.
// Real graph behaviour is covered by test/memgraph.integration.test.js (needs MEMGRAPH_URL).
export class FakeGraph {
  constructor() { this.h = new Map(); this.pool = []; }
  async saveHistory(handle, problems) { this.h.set(handle, problems); }
  async snapshot(handle) {
    const m = new Map();
    for (const p of this.h.get(handle) || []) for (const t of p.tags) { const r = m.get(t) || { topic: t, attempted: 0, solved: 0 }; r.attempted++; if (p.solved) r.solved++; m.set(t, r); }
    return buildSnapshot(handle, [...m.values()], new Date('2026-12-17T10:00:00Z'));
  }
  async candidates(handle, topic) {
    const mine = this.h.get(handle) || [];
    const solved = new Set(mine.filter((p) => p.solved).map((p) => p.id));
    const rs = mine.filter((p) => p.solved && p.rating != null).map((p) => p.rating).sort((a, b) => a - b);
    const level = rs.length ? rs[Math.floor(rs.length / 2)] : 800;
    return this.pool.filter((p) => p.tags.includes(topic) && !solved.has(p.id) && p.rating != null)
      .sort((a, b) => Math.abs(a.rating - level) - Math.abs(b.rating - level) || a.id.localeCompare(b.id)).slice(0, 20).map((p) => ({ id: p.id, name: p.name, rating: p.rating, tags: p.tags, url: 'https://codeforces.com/x/' + p.id }));
  }
}
export const prob = (id, tags, solved, rating = 1200) => ({ id, name: 'P' + id, rating, tags, solved });

export async function setup({ histories = {}, fetchHistoryImpl = async (h) => histories[h] || [] } = {}) {
  const db = openDb(':memory:');
  const ins = db.prepare('INSERT INTO users(username,role,pw_hash,cf_handle,coach_id) VALUES(?,?,?,?,?)');
  ins.run('coach1', 'coach', hashPw('pw'), null, null);
  ins.run('coach2', 'coach', hashPw('pw'), null, null);
  ins.run('stuA', 'student', hashPw('pw'), 'handleA', 1);
  ins.run('stuB', 'student', hashPw('pw'), 'handleB', 1);
  const graph = new FakeGraph();
  const clock = { t: 1_000_000 };
  const app = createApp({ db, graph, sessionSecret: 'x', now: () => clock.t, fetchHistoryImpl });
  const server = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const client = () => {
    let cookie = '';
    const call = async (method, path, body) => {
      const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
      const sc = res.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
      return { status: res.status, cacheControl: res.headers.get('cache-control'), body: await res.json().catch(() => null) };
    };
    return { call, login: (u) => call('POST', '/api/login', { username: u, password: 'pw' }) };
  };
  return { db, graph, clock, client, close: () => { server.closeAllConnections(); server.close(); } };
}
