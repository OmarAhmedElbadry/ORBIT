import { cfGet, problemId } from './codeforces.js';
// Loads the public Codeforces problem catalog (one API call) into Memgraph when it is empty.
export async function ensurePool(graph, { minSize = 1000, cf = cfGet } = {}) {
  const have = await graph.poolSize();
  if (have >= minSize) return { loaded: false, size: have };
  const r = await cf('problemset.problems');
  const problems = r.problems.filter((p) => p.contestId != null && p.rating != null).map((p) => ({ id: problemId(p), name: p.name, rating: p.rating, tags: p.tags || [] }));
  await graph.savePool(problems);
  return { loaded: true, size: problems.length };
}
