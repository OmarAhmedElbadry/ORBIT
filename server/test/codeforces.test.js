import test from 'node:test';
import assert from 'node:assert/strict';
import { createCodeforcesClient } from '../src/codeforces.js';

test('concurrent Codeforces requests get distinct spaced start times', async () => {
  let now = 10_000;
  const requested = [];
  const cf = createCodeforcesClient({ now: () => now });
  const opts = {
    sleep: async (ms) => { now += ms; },
    fetchImpl: async (_url, { signal }) => {
      requested.push(now);
      assert.ok(signal instanceof AbortSignal);
      return { ok: true, json: async () => ({ status: 'OK', result: [] }) };
    },
  };
  await Promise.all([cf('user.info', {}, opts), cf('user.status', {}, opts), cf('problemset.problems', {}, opts)]);
  assert.deepEqual(requested, [10_000, 12_100, 14_200]);
});

test('an upstream HTTP error rejects without poisoning the request queue', async () => {
  const cf = createCodeforcesClient();
  const minGapMs = 0;
  await assert.rejects(cf('user.info', {}, { minGapMs, fetchImpl: async () => ({ ok: false, status: 429 }) }), /HTTP 429/);
  assert.equal(await cf('user.info', {}, { minGapMs, fetchImpl: async () => ({ ok: true, json: async () => ({ status: 'OK', result: 1 }) }) }), 1);
});
