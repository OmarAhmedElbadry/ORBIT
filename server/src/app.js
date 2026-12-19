import express from 'express';
import session from 'express-session';
import { SqliteStore, checkPw } from './db.js';
import { gapRanking, recommend } from './skills.js';
import { fetchHistory } from './codeforces.js';

const SYNC_COOLDOWN_MS = 60_000;

export function createApp({ db, graph, sessionSecret, fetchHistoryImpl = fetchHistory, now = () => Date.now(), secureCookie = false, catalogReady = () => true }) {
  const app = express();
  app.use('/api', (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  app.use(express.json({ limit: '10kb' }));
  app.use(session({
    store: new SqliteStore(db), secret: sessionSecret, resave: false, saveUninitialized: false, name: 'orbit.sid',
    cookie: { httpOnly: true, sameSite: 'lax', secure: secureCookie, maxAge: 8 * 3600e3 },
  }));
  // Reject cross-site state changes: JSON content type required on mutating calls.
  app.use((req, res, next) => {
    if (['POST', 'PUT', 'DELETE'].includes(req.method) && (req.headers['content-length'] > 0 || req.headers['transfer-encoding']) && !req.is('application/json')) return res.status(415).json({ error: 'json_required' });
    next();
  });
  // Always re-read the user (role, coach) from SQL; never trust cookie-held role.
  const load = (req, res, next) => {
    const id = req.session.uid;
    req.user = id ? db.prepare('SELECT id,username,role,cf_handle,coach_id FROM users WHERE id=?').get(id) : null;
    next();
  };
  const need = (role) => (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'login_required' });
    if (req.user.role !== role) return res.status(403).json({ error: 'forbidden' });
    next();
  };
  app.use(load);

  app.post('/api/login', (req, res) => {
    const { username, password } = req.body || {};
    const u = typeof username === 'string' && typeof password === 'string' && db.prepare('SELECT * FROM users WHERE username=?').get(username);
    if (!u || !checkPw(password, u.pw_hash)) return res.status(401).json({ error: 'bad_credentials' });
    req.session.regenerate((e) => {
      if (e) return res.status(500).json({ error: 'session' });
      req.session.uid = u.id;
      res.json({ username: u.username, role: u.role });
    });
  });
  app.post('/api/logout', (req, res) => req.session.destroy(() => res.json({ ok: true })));
  app.get('/api/me', (req, res) => req.user ? res.json({ username: req.user.username, role: req.user.role, cfHandle: req.user.cf_handle }) : res.status(401).json({ error: 'login_required' }));

  const savedSnapshot = (uid) => { const r = db.prepare('SELECT json,synced_at FROM snapshots WHERE user_id=?').get(uid); return r ? { snapshot: JSON.parse(r.json), syncedAt: r.synced_at } : null; };

  const activeSyncs = new Set();

  // ---- student ----
  app.post('/api/student/sync', need('student'), async (req, res) => {
    const u = req.user;
    if (!u.cf_handle) return res.status(409).json({ error: 'no_handle' });
    const prev = savedSnapshot(u.id);
    if (prev && now() - prev.syncedAt < SYNC_COOLDOWN_MS) return res.status(429).json({ error: 'sync_cooldown', retryInSec: Math.ceil((SYNC_COOLDOWN_MS - (now() - prev.syncedAt)) / 1000) });
    const key = u.cf_handle.toLowerCase();
    if (activeSyncs.has(key)) return res.status(409).json({ error: 'sync_in_progress' });
    activeSyncs.add(key);
    try {
      const problems = await fetchHistoryImpl(u.cf_handle);
      await graph.saveHistory(u.cf_handle, problems);
      const snapshot = await graph.snapshot(u.cf_handle);
      db.prepare('INSERT OR REPLACE INTO snapshots VALUES(?,?,?)').run(u.id, JSON.stringify(snapshot), now());
      res.json({ snapshot, problems: problems.length });
    } catch {
      res.status(502).json({ error: 'sync_failed' });
    } finally {
      activeSyncs.delete(key);
    }
  });
  app.get('/api/student/skills', need('student'), async (req, res) => {
    const s = savedSnapshot(req.user.id);
    if (!s) return res.json({ snapshot: null, recommendations: [], gaps: [] });
    const gaps = gapRanking(s.snapshot);
    if (gaps.length && !catalogReady()) return res.json({ snapshot: s.snapshot, gaps, recommendations: [], recommendationError: true });
    try {
      const recommendations = await recommend(s.snapshot, (t) => graph.candidates(s.snapshot.handle, t));
      res.json({ snapshot: s.snapshot, gaps, recommendations, scope: 'unsolved = no accepted submission in the synced Codeforces history' });
    } catch {
      res.json({ snapshot: s.snapshot, gaps, recommendations: [], recommendationError: true });
    }
  });
  app.get('/api/student/coach', need('student'), (req, res) => {
    const u = req.user;
    if (!u.coach_id) return res.json({ coach: null });
    const coach = db.prepare('SELECT username FROM users WHERE id=?').get(u.coach_id);
    const c = db.prepare('SELECT granted_at,revoked_at FROM consents WHERE student_id=? AND coach_id=?').get(u.id, u.coach_id);
    res.json({ coach: coach.username, shares: 'Your Codeforces handle and per-topic attempted/solved counts with status labels. Nothing else.', consent: c && !c.revoked_at ? { grantedAt: c.granted_at } : null });
  });
  app.post('/api/student/consent', need('student'), (req, res) => {
    const u = req.user;
    if (!u.coach_id) return res.status(409).json({ error: 'no_coach' });
    // Consent is bound to the named coach only.
    db.prepare(`INSERT INTO consents(student_id,coach_id,granted_at,revoked_at) VALUES(?,?,?,NULL)
      ON CONFLICT(student_id,coach_id) DO UPDATE SET granted_at=excluded.granted_at, revoked_at=NULL`).run(u.id, u.coach_id, new Date(now()).toISOString());
    res.json({ ok: true });
  });
  app.delete('/api/student/consent', need('student'), (req, res) => {
    db.prepare('UPDATE consents SET revoked_at=? WHERE student_id=? AND coach_id=? AND revoked_at IS NULL').run(new Date(now()).toISOString(), req.user.id, req.user.coach_id);
    res.json({ ok: true });
  });

  // ---- coach: authorization re-checked in SQL on every request ----
  app.get('/api/coach/matrix', need('coach'), (req, res) => {
    const rows = db.prepare(`SELECT u.id,u.username,u.cf_handle FROM consents c JOIN users u ON u.id=c.student_id
      WHERE c.coach_id=? AND c.revoked_at IS NULL AND u.coach_id=c.coach_id ORDER BY u.username`).all(req.user.id);
    const students = rows.map((r) => { const s = savedSnapshot(r.id); return { student: r.username, handle: r.cf_handle, snapshot: s?.snapshot ?? null }; });
    const topics = [...new Set(students.flatMap((s) => s.snapshot?.topics.map((t) => t.topic) ?? []))].sort();
    res.json({ students, topics });
  });
  return app;
}
