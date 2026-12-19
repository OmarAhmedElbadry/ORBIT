// Single evidence contract: one classification used by BOTH student and coach views.
export const MIN_ATTEMPTED = 3; // fewer distinct attempted problems => insufficient data, never "weak"

export function classifyTopic({ attempted, solved }) {
  if (attempted < MIN_ATTEMPTED) return 'insufficient';
  const rate = solved / attempted;
  if (rate < 0.4) return 'weak';
  if (rate < 0.7) return 'developing';
  return 'strong';
}

// rows: [{topic, attempted, solved}] (distinct problems), returns the shared snapshot
export function buildSnapshot(handle, rows, now = new Date()) {
  const topics = rows
    .map((r) => ({
      topic: r.topic,
      attempted: Number(r.attempted),
      solved: Number(r.solved),
      status: classifyTopic({ attempted: Number(r.attempted), solved: Number(r.solved) }),
    }))
    .sort((a, b) => a.topic.localeCompare(b.topic));
  return { handle, takenAt: now.toISOString(), minAttempted: MIN_ATTEMPTED, topics };
}

const RANK = { weak: 0, developing: 1 };
// Practice-gap ranking excludes insufficient data by construction.
export function gapRanking(snapshot) {
  return snapshot.topics
    .filter((t) => t.status in RANK)
    .sort((a, b) => RANK[a.status] - RANK[b.status] || a.solved / a.attempted - b.solved / b.attempted || a.topic.localeCompare(b.topic));
}

// candidatesFor(topic) -> [{id,name,rating,url}] unsolved problems with that tag (graph query)
export async function recommend(snapshot, candidatesFor, limit = 3) {
  const out = [];
  const seen = new Set();
  for (const t of gapRanking(snapshot)) {
    const cands = (await candidatesFor(t.topic)).filter((p) => !seen.has(p.id));
    const pick = cands[0];
    if (!pick) continue;
    seen.add(pick.id);
    out.push({
      ...pick,
      topic: t.topic,
      reason: `${t.topic}: solved ${t.solved} of ${t.attempted} attempted (${t.status}). This problem is tagged ${(pick.tags || [t.topic]).join(', ')} and is unsolved at about your usual difficulty.`,
    });
    if (out.length >= limit) break;
  }
  return out;
}
