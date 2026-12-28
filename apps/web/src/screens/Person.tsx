import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import type { Profile } from '@talent/api/contract';
import { COUNTRY, longDate, monthYear, useGet, useTitle } from '../api.ts';
import { Flow, Foot, Loading, Rate, SeenBy, Thread, Trouble, UpwardBars } from '../parts.tsx';

const money = (n: number, currency: string) => new Intl.NumberFormat('en-US', { style: 'currency', currency, notation: 'compact', maximumFractionDigits: 1 }).format(n);
const FROM: Record<string, string> = { firm: 'Firm goal', organization: 'Organization goal', manager: 'From the manager', self: 'Their own goal' };

/** Panels follow the viewer. One that is not theirs to see leaves no gap and no hint. */
export function Person() {
  const { id } = useParams();
  const { data, problem, reload } = useGet<Profile>(`/api/people/${id}`);
  useTitle(data?.person.name);
  if (problem) return <Trouble problem={problem} again={reload} />;
  if (!data) return <Loading lines={9} />;
  const p = data.person;
  const work: Record<string, ReactNode> = {};
  if (data.ratings) work['Ratings'] = data.ratings.length ? <div className="stack" style={{ gap: 12 }}><table className="roster"><thead><tr><th scope="col">Year</th><th scope="col">What</th><th scope="col">How</th></tr></thead><tbody>{data.ratings.map((r) => <tr key={r.year}><td className="num">{r.year}</td><td><Rate value={r.what} /></td><td><Rate value={r.how} /></td></tr>)}</tbody></table><Foot>Final years only</Foot></div> : <p className="muted">No final year yet.</p>;
  if (data.themes || data.threads) work['Themes'] = <div className="stack" style={{ gap: 22 }}>{(['strength', 'development'] as const).map((k) => { const t = data.themes?.filter((x) => x.kind === k) ?? []; return t.length > 0 && <div key={k} className="stack" style={{ gap: 10 }}><h3>{k === 'strength' ? 'Strengths' : 'Development areas'}</h3>{t.map((x) => <div key={x.term} className="row" style={{ justifyContent: 'space-between' }}><span>{x.term}</span><span className="num muted">{x.n}</span></div>)}</div>; })}{data.threads && data.threads.length > 0 && <div className="stack" style={{ gap: 10 }}><h3>Across the years</h3>{data.threads.map((t) => <Thread key={t.term + t.opened} {...t} />)}</div>}<Foot>Numbers are times picked in feedback</Foot></div>;
  if (data.goals) work['Goals'] = <ul className="stack" style={{ gap: 18, listStyle: 'none' }}>{data.goals.map((g) => <li key={g.id}><p style={{ fontWeight: 500 }}>{g.text}</p><p className="muted" style={{ fontSize: 14 }}>{FROM[g.source]}, {g.year}. <span style={{ color: g.status === 'Behind' ? 'var(--warn)' : undefined }}>{g.status}</span></p>{g.latest && <p style={{ fontSize: 14, marginTop: 4 }}>{g.latest}</p>}</li>)}</ul>;
  if (data.upward?.length) work['Upward'] = <UpwardBars years={data.upward} />;
  const time: Record<string, ReactNode> = {};
  if (data.timeline) time['Career'] = <Flow items={data.timeline.map((t, i) => ({ key: String(i), when: monthYear(t.on), what: t.what, detail: t.detail }))} />;
  time['Notes'] = data.notes?.length ? <div className="stack" style={{ gap: 24 }}><Flow items={data.notes.map((n) => ({ key: String(n.id), when: `${longDate(n.on)}, ${n.author}${n.role === 'hr' ? ', HR' : ''}`, what: n.removed ? <span className="muted" style={{ fontWeight: 400 }}>This note was removed.</span> : <span style={{ fontWeight: 400 }}>{n.text}</span>, detail: n.edited && !n.removed ? `Edited ${longDate(n.edited.on)} by ${n.edited.by}` : undefined }))} /><SeenBy>{p.name.split(' ')[0]} never sees notes. HR can read them.</SeenBy></div> : <p className="muted">No notes yet.</p>;
  return (
    <div className="stack" style={{ gap: 28, paddingTop: 32 }}>
      <div><Link to="/explore" className="muted" style={{ fontSize: 14 }}>Explore</Link><h1 style={{ marginTop: 10 }}>{p.name}</h1><p className="muted" style={{ marginTop: 6 }}>{p.job}, {p.unit}</p></div>
      <div className="e360">
        <section className="card"><h2>Profile</h2><dl className="facts">
          <dt>Level</dt><dd>{p.level}<br /><span className="muted" style={{ fontSize: 14 }}>{p.sinceWhy === 'promotion' ? 'Promoted' : 'Hired'} {monthYear(p.since)}</span></dd>
          <dt>Role</dt><dd>{p.directs ? <>Manager<br /><span className="muted" style={{ fontSize: 14 }}>{p.directs} direct reports, {p.total} in all</span></> : 'Individual contributor'}</dd>
          <dt>Manager</dt><dd>{p.manager ?? 'None'}</dd>
          <dt>Org unit</dt><dd>{p.unit}{p.parent && <><br /><span className="muted" style={{ fontSize: 14 }}>{p.parent}</span></>}</dd>
          <dt>Location</dt><dd>{p.city}, {COUNTRY[p.country] ?? p.country}</dd>
          <dt>Joined</dt><dd>{monthYear(p.hired)}</dd>
          <dt>Employee ID</dt><dd className="num">{p.no}</dd>
        </dl></section>
        <div>{Object.keys(work).length > 0 && <Tabs title="Performance" of={work} />}
        {data.pay && data.pay.length > 0 && <section className="card"><h2>Compensation</h2><table className="roster"><thead><tr><th scope="col">Year</th><th scope="col">Base</th><th scope="col">Bonus</th><th scope="col">Total</th></tr></thead><tbody>{data.pay.map((y) => <tr key={y.year} className="num"><td>{y.year}</td><td>{money(y.base, y.currency)}</td><td>{money(y.bonus, y.currency)}</td><td style={{ fontWeight: 600 }}>{money(y.base + y.bonus, y.currency)}</td></tr>)}</tbody></table><Foot>Final years only, in local currency</Foot></section>}</div>
        <Tabs title="Timeline" of={time} />
      </div>
    </div>
  );
}

function Tabs({ title, of }: { title: string; of: Record<string, ReactNode> }) {
  const names = Object.keys(of);
  const [now, set] = useState(names[0]!);
  const at = names.includes(now) ? now : names[0]!;
  return <section className="card"><h2>{title}</h2>{names.length > 1 && <div className="tabs" role="tablist" aria-label={title} style={{ marginTop: -10 }}>{names.map((n) => <button key={n} type="button" role="tab" id={`${title}-${n}`} aria-controls={`${title}-panel`} aria-selected={n === at} tabIndex={n === at ? 0 : -1} onClick={() => set(n)} onKeyDown={(e) => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (d) { const next = names[(names.indexOf(at) + d + names.length) % names.length]!; set(next); document.getElementById(`${title}-${next}`)?.focus(); } }}>{n}</button>)}</div>}<div role={names.length > 1 ? 'tabpanel' : undefined} id={`${title}-panel`} aria-labelledby={names.length > 1 ? `${title}-${at}` : undefined}>{of[at]}</div></section>;
}
