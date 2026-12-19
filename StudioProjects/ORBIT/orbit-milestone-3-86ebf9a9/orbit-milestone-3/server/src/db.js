import Database from 'better-sqlite3';
import { scryptSync, randomBytes, timingSafeEqual } from 'node:crypto';
import session from 'express-session';

export function openDb(file = 'orbit.sqlite') {
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(`
  CREATE TABLE IF NOT EXISTS users(
    id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL, role TEXT NOT NULL CHECK(role IN ('student','coach')),
    pw_hash TEXT NOT NULL, cf_handle TEXT, coach_id INTEGER REFERENCES users(id));
  CREATE TABLE IF NOT EXISTS consents(
    student_id INTEGER NOT NULL REFERENCES users(id), coach_id INTEGER NOT NULL REFERENCES users(id),
    granted_at TEXT NOT NULL, revoked_at TEXT, PRIMARY KEY(student_id, coach_id));
  CREATE TABLE IF NOT EXISTS sessions(sid TEXT PRIMARY KEY, sess TEXT NOT NULL, expires INTEGER NOT NULL);
  `);
  migrateSnapshots(db);
  return db;
}
export function hashPw(pw) { const s = randomBytes(16); return `${s.toString('hex')}:${scryptSync(pw, s, 32).toString('hex')}`; }
export function checkPw(pw, stored) {
  const [s, h] = stored.split(':');
  const got = scryptSync(pw, Buffer.from(s, 'hex'), 32);
  return timingSafeEqual(got, Buffer.from(h, 'hex'));
}
export class SqliteStore extends session.Store {
  constructor(db) { super(); this.db = db; }
  get(sid, cb) { try { const r = this.db.prepare('SELECT sess FROM sessions WHERE sid=? AND expires>?').get(sid, Date.now()); cb(null, r ? JSON.parse(r.sess) : null); } catch (e) { cb(e); } }
  set(sid, sess, cb) { try { const exp = sess.cookie?.expires ? new Date(sess.cookie.expires).getTime() : Date.now() + 864e5; this.db.prepare('INSERT OR REPLACE INTO sessions VALUES(?,?,?)').run(sid, JSON.stringify(sess), exp); cb?.(null); } catch (e) { cb?.(e); } }
  destroy(sid, cb) { try { this.db.prepare('DELETE FROM sessions WHERE sid=?').run(sid); cb?.(null); } catch (e) { cb?.(e); } }
}

export function migrateSnapshots(db){db.exec("CREATE TABLE IF NOT EXISTS snapshots(user_id INTEGER PRIMARY KEY REFERENCES users(id), json TEXT NOT NULL, synced_at INTEGER NOT NULL)");}
