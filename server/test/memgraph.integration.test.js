import test from 'node:test';
import assert from 'node:assert/strict';
import { MemgraphGraph, problemUrl } from '../src/graph.js';
// Real Bolt round trip. Skipped (not passed) unless MEMGRAPH_URL is set.
// Uses ONLY fixture ids (SYN-T*) so it can never overwrite a real catalog node, and removes them afterwards.
const url = process.env.MEMGRAPH_URL;
test('memgraph round trip: history -> snapshot -> candidates', { skip: !url && 'MEMGRAPH_URL not set' }, async () => {
  const g = new MemgraphGraph({ url, user: process.env.MEMGRAPH_USER, password: process.env.MEMGRAPH_PASSWORD });
  const h = 'orbit_test_' + Date.now();
  const tag = 'syn-topic-' + Date.now(); // private topic so real topics are untouched too
  const staleTag = `${tag}-stale`;
  try {
    await g.savePool([{ id: 'SYN-T2', name: 'b', rating: 900, tags: [tag] }, { id: 'SYN-T3', name: 'c', rating: 1000, tags: [tag] }]);
    await g.saveHistory(h, [{ id: 'SYN-T1', name: 'a', rating: 800, tags: [tag], solved: true }, { id: 'SYN-T9', name: 'fixture', rating: 900, tags: [tag], solved: false }, { id: 'SYN-T2', name: 'old metadata', rating: 1234, tags: [staleTag], solved: false }]);
    const s = await g.snapshot(h);
    assert.deepEqual(s.topics, [{ topic: tag, attempted: 3, solved: 1, status: 'weak' }]);
    const c = await g.candidates(h, tag);
    assert.ok(c.some((p) => p.id === 'SYN-T2') && c.some((p) => p.id === 'SYN-T3'));
    assert.ok(!c.some((p) => p.id === 'SYN-T1') && !c.some((p) => p.id === 'SYN-T9')); // solved / non-catalog never returned
    assert.deepEqual(c.find((p) => p.id === 'SYN-T2'), { id: 'SYN-T2', name: 'b', rating: 900, tags: [tag], url: null });
    assert.equal(c.find((p) => p.id === 'SYN-T3').url, null); // fixtures get no Codeforces URL
    assert.equal(problemUrl('3A'), 'https://codeforces.com/problemset/problem/3/A');
  } finally {
    await g.run('MATCH (h:Handle {name:$h}) DETACH DELETE h', { h });
    await g.run("MATCH (p:Problem) WHERE p.id STARTS WITH 'SYN-T' DETACH DELETE p");
    await g.run('MATCH (t:Topic) WHERE t.name IN $names DETACH DELETE t', { names: [tag, staleTag] });
    await g.close();
  }
});
