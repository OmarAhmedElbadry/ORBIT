import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { api } from './api.js';

const LABEL = { weak: 'Weak', developing: 'Developing', strong: 'Strong', insufficient: 'Insufficient data' };
const COLOR = { weak: 'bg-red-100 text-red-800', developing: 'bg-amber-100 text-amber-800', strong: 'bg-green-100 text-green-800', insufficient: 'bg-slate-100 text-slate-600' };
export const Badge = ({ status }) => <span className={`rounded px-2 py-0.5 text-xs font-medium ${COLOR[status]}`}>{LABEL[status]}</span>;

const BAR = { weak: '#dc2626', developing: '#d97706', strong: '#16a34a', insufficient: '#94a3b8' };
// Skill Map: one row per topic. Bar = attempted (light), filled part = solved. Status is also written as text, never colour only.
export function SkillMap({ topics }) {
  const max = Math.max(1, ...topics.map((t) => t.attempted));
  const order = { weak: 0, developing: 1, strong: 2, insufficient: 3 };
  const rows = [...topics].sort((a, b) => order[a.status] - order[b.status] || b.attempted - a.attempted || a.topic.localeCompare(b.topic));
  const H = 26, W = 560, L = 170;
  return (
    <figure>
      <svg role="img" aria-label={`Skill map: ${rows.map((t) => `${t.topic} ${t.solved} of ${t.attempted} solved, ${LABEL[t.status]}`).join('; ')}`} viewBox={`0 0 ${W} ${rows.length * H + 4}`} className="w-full">
        {rows.map((t, i) => { const w = ((W - L - 120) * t.attempted) / max; const y = i * H + 2; return (
          <g key={t.topic}>
            <text x="0" y={y + 16} fontSize="12" fill="#0f172a">{t.topic}</text>
            <rect x={L} y={y + 4} width={Math.max(2, w)} height="14" fill={BAR[t.status]} opacity="0.25" rx="2" />
            <rect x={L} y={y + 4} width={Math.max(t.solved ? 2 : 0, (w * t.solved) / Math.max(1, t.attempted))} height="14" fill={BAR[t.status]} rx="2" />
            <text x={L + Math.max(2, w) + 6} y={y + 16} fontSize="11" fill="#334155">{t.solved}/{t.attempted} {LABEL[t.status]}</text>
          </g>); })}
      </svg>
      <figcaption className="text-xs text-slate-500">Dark = solved, light = attempted. Topics with fewer than 3 attempted problems are labelled "Insufficient data", not weak.</figcaption>
    </figure>
  );
}

function TopicTable({ topics }) {
  return (
    <table className="w-full text-sm"><caption className="sr-only">Attempted and solved problems per topic</caption><thead><tr className="text-left text-slate-500"><th scope="col">Topic</th><th scope="col">Attempted</th><th scope="col">Solved</th><th scope="col">Status</th></tr></thead>
      <tbody>{topics.map((t) => <tr key={t.topic} className="border-t"><th scope="row" className="py-1 text-left font-normal">{t.topic}</th><td>{t.attempted}</td><td>{t.solved}</td><td><Badge status={t.status} /></td></tr>)}</tbody></table>
  );
}

function Login({ onDone }) {
  const [u, setU] = useState(''); const [p, setP] = useState(''); const [err, setErr] = useState('');
  const submit = async (e) => { e.preventDefault(); try { await api('POST', '/login', { username: u, password: p }); onDone(); } catch { setErr('Wrong username or password'); } };
  return (
    <form onSubmit={submit} className="mx-auto mt-24 max-w-sm space-y-3 rounded bg-white p-6 shadow">
      <h1 className="text-xl font-semibold">ORBIT</h1>
      <input aria-label="Username" className="w-full rounded border p-2" placeholder="Username" value={u} onChange={(e) => setU(e.target.value)} />
      <input aria-label="Password" type="password" className="w-full rounded border p-2" placeholder="Password" value={p} onChange={(e) => setP(e.target.value)} />
      {err && <p role="alert" className="text-sm text-red-700">{err}</p>}
      <button className="w-full rounded bg-slate-900 p-2 text-white">Sign in</button>
    </form>
  );
}

