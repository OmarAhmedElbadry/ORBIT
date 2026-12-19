import neo4j from 'neo4j-driver';
import { buildSnapshot } from './skills.js';

// Real Memgraph over Bolt. Server-side only; parameterized Cypher only.
export class MemgraphGraph {
  constructor({ url, user = '', password = '' }) {
    this.driver = neo4j.driver(url, user ? neo4j.auth.basic(user, password) : undefined);
  }
  async run(q, p = {}) {
    const s = this.driver.session();
    try { return (await s.run(q, p)).records.map((r) => r.toObject()); } finally { await s.close(); }
  }
  async ping() { return (await this.run('RETURN 1 AS ok'))[0].ok; }
  async saveHistory(handle, problems) {
    // No edge properties (Memgraph disables them by default): SOLVED is a second relationship type.
    const session = this.driver.session();
    const tx = session.beginTransaction();
    try {
      await tx.run('MATCH (h:Handle {name:$h})-[a:ATTEMPTED|SOLVED]->() DELETE a', { h: handle });
      await tx.run(
        `MERGE (h:Handle {name:$h}) WITH h UNWIND $ps AS p
         MERGE (pr:Problem {id:p.id})
         SET pr.name=CASE WHEN coalesce(pr.catalog,false) THEN pr.name ELSE p.name END,
             pr.rating=CASE WHEN coalesce(pr.catalog,false) THEN pr.rating ELSE p.rating END
         MERGE (h)-[:ATTEMPTED]->(pr)
         WITH h, pr, p FOREACH (_ IN CASE WHEN p.solved THEN [1] ELSE [] END | MERGE (h)-[:SOLVED]->(pr))
         WITH pr, p WHERE NOT coalesce(pr.catalog,false)
         UNWIND p.tags AS t MERGE (tp:Topic {name:t}) MERGE (pr)-[:HAS_TAG]->(tp)`,
        { h: handle, ps: problems.map((p) => ({ ...p, rating: p.rating ?? null })) }
      );
      await tx.commit();
    } catch (e) {
      if (tx.isOpen()) await tx.rollback();
      throw e;
    } finally { await session.close(); }
  }

  async savePool(problems) {
    for (let i = 0; i < problems.length; i += 1000) await this.savePoolChunk(problems.slice(i, i + 1000));
  }
  async savePoolChunk(problems) {
    await this.run(
      `UNWIND $ps AS p MERGE (pr:Problem {id:p.id}) SET pr.name=p.name, pr.rating=p.rating, pr.catalog=true
       WITH pr, p UNWIND p.tags AS t MERGE (tp:Topic {name:t}) MERGE (pr)-[:HAS_TAG]->(tp)`,
      { ps: problems.map((p) => ({ ...p, rating: p.rating ?? null })) }
    );
  }
  async snapshot(handle) {
    const rows = await this.run(
      `MATCH (h:Handle {name:$h})-[:ATTEMPTED]->(p:Problem)-[:HAS_TAG]->(t:Topic)
       OPTIONAL MATCH (h)-[s:SOLVED]->(p)
       RETURN t.name AS topic, count(p) AS attempted, count(s) AS solved`,
      { h: handle }
    );
    return buildSnapshot(handle, rows.map((r) => ({ topic: r.topic, attempted: neo4j.integer.toNumber(r.attempted), solved: neo4j.integer.toNumber(r.solved) })));
  }
  async poolSize() { return neo4j.integer.toNumber((await this.run('MATCH (p:Problem {catalog:true}) WHERE p.rating IS NOT NULL RETURN count(p) AS n'))[0].n); }
  // Problems near the student's level: median rating of their solved problems (800 if none).
  async candidates(handle, topic) {
    const lv = await this.run('MATCH (:Handle {name:$h})-[:SOLVED]->(p:Problem) WHERE p.rating IS NOT NULL RETURN p.rating AS r ORDER BY r', { h: handle });
    const level = lv.length ? neo4j.integer.toNumber(lv[Math.floor(lv.length / 2)].r) : 800;
    const rows = await this.run(
      `MATCH (p:Problem {catalog:true})-[:HAS_TAG]->(:Topic {name:$t}) WHERE p.rating IS NOT NULL
       OPTIONAL MATCH (:Handle {name:$h})-[s:SOLVED]->(p)
       WITH p, s WHERE s IS NULL
       MATCH (p)-[:HAS_TAG]->(x:Topic)
       WITH p, collect(x.name) AS tags
       RETURN p.id AS id, p.name AS name, p.rating AS rating, tags, abs(p.rating - $level) AS d ORDER BY d, id LIMIT 20`,
      { h: handle, t: topic, level: neo4j.int(level) }
    );
    return rows.map((r) => ({ id: r.id, name: r.name, rating: neo4j.integer.toNumber(r.rating), tags: [...r.tags].sort(), url: problemUrl(r.id) }));
  }
  async close() { await this.driver.close(); }
}
// Only real catalog ids (<contest><index>) get a Codeforces URL; anything else gets none.
export const problemUrl = (id) => { const m = /^(\d{1,5})([A-Z][0-9]?)$/.exec(id); return m ? `https://codeforces.com/problemset/problem/${m[1]}/${m[2]}` : null; };
