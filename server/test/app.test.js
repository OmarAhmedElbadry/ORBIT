import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, prob } from './helpers.js';
import { classifyTopic } from '../src/skills.js';

const dpA = [prob('1A', ['dp'], true), prob('2A', ['dp'], false), prob('3A', ['dp'], false), prob('4A', ['math'], true)];

test('insufficient evidence is never weak; DP regression (3 attempts, 1 solved)', () => {
  assert.equal(classifyTopic({ attempted: 2, solved: 0 }), 'insufficient');
  assert.equal(classifyTopic({ attempted: 3, solved: 1 }), 'weak');
});

test('auth: anonymous and wrong-role denied', async () => {
  const s = await setup();
  const anon = s.client();
  assert.equal((await anon.call('GET', '/api/coach/matrix')).status, 401);
  const st = s.client(); await st.login('stuA');
  assert.equal((await st.call('GET', '/api/coach/matrix')).status, 403);
  const co = s.client(); await co.login('coach1');
  assert.equal((await co.call('POST', '/api/student/consent')).status, 403);
  assert.equal((await anon.login('stuA')).status, 200);
  assert.equal((await s.client().call('POST', '/api/login', { username: 'stuA', password: 'bad' })).status, 401);
  s.close();
});

test('consent flow: no data before opt-in, same snapshot after, revoke effective next read', async () => {
  const s = await setup({ histories: { handleA: dpA, handleB: dpA } });
  const a = s.client(), b = s.client(), co = s.client();
  await a.login('stuA'); await b.login('stuB'); await co.login('coach1');
  const sync = await a.call('POST', '/api/student/sync');
  assert.equal(sync.status, 200);
  await b.call('POST', '/api/student/sync');
  assert.equal((await co.call('GET', '/api/coach/matrix')).body.students.length, 0);
  assert.equal((await a.call('GET', '/api/student/coach')).body.coach, 'coach1');
  await a.call('POST', '/api/student/consent');
  const m = (await co.call('GET', '/api/coach/matrix')).body;
  assert.deepEqual(m.students.map((x) => x.student), ['stuA']); // stuB did not opt in
  const own = (await a.call('GET', '/api/student/skills')).body;
  assert.deepEqual(m.students[0].snapshot, own.snapshot); // identical timed snapshot, both views
  const dp = m.students[0].snapshot.topics.find((t) => t.topic === 'dp');
  assert.equal(dp.status, 'weak');
  assert.equal(m.students[0].snapshot.topics.find((t) => t.topic === 'math').status, 'insufficient');
  assert.ok(!own.gaps.some((g) => g.topic === 'math')); // insufficient not in gap ranking
  await a.call('DELETE', '/api/student/consent');
  assert.equal((await co.call('GET', '/api/coach/matrix')).body.students.length, 0);
  s.close();
});

test('another coach never sees a student; consent is coach-specific', async () => {
  const s = await setup({ histories: { handleA: dpA } });
  const a = s.client(), c2 = s.client();
  await a.login('stuA'); await c2.login('coach2');
  await a.call('POST', '/api/student/sync'); await a.call('POST', '/api/student/consent');
  assert.equal((await c2.call('GET', '/api/coach/matrix')).body.students.length, 0);
  // reassigning student to another coach invalidates old consent
  s.db.prepare('UPDATE users SET coach_id=2 WHERE username=?').run('stuA');
  const c1 = s.client(); await c1.login('coach1');
  assert.equal((await c1.call('GET', '/api/coach/matrix')).body.students.length, 0);
  assert.equal((await c2.call('GET', '/api/coach/matrix')).body.students.length, 0); // no consent given to coach2
  s.close();
});

test('recommendations: <=3, deterministic, unsolved only, with reasons', async () => {
  const s = await setup({ histories: { handleA: dpA } });
  s.graph.pool = [prob('1A', ['dp'], false, 800), prob('9Z', ['dp'], false, 900), prob('8Y', ['dp'], false, 900), prob('7X', ['math'], false, 700)];
  const a = s.client(); await a.login('stuA'); await a.call('POST', '/api/student/sync');
  const r1 = (await a.call('GET', '/api/student/skills')).body.recommendations;
  const r2 = (await a.call('GET', '/api/student/skills')).body.recommendations;
  assert.deepEqual(r1, r2);
  assert.ok(r1.length <= 3 && r1.length >= 1);
  assert.ok(!r1.some((p) => p.id === '1A')); // solved by handleA
  assert.ok(r1.every((p) => p.reason.includes('dp')));
  s.close();
});

test('sync cooldown rate-limits repeated syncs', async () => {
  const s = await setup({ histories: { handleA: dpA } });
  const a = s.client(); await a.login('stuA');
  assert.equal((await a.call('POST', '/api/student/sync')).status, 200);
  assert.equal((await a.call('POST', '/api/student/sync')).status, 429);
  s.clock.t += 61_000;
  assert.equal((await a.call('POST', '/api/student/sync')).status, 200);
  s.close();
});

test('recommendations pick problems near the student level, not the easiest', async () => {
  const hist = [prob('1A', ['math'], true, 1500), prob('2A', ['math'], true, 1500), prob('3A', ['dp'], true, 1500), prob('4A', ['dp'], false, 1500), prob('5A', ['dp'], false, 1500)];
  const s = await setup({ histories: { handleA: hist } });
  s.graph.pool = [prob('8A', ['dp'], false, 800), prob('9A', ['dp'], false, 1500), prob('7A', ['dp'], false, 2800)];
  const a = s.client(); await a.login('stuA'); await a.call('POST', '/api/student/sync');
  const r = (await a.call('GET', '/api/student/skills')).body.recommendations;
  assert.equal(r[0].id, '9A');
  s.close();
});


test('a pending sync is not duplicated and failure releases the lock', async (t) => {
  let started, finish;
  const entered = new Promise((resolve) => { started = resolve; });
  const finishFetch = new Promise((resolve, reject) => { finish = reject; });
  let calls = 0;
  const s = await setup({ fetchHistoryImpl: async () => {
    if (++calls === 1) { started(); return finishFetch; }
    return dpA;
  } });
  t.after(s.close);
  const a = s.client(), second = s.client();
  await a.login('stuA'); await second.login('stuA');
  const first = a.call('POST', '/api/student/sync');
  await entered;
  try {
    const current = await second.call('POST', '/api/student/sync');
    assert.equal(current.status, 409);
    assert.equal(current.body.error, 'sync_in_progress');
    assert.equal(calls, 1);
  } finally { finish(new Error('internal upstream detail')); }
  const failed = await first;
  assert.equal(failed.status, 502);
  assert.deepEqual(failed.body, { error: 'sync_failed' });
  assert.equal((await second.call('POST', '/api/student/sync')).status, 200);
  assert.equal(calls, 2);
});

test('recommendation failure preserves the saved snapshot and coach reads are not cached', async (t) => {
  const s = await setup({ histories: { handleA: dpA } });
  t.after(s.close);
  const a = s.client(), coach = s.client();
  await a.login('stuA'); await coach.login('coach1');
  const sync = await a.call('POST', '/api/student/sync');
  s.graph.candidates = async () => { throw new Error('graph unavailable'); };
  const skills = await a.call('GET', '/api/student/skills');
  assert.equal(skills.status, 200);
  assert.deepEqual(skills.body.snapshot, sync.body.snapshot);
  assert.deepEqual(skills.body.recommendations, []);
  assert.equal(skills.body.recommendationError, true);
  assert.equal((await coach.call('GET', '/api/coach/matrix')).cacheControl, 'no-store');
});