function Student() {
  const [skills, setSkills] = useState(null);
  const [coach, setCoach] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [sync, setSync] = useState({});
  const [sharing, setSharing] = useState({});
  const load = async () => {
    setLoadError(false);
    try {
      const [snapshot, consent] = await Promise.all([api('GET', '/student/skills'), api('GET', '/student/coach')]);
      setSkills(snapshot); setCoach(consent);
    } catch { setLoadError(true); }
  };
  useEffect(() => { load(); }, []);
  const syncNow = async () => {
    setSync({ pending: true });
    try {
      await api('POST', '/student/sync');
      setSkills(await api('GET', '/student/skills'));
      setSync({});
    } catch (e) {
      const hints = { sync_cooldown: `Wait ${e.data?.retryInSec}s before syncing again.`, sync_in_progress: 'A sync is already running. Try again shortly.', no_handle: 'No Codeforces handle is set for your account.' };
      setSync({ error: hints[e.data?.error] || 'Could not refresh your skill map. Your previous view is unchanged. Try again shortly.' });
    }
  };
  const changeConsent = async (method) => {
    setSharing({ pending: true });
    try {
      await api(method, '/student/consent');
      setCoach(await api('GET', '/student/coach'));
      setSharing({});
    } catch {
      setSharing({ error: 'Could not confirm the sharing change. Try again.' });
    }
  };
  if (loadError) return <main className="mx-auto max-w-3xl space-y-3 p-6"><p role="alert">Couldn't load your dashboard.</p><button type="button" className="rounded border px-3 py-1" onClick={load}>Try again</button></main>;
  if (!skills || !coach) return <p role="status" className="p-6">Loading…</p>;
  return (
    <main className="mx-auto max-w-3xl space-y-6 p-6">
      <section className="rounded bg-white p-4 shadow">
        <div className="flex items-center justify-between"><h2 className="font-semibold">Your skill map</h2><button className="rounded bg-slate-900 px-3 py-1 text-white" disabled={sync.pending} onClick={syncNow}>{sync.pending ? 'Syncing…' : 'Sync Codeforces'}</button></div>
        {sync.error && <p role="alert" className="text-sm text-red-700">{sync.error}</p>}
        {skills.snapshot ? (<><p className="text-xs text-slate-500">Snapshot {skills.snapshot.takenAt} for {skills.snapshot.handle}</p><SkillMap topics={skills.snapshot.topics} /><details className="mt-3"><summary className="cursor-pointer text-sm underline">Show as table</summary><TopicTable topics={skills.snapshot.topics} /></details></>) : <p className="text-sm">No data yet. Sync your public Codeforces history.</p>}
      </section>
      {skills.snapshot && skills.recommendations.length === 0 && <p className="rounded bg-white p-4 text-sm shadow">{skills.recommendationError ? 'Suggested problems are temporarily unavailable. Your last skill map is still shown.' : skills.gaps.length ? 'No matching unsolved problems are available.' : 'No weak or developing topics with enough evidence yet.'}</p>}
      {skills.recommendations.length > 0 && (
        <section className="rounded bg-white p-4 shadow"><h2 className="font-semibold">Suggested problems</h2><ul className="space-y-2">
          {skills.recommendations.map((r) => <li key={r.id}>{r.url ? <a className="text-blue-700 underline" href={r.url} target="_blank" rel="noreferrer">{r.id} {r.name}</a> : <span>{r.id} {r.name}</span>} {r.rating && <span className="text-xs">({r.rating})</span>}<p className="text-sm text-slate-600">{r.reason}</p></li>)}
        </ul><p className="mt-2 text-xs text-slate-500">{skills.scope}</p></section>)}
      {coach.coach && (
        <section className="rounded bg-white p-4 shadow"><h2 className="font-semibold">Coach: {coach.coach}</h2><p className="text-sm">{coach.shares}</p>
          {coach.consent ? <button className="mt-2 rounded border px-3 py-1" disabled={sharing.pending} onClick={() => changeConsent('DELETE')}>Stop sharing with {coach.coach}</button>
            : <button className="mt-2 rounded bg-slate-900 px-3 py-1 text-white" disabled={sharing.pending} onClick={() => changeConsent('POST')}>Share with {coach.coach}</button>}
          {sharing.error && <p role="alert" className="mt-2 text-sm text-red-700">{sharing.error}</p>}
          {coach.consent && <p className="text-xs text-slate-500">Sharing since {coach.consent.grantedAt}</p>}</section>)}
    </main>
  );
}

