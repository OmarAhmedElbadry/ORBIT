import { createApp } from './app.js';
import { openDb } from './db.js';
import { MemgraphGraph } from './graph.js';
const need = (k) => { if (!process.env[k]) { console.error(`Missing env ${k}`); process.exit(1); } return process.env[k]; };
const db = openDb(process.env.SQLITE_FILE || 'orbit.sqlite');
const graph = new MemgraphGraph({ url: need('MEMGRAPH_URL'), user: process.env.MEMGRAPH_USER, password: process.env.MEMGRAPH_PASSWORD });
await graph.ping();
import('./pool.js').then((m) => m.ensurePool(graph)).then((r) => console.log('problem pool', r)).catch((e) => console.error('pool load failed:', e.message));
createApp({ db, graph, sessionSecret: need('SESSION_SECRET') }).listen(process.env.PORT || 3001, '127.0.0.1', () => console.log('ORBIT api up'));
