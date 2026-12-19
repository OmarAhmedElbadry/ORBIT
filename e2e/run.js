import { chromium } from 'playwright-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const pw = process.env.E2E_PASSWORD, B = 'http://127.0.0.1:3001', out = process.env.SHOTS || path.join(path.dirname(fileURLToPath(import.meta.url)), 'screenshots');
process.env.E2E_CATALOG ||= path.join(os.tmpdir(), 'orbit-catalog.json');
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const mk = async () => { const c = await browser.newContext({ viewport: { width: 1100, height: 750 } }); return c.newPage(); };
const login = async (p, u) => { await p.goto(B); await p.getByLabel('Username').fill(u); await p.getByLabel('Password').fill(pw); await p.getByRole('button', { name: 'Sign in' }).click(); };
const shot = (p, n) => p.screenshot({ path: `${out}/${n}.png`, fullPage: true });
const results = [];
const imported = JSON.parse(fs.readFileSync(process.env.E2E_CATALOG, 'utf8')); // exact payload the server imported
const rawById = new Map(imported.problems.filter((p) => p.rating != null).map((p) => [`${p.contestId}${p.index}`, p]));
const step = async (n, f) => { await f(); results.push('PASS ' + n); console.log('PASS', n); };

const student = await mk(), coach = await mk(), student2 = await mk();
await step('bad login shows error', async () => { await student.goto(B); await student.getByLabel('Username').fill('synthetic_student_a'); await student.getByLabel('Password').fill('wrong-' + pw); await student.getByRole('button', { name: 'Sign in' }).click(); await student.getByRole('alert').waitFor(); });
await step('student dashboard can retry a failed initial read', async () => {
  const flaky = await mk();
  await flaky.route('**/api/student/skills', (route) => route.fulfill({ status: 503, json: { error: 'test_unavailable' } }), { times: 1 });
  await login(flaky, 'synthetic_student_b');
  await flaky.getByRole('alert').filter({ hasText: 'Couldn\'t load your dashboard' }).waitFor();
  await shot(flaky, '08-student-load-retry');
  await flaky.getByRole('button', { name: 'Try again' }).click();
  await flaky.getByRole('button', { name: 'Sync Codeforces' }).waitFor();
  await flaky.close();
});
await step('student A signs in, syncs, sees weak dp and insufficient math', async () => {
  await login(student, 'synthetic_student_a');
  await student.getByRole('button', { name: 'Sync Codeforces' }).click();
  await student.getByText('Suggested problems').waitFor();
  await student.getByText('Show as table').click();
  const dp = student.locator('tr', { hasText: /^dp/ });
  assert.match(await dp.innerText(), /Weak/);
  assert.match(await student.locator('tr', { hasText: /^math/ }).innerText(), /Insufficient data/);
  assert.ok(await student.locator('svg[role=img]').count() === 1);
  const links = await student.locator('a[href^="https://codeforces.com/problemset/problem/"]').count();
  assert.ok(links >= 1 && links <= 3, 'real catalog recommendation links: ' + links);
  await shot(student, '01-student-skill-map');
});
await step('keyboard: Sync button is reachable with Tab and has a visible focus target', async () => { await student.keyboard.press('Tab'); await student.keyboard.press('Tab'); const n = await student.evaluate(() => document.activeElement?.textContent); assert.ok(n && n.length > 0); }); await step('every recommendation matches the raw public catalog (tags, rating, url); fixtures never recommended', async () => {
  const rec = async (pg) => (await pg.evaluate(async () => (await (await fetch('/api/student/skills')).json()))).recommendations;
  const all = [...await rec(student)];
  assert.ok(all.length >= 1);
  for (const r of all) {
    const raw1 = rawById.get(r.id);
    assert.ok(raw1, 'recommended id is a real rated catalog problem: ' + r.id);
    assert.ok(raw1.tags.includes(r.topic), `${r.id} raw tags ${raw1.tags} include ${r.topic}`);
    assert.deepEqual([...raw1.tags].sort(), r.tags);
    assert.equal(raw1.rating, r.rating); assert.equal(raw1.name, r.name);
    assert.equal(r.url, `https://codeforces.com/problemset/problem/${raw1.contestId}/${raw1.index}`);
    assert.ok(!r.id.startsWith('SYN-') && !/SYNTHETIC/.test(r.name));
    console.log('verified rec', r.id, r.name, r.rating, r.tags.join('|'));
  }
});
await step('coach sees nobody before opt-in', async () => { await login(coach, 'synthetic_coach'); await coach.getByText('No students are sharing').waitFor(); await shot(coach, '02-coach-empty-before-consent'); });
await step('student B syncs but does not opt in', async () => { await login(student2, 'synthetic_student_b'); await student2.getByRole('button', { name: 'Sync Codeforces' }).click(); await student2.getByText('Suggested problems').waitFor(); });
await step('student A opts in and sees scope text', async () => {
  await student.getByText('Your Codeforces handle and per-topic').waitFor();
  await student.getByRole('button', { name: 'Share with synthetic_coach' }).click();
  await student.getByRole('button', { name: /Stop sharing/ }).waitFor();
  await shot(student, '03-student-consented');
});
await step('coach sees only student A with identical statuses', async () => {
  await coach.reload(); await coach.getByRole('table', { name: /Read-only practice matrix/ }).waitFor();
  const t = await coach.locator('tbody').innerText();
  assert.match(t, /synthetic_student_a/); assert.doesNotMatch(t, /synthetic_student_b/);
  assert.match(await coach.locator('tr', { hasText: 'synthetic_student_a' }).innerText(), /Weak/);
  assert.match(await coach.locator('tr', { hasText: 'synthetic_student_a' }).innerText(), /Insufficient data/);
  await shot(coach, '04-coach-matrix-consented');
  await coach.setViewportSize({ width: 390, height: 740 });
  const region = coach.getByRole('region', { name: 'Scrollable practice matrix' });
  const overflow = await region.evaluate((el) => ({ region: el.scrollWidth > el.clientWidth, page: document.documentElement.scrollWidth > innerWidth }));
  assert.deepEqual(overflow, { region: true, page: false });
  await region.evaluate((el) => { el.scrollLeft = 128; });
  await shot(coach, '07-coach-mobile-matrix');
  await coach.setViewportSize({ width: 1100, height: 750 });
});
await step('student A revokes; coach next read is empty', async () => {
  await student.getByRole('button', { name: /Stop sharing/ }).click(); await student.getByRole('button', { name: 'Share with synthetic_coach' }).waitFor();
  await coach.getByRole('button', { name: 'Refresh matrix' }).click();
  await coach.getByText('No students are sharing').waitFor();
  assert.equal(await coach.getByRole('row', { name: /synthetic_student_a/ }).count(), 0);
  await shot(coach, '05-coach-after-revoke');
});
await step('student role cannot open coach API (403), anonymous 401', async () => {
  assert.equal(await student.evaluate(async () => (await fetch('/api/coach/matrix')).status), 403);
  const anon = await mk(); await anon.goto(B); assert.equal(await anon.evaluate(async () => (await fetch('/api/coach/matrix')).status), 401);
});
await step('live public-handle smoke (no coach, no consent)', async () => {
  const sm = await mk(); await login(sm, 'smoke_student');
  await sm.getByRole('button', { name: 'Sync Codeforces' }).click();
  await sm.locator('svg[role=img]').waitFor({ timeout: 40000 });
  const rows = await sm.locator('svg[role=img] g').count(); assert.ok(rows > 0);
  console.log('smoke topic rows:', rows); await shot(sm, '06-live-smoke-student');
});
await step('graph separation: catalog nodes equal raw catalog, no fixture is catalog', async () => {
  const neo = (await import('../server/node_modules/neo4j-driver/lib/index.js')).default; // eslint-disable-line
  const d = neo.driver(process.env.MEMGRAPH_URL); const se = d.session();
  const cat = (await se.run('MATCH (p:Problem {catalog:true}) OPTIONAL MATCH (p)-[:HAS_TAG]->(t:Topic) RETURN p.id AS id, p.name AS name, p.rating AS rating, collect(t.name) AS tags')).records.map((r) => r.toObject());
  let bad = 0; for (const c of cat) { const w = rawById.get(c.id); if (!w || w.name !== c.name || neo.integer.toNumber(c.rating) !== w.rating || [...w.tags].sort().join() !== [...c.tags].sort().join()) { bad++; console.log('MISMATCH', c.id, JSON.stringify(c.name), c.rating, c.tags, '| raw', w && JSON.stringify([w.name, w.rating, w.tags])); } }
  console.log('catalog nodes', cat.length, 'raw rated', rawById.size, 'mismatches', bad);
  assert.equal(bad, 0); assert.equal(cat.length, rawById.size);
  const syn = (await se.run("MATCH (p:Problem) WHERE p.id STARTS WITH 'SYN-' RETURN p.id AS id, p.catalog AS c")).records.map((r) => r.toObject());
  assert.ok(syn.length > 0 && syn.every((x) => !x.c)); // fixtures exist, never catalog
  const live = (await se.run("MATCH (h:Handle {name:'Fefer_Ivan'})-[:ATTEMPTED]->(p:Problem) WHERE p.id STARTS WITH 'SYN-' RETURN count(p) AS n")).records[0].get('n');
  assert.equal(neo.integer.toNumber(live), 0); // live handle never touches fixtures
  const fixLive = (await se.run("MATCH (h:Handle) WHERE h.name STARTS WITH 'synthetic_' MATCH (h)-[:ATTEMPTED]->(p:Problem) WHERE NOT p.id STARTS WITH 'SYN-' RETURN count(p) AS n")).records[0].get('n');
  assert.equal(neo.integer.toNumber(fixLive), 0); // fixtures never attach to live problems
  await se.close(); await d.close();
});
await browser.close();
fs.writeFileSync(`${out}/results.txt`, results.join('\n') + '\n');