function Coach() {
  const [view, setView] = useState({ pending: true });
  const [request, setRequest] = useState(0);
  useEffect(() => {
    let active = true;
    api('GET', '/coach/matrix').then((matrix) => {
      if (active) setView({ matrix });
    }).catch(() => {
      if (active) setView({ error: true });
    });
    return () => { active = false; };
  }, [request]);
  const refresh = () => { setView({ pending: true }); setRequest((n) => n + 1); };
  const m = view.matrix;
  return (
    <main className="mx-auto max-w-6xl space-y-4 p-4 sm:p-6">
      <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm sm:p-6" aria-labelledby="coach-title">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-600">Coach view</p>
            <h1 id="coach-title" className="mt-1 text-2xl font-semibold">Practice matrix <span className="text-base font-normal text-slate-600">(read only)</span></h1>
            <p className="mt-1 text-sm text-slate-600">Only students who share their practice with you are listed.</p>
          </div>
          <button type="button" className="rounded border border-slate-400 px-3 py-2 text-sm hover:bg-slate-100 disabled:opacity-50" disabled={view.pending} onClick={refresh}>Refresh matrix</button>
        </div>
        {view.pending && <p role="status" className="mt-4 text-sm text-slate-600">Loading sharing status…</p>}
        {view.error && <p role="alert" className="mt-4 text-sm text-red-800">Couldn't load the matrix. Try refreshing it.</p>}
        {m && !m.students.length && <p className="mt-4 rounded bg-slate-50 p-4 text-sm">No students are sharing with you yet.</p>}
        {m && m.students.length > 0 && <>
          <p id="coach-key" className="mt-4 text-sm text-slate-600">Each cell shows solved / attempted. No data means there is no snapshot for that topic. <span className="sm:hidden">Scroll the table for more topics.</span></p>
          <div role="region" aria-label="Scrollable practice matrix" aria-describedby="coach-key" tabIndex={0} className="mt-3 overflow-x-auto rounded-md border border-slate-200">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Read-only practice matrix of students who shared with you</caption>
              <thead className="bg-slate-50 text-slate-700"><tr>
                <th scope="col" className="sticky left-0 z-10 min-w-40 border-r border-slate-200 bg-slate-50 px-3 py-2">Student</th>
                {m.topics.map((t) => <th scope="col" key={t} className="px-3 py-2">{t}</th>)}
                {!m.topics.length && <th scope="col" className="px-3 py-2">Practice</th>}
              </tr></thead>
              <tbody>{m.students.map((s) => {
                const byTopic = new Map((s.snapshot?.topics ?? []).map((x) => [x.topic, x]));
                return <tr key={s.student} className="border-t border-slate-200 align-top">
                  <th scope="row" className="sticky left-0 z-10 border-r border-slate-200 bg-white px-3 py-3 font-medium [overflow-wrap:anywhere]">{s.student}<br /><span className="text-xs font-normal text-slate-600">{s.handle}</span></th>
                  {m.topics.map((t) => {
                    const c = byTopic.get(t);
                    return <td key={t} className="min-w-32 px-3 py-3">{c ? <><Badge status={c.status} /><div className="mt-1 text-xs tabular-nums text-slate-600">{c.solved} / {c.attempted}</div></> : <span className="text-xs text-slate-600">No data</span>}</td>;
                  })}
                  {!m.topics.length && <td className="px-3 py-3 text-sm text-slate-600">No topic data yet</td>}
                </tr>;
              })}</tbody>
            </table>
          </div>
        </>}
      </section>
    </main>
  );
}

function App() {
  const [me, setMe] = useState(undefined);
  const refresh = () => api('GET', '/me').then(setMe).catch(() => setMe(null));
  useEffect(() => { refresh(); }, []);
  if (me === undefined) return null;
  if (!me) return <Login onDone={refresh} />;
  return (<><header className="flex items-center justify-between bg-slate-900 px-6 py-3 text-white"><b>ORBIT</b><span>{me.username} ({me.role}) <button className="ml-3 underline" onClick={() => api('POST', '/logout').then(() => setMe(null))}>Sign out</button></span></header>
    {me.role === 'coach' ? <Coach /> : <Student />}</>);
}
createRoot(document.getElementById('root')).render(<App />);
