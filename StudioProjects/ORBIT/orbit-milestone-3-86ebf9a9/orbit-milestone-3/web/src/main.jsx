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
  const [skills, setSkills] = useState(null); const [coach, setCoach] = useState(null); const [msg, setMsg] = useState('');
  const load = async () => { setSkills(await api('GET', '/student/skills')); setCoach(await api('GET', '/student/coach')); };
  useEffect(() => { load(); }, []);
  const act = async (fn) => { setMsg(''); try { await fn(); await load(); } catch (e) { setMsg(e.data?.error === 'sync_cooldown' ? `Wait ${e.data.retryInSec}s before syncing again.` : 'Something went wrong: ' + e.message); } };
  if (!skills || !coach) return <p className="p-6">Loading...</p>;
  return (
    <main className="mx-auto max-w-3xl space-y-6 p-6">
      <section className="rounded bg-white p-4 shadow">
        <div className="flex items-center justify-between"><h2 className="font-semibold">Your skill map</h2><button className="rounded bg-slate-900 px-3 py-1 text-white" onClick={() => act(() => api('POST', '/student/sync'))}>Sync Codeforces</button></div>
        {msg && <p role="alert" aria-live="assertive" className="text-sm text-red-700">{msg}</p>}
        {skills.snapshot ? (<><p className="text-xs text-slate-500">Snapshot {skills.snapshot.takenAt} for {skills.snapshot.handle}</p><SkillMap topics={skills.snapshot.topics} /><details className="mt-3"><summary className="cursor-pointer text-sm underline">Show as table</summary><TopicTable topics={skills.snapshot.topics} /></details></>) : <p className="text-sm">No data yet. Sync your public Codeforces history.</p>}
      </section>
      {skills.snapshot && skills.recommendations.length === 0 && <p className="rounded bg-white p-4 text-sm shadow">No weak or developing topics with enough evidence yet, so there is nothing to recommend.</p>}
      {skills.recommendations.length > 0 && (
        <section className="rounded bg-white p-4 shadow"><h2 className="font-semibold">Suggested problems</h2><ul className="space-y-2">
          {skills.recommendations.map((r) => <li key={r.id}>{r.url ? <a className="text-blue-700 underline" href={r.url} target="_blank" rel="noreferrer">{r.id} {r.name}</a> : <span>{r.id} {r.name}</span>} {r.rating && <span className="text-xs">({r.rating})</span>}<p className="text-sm text-slate-600">{r.reason}</p></li>)}
        </ul><p className="mt-2 text-xs text-slate-500">{skills.scope}</p></section>)}
      {coach.coach && (
        <section className="rounded bg-white p-4 shadow"><h2 className="font-semibold">Coach: {coach.coach}</h2><p className="text-sm">{coach.shares}</p>
          {coach.consent ? <button className="mt-2 rounded border px-3 py-1" onClick={() => act(() => api('DELETE', '/student/consent'))}>Stop sharing with {coach.coach}</button>
            : <button className="mt-2 rounded bg-slate-900 px-3 py-1 text-white" onClick={() => act(() => api('POST', '/student/consent'))}>Share with {coach.coach}</button>}
          {coach.consent && <p className="text-xs text-slate-500">Sharing since {coach.consent.grantedAt}</p>}</section>)}
    </main>
  );
}

function Coach() {
  const [m, setM] = useState(null);
  useEffect(() => { api('GET', '/coach/matrix').then(setM); }, []);
  if (!m) return <p className="p-6">Loading...</p>;
  if (!m.students.length) return <p className="p-6">No students are sharing with you yet.</p>;
  return (
    <div className="mx-auto max-w-5xl overflow-x-auto p-6"><h2 className="mb-3 font-semibold">Practice matrix (read only)</h2>
      <table className="w-full text-sm"><caption className="sr-only">Read-only practice matrix of students who shared with you</caption><thead><tr className="text-left"><th scope="col">Student</th>{m.topics.map((t) => <th scope="col" key={t} className="px-2">{t}</th>)}</tr></thead>
        <tbody>{m.students.map((s) => <tr key={s.student} className="border-t"><td className="py-1">{s.student}<br /><span className="text-xs text-slate-500">{s.handle}</span></td>
          {m.topics.map((t) => { const c = s.snapshot?.topics.find((x) => x.topic === t); return <td key={t} className="px-2">{c ? <><Badge status={c.status} /><div className="text-xs">{c.solved}/{c.attempted}</div></> : '-'}</td>; })}</tr>)}</tbody></table></div>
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
