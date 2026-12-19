import test from 'node:test';
import assert from 'node:assert/strict';
import { ensurePool } from '../src/pool.js';
test('ensurePool loads only rated problems when the catalog is empty, and skips when full', async () => {
  let saved = null;
  const graph = { poolSize: async () => 0, savePool: async (p) => { saved = p; } };
  const cf = async () => ({ problems: [{ contestId: 1, index: 'A', name: 'x', rating: 800, tags: ['dp'] }, { contestId: 1, index: 'B', name: 'y', tags: [] }] });
  assert.deepEqual(await ensurePool(graph, { cf }), { loaded: true, size: 1 });
  assert.equal(saved[0].id, '1A');
  assert.equal((await ensurePool({ poolSize: async () => 5000 }, { cf })).loaded, false);
});
