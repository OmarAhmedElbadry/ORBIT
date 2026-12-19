// Public Codeforces API only (no key). Documented limit: 1 request / 2 s.
const BASE = 'https://codeforces.com/api';
export function createCodeforcesClient({ now = () => Date.now() } = {}) {
  let nextAllowedAt = 0;
  let queue = Promise.resolve();
  return async (method, params = {}, { fetchImpl = fetch, minGapMs = 2100, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), timeoutMs = 15_000 } = {}) => {
    // Queue starts, not responses: concurrent callers cannot reserve the same slot.
    const turn = queue.then(async () => {
      const wait = nextAllowedAt - now();
      if (wait > 0) await sleep(wait);
      nextAllowedAt = now() + minGapMs;
    });
    queue = turn.catch(() => {});
    await turn;
    const res = await fetchImpl(`${BASE}/${method}?${new URLSearchParams(params)}`, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) throw new Error(`Codeforces HTTP ${res.status}`);
    const body = await res.json();
    if (body.status !== 'OK') throw new Error('Codeforces returned an error');
    return body.result;
  };
}
export const cfGet = createCodeforcesClient();
export const validHandle = (h) => typeof h === 'string' && /^[A-Za-z0-9_.-]{3,24}$/.test(h);

export const problemId = (p) => `${p.contestId}${p.index}`;

// Dedupe submissions into distinct problems: solved if any OK verdict.
export function distinctProblems(submissions) {
  const m = new Map();
  for (const s of submissions) {
    const p = s.problem;
    if (!p || p.contestId == null) continue;
    const id = problemId(p);
    const cur = m.get(id) || { id, name: p.name, rating: p.rating ?? null, tags: p.tags || [], solved: false };
    if (s.verdict === 'OK') cur.solved = true;
    m.set(id, cur);
  }
  return [...m.values()];
}
export async function fetchHistory(handle, opts) {
  await cfGet('user.info', { handles: handle }, opts); // 404-style failure for unknown handle
  return distinctProblems(await cfGet('user.status', { handle }, opts));
}
