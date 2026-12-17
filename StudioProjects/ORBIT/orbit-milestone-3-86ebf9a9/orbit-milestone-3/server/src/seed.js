// Creates demo accounts. Passwords come from env (never committed): SEED_PASSWORD.
// Usage: SEED_PASSWORD=... DEMO_HANDLE_A=... DEMO_HANDLE_B=... node src/seed.js
import { openDb, hashPw } from './db.js';
const pw = process.env.SEED_PASSWORD;
if (!pw || !process.env.DEMO_HANDLE_A || !process.env.DEMO_HANDLE_B) { console.error('Set SEED_PASSWORD, DEMO_HANDLE_A, DEMO_HANDLE_B (team-agreed Codeforces handles)'); process.exit(1); }
const db = openDb(process.env.SQLITE_FILE || 'orbit.sqlite');
const ins = db.prepare('INSERT OR IGNORE INTO users(username,role,pw_hash,cf_handle,coach_id) VALUES(?,?,?,?,?)');
ins.run('coach', 'coach', hashPw(pw), null, null);
const coach = db.prepare("SELECT id FROM users WHERE username='coach'").get().id;
ins.run('student1', 'student', hashPw(pw), process.env.DEMO_HANDLE_A, coach);
ins.run('student2', 'student', hashPw(pw), process.env.DEMO_HANDLE_B, coach);
console.log('seeded coach, student1, student2');
