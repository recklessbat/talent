import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { RATINGS, SHORT, type RatingValue } from '@talent/core';
import type { CalibratePage, CalibrateRow, Counts, Look, Scope, SignPage } from '@talent/api/contract';
import { COUNTRY, longDate, send, shortDate, useAct, useGet, useTitle } from '../api.ts';
import { Chain, Empty, Foot, Loading, ManagerDot, Popup, Rate, Spread, Trouble } from '../parts.tsx';

const SCOPE: Record<Scope, string> = { directs: 'Your directs', organization: 'Your organization', coverage: 'Your coverage' };
const many = (n: number, one: string, more = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : more}`;
const all = (c: Counts) => RATINGS.reduce((n, r) => n + c[r], 0);
const share = (c: Counts, r: RatingValue) => (all(c) ? Math.round((c[r] / all(c)) * 100) : 0);
const TONE = { Standout: 'var(--so)', Achiever: 'var(--a)', 'Needs Improvement': 'var(--ni)' };

/** A What or a How. The color is a hint; the word is always there. */
export function PickRating({ label, value, onPick }: { label: string; value: RatingValue | null; onPick: (r: RatingValue) => void }) {
  return <select className={`field pick ${value ? SHORT[value] : ''}`} aria-label={label} value={value ?? ''} onChange={(e) => onPick(e.target.value as RatingValue)}>{!value && <option value="" disabled>Choose</option>}{RATINGS.map((r) => <option key={r}>{r}</option>)}</select>;
}
const Groups = ({ of, data }: { of: 'what' | 'how'; data: CalibratePage }) => <ul className="cuts">{data.groups.map((g) => <li key={g.key}><span>{data.by === 'country' ? (COUNTRY[g.key] ?? g.key) : g.key}</span><span className="cut" aria-hidden="true">{RATINGS.map((r) => <i key={r} style={{ width: `${(g[of][r] / (all(g[of]) || 1)) * 100}%`, background: TONE[r] }} />)}</span><span className="num muted"><span className="sr">{RATINGS.map((r) => `${r} ${share(g[of], r)} percent`).join(', ')}</span><span aria-hidden="true">{RATINGS.map((r) => share(g[of], r)).join(' / ')}</span></span></li>)}</ul>;

export function Calibrate() {
  useTitle('Calibrate');
  const [q, setQ] = useSearchParams();
  const [text, setText] = useState(q.get('q') ?? ''), [chosen, setChosen] = useState<Set<number>>(new Set()), [mine, setMine] = useState(0), [said, say] = useState(''), [look, setLook] = useState<Look>();
  const set = (next: Record<string, string | null>) => setQ((was) => { const n = new URLSearchParams(was); if (!('page' in next)) n.delete('page'); for (const [k, v] of Object.entries(next)) v ? n.set(k, v) : n.delete(k); return n; }, { replace: true });
  useEffect(() => { const t = setTimeout(() => { if (text !== (q.get('q') ?? '')) set({ q: text.trim() || null }); }, 220); return () => clearTimeout(t); }, [text]);
  const { data, problem, reload, put } = useGet<CalibratePage>(`/api/calibrate?${q}`);
  const { act, busy, trouble } = useAct();
  // Several people calibrate together, so everyone's screen keeps up by itself.
  useEffect(() => { if (!data?.open) return; const t = setInterval(() => document.visibilityState === 'visible' && reload(), 15000); return () => clearInterval(t); }, [data?.open, reload]);
  if (problem) return <Trouble problem={problem} again={reload} />;
  if (!data) return <Loading lines={8} />;
  const pages = Math.ceil(data.matched / data.size), canSet = data.open && data.scope !== 'coverage', filtered = ['q', 'level', 'country', 'rated', 'only'].some((k) => q.get(k));
  const rate = (r: CalibrateRow, aspect: 'what' | 'how', to: RatingValue) => {
    const was = r[aspect];
    const move = (c: Counts): Counts => ({ ...c, [to]: c[to] + 1, ...(was ? { [was]: c[was] - 1 } : {}) });
    put({ ...data, [aspect]: move(data[aspect]), rows: data.rows.map((x) => (x.id === r.id ? { ...x, [aspect]: to } : x)) });
    void act(async () => { try { await send('/api/calibrate/rate', { people: [r.id], [aspect]: to, was: { what: r.what, how: r.how } }); setMine((n) => n + 1); say(`Saved. ${r.name}, ${aspect === 'what' ? 'What' : 'How'}: ${to}`); } finally { reload(); } });
  };
  const bulk = (aspect: 'what' | 'how', to: RatingValue) => act(async () => { const n = chosen.size; await send('/api/calibrate/rate', { people: [...chosen], [aspect]: to }); setMine((m) => m + n); setChosen(new Set()); say(`Saved. ${many(n, 'person', 'people')}, ${aspect === 'what' ? 'What' : 'How'}: ${to}`); reload(); });
  const free = data.rows.filter((r) => r.can);
  const under = (r: CalibrateRow, aspect: 'What' | 'How') => {
    const k = aspect === 'What' ? 'what' : 'how', mid = r[aspect === 'What' ? 'midWhat' : 'midHow'], l = r.look.find((x) => x.aspect === aspect);
    return <>{r.was && r.was[k] !== r[k] && <small className="moved">{r.was[k] ? `Was ${r.was[k]}` : 'New'}</small>}{!(r.was && r.was[k] !== r[k]) && mid && mid !== r[k] && <small>Mid-year {mid}</small>}{l && <button type="button" className="link" style={{ fontSize: 13, fontWeight: 500, textAlign: 'left' }} onClick={() => setLook(l)}>{l.says}</button>}</>;
  };
  return (
    <div className="stack" style={{ gap: 32, paddingTop: 44 }}>
      <div className="row" style={{ justifyContent: 'space-between', gap: '16px 32px', alignItems: 'flex-end' }}><div><h1>Calibrate</h1><p className="muted" style={{ marginTop: 8 }}>{data.round === 'mid' ? 'Mid-year' : 'Final'} ratings {data.year}, {many(data.total, 'person', 'people')}. {!data.open ? 'HR has closed ratings.' : data.signed ? `You signed off on ${shortDate(data.signed)}.` : `Due ${shortDate(data.due)}.`}</p></div>{(data.toSign || data.signed) && <Link className="btn" to="/calibrate/sign">{data.toSign ? 'Review and sign off' : 'See your sign-off'}</Link>}</div>
      <div className="bar"><div className="tabs" role="group" aria-label="Whose people">{data.scopes.map((s) => <button key={s} type="button" aria-pressed={s === data.scope} onClick={() => { setChosen(new Set()); set({ scope: s, only: null }); }}>{SCOPE[s]}</button>)}</div></div>
      <section aria-label="Spread" className="stack" style={{ gap: 22 }}>
        <div className="pair">{(['what', 'how'] as const).map((k) => <div key={k} className="stack" style={{ gap: 22 }}><Spread label={k === 'what' ? 'What' : 'How'} counts={data[k]} {...(data.target ? { target: data.target } : {})} foot={false} /><Groups of={k} data={data} /></div>)}</div>
        <div className="row" style={{ justifyContent: 'space-between', gap: '4px 32px' }}><div className="tabs" role="group" aria-label="Spread by">{(['level', 'city', 'country'] as const).map((b) => <button key={b} type="button" aria-pressed={b === data.by} onClick={() => set({ by: b === 'level' ? null : b, page: q.get('page') })}>{{ level: 'By level', city: 'By city', country: 'By country' }[b]}</button>)}</div></div>
        <Foot><p>Percent Standout / Achiever / Needs Improvement</p>{data.target && <p>Dashed lines mark the target, {RATINGS.map((r) => data.target![r]).join(' / ')}</p>}{data.unrated > 0 && <p>{many(data.unrated, 'person has', 'people have')} no What or How yet</p>}</Foot>
      </section>
      {data.look && data.look.people > 0 && q.get('only') !== 'look' && <div className="card quiet row" style={{ flexDirection: 'row', justifyContent: 'space-between', padding: '18px 26px', gap: '8px 32px' }}><p>For {many(data.look.people, 'person', 'people')}, the evidence and the rating point different ways.</p><button type="button" className="link" onClick={() => set({ only: 'look' })}>Take a look</button></div>}
      <section className="stack" style={{ gap: 18 }} aria-label="People">
        <div className="row" style={{ gap: 12 }}>
          <label style={{ flex: '1 1 220px', maxWidth: 320 }}><span className="sr">Search by name or employee ID</span><input className="field" style={{ width: '100%' }} type="search" placeholder="Name or employee ID" value={text} onChange={(e) => setText(e.target.value)} /></label>
          <label><span className="sr">Rating</span><select className="field" value={q.get('rated') ?? ''} onChange={(e) => set({ rated: e.target.value })}><option value="">Any rating</option>{(['What', 'How'] as const).map((a) => <optgroup key={a} label={a}>{RATINGS.map((r) => <option key={r} value={`${a}:${r}`}>{a}: {r}</option>)}</optgroup>)}</select></label>
          <label><span className="sr">Level</span><select className="field" value={q.get('level') ?? ''} onChange={(e) => set({ level: e.target.value })}><option value="">Any level</option>{['Analyst', 'Associate', 'Vice President', 'Executive Director', 'Managing Director'].map((l) => <option key={l}>{l}</option>)}</select></label>
          <label><span className="sr">Country</span><select className="field" value={q.get('country') ?? ''} onChange={(e) => set({ country: e.target.value })}><option value="">Any country</option>{data.countries.map((c) => <option key={c} value={c}>{COUNTRY[c] ?? c}</option>)}</select></label>
          {data.changed > 0 && <button type="button" className="chip" aria-pressed={q.get('only') === 'changed'} onClick={() => set({ only: q.get('only') === 'changed' ? null : 'changed' })}>{data.changed} changed</button>}
          {data.look && data.look.people > 0 && <button type="button" className="chip" aria-pressed={q.get('only') === 'look'} onClick={() => set({ only: q.get('only') === 'look' ? null : 'look' })}>{data.look.people} to look at</button>}
          {filtered && <button type="button" className="link" onClick={() => { setText(''); set({ q: null, level: null, country: null, rated: null, only: null }); }}>Clear</button>}
        </div>
        {trouble && <p role="alert" className="bad">{trouble}</p>}<p className="sr" role="status">{said}</p>
        {data.rows.length === 0 ? <Empty title="Nobody matches">Clear the search or the filters.</Empty> : <>
          <div className="scroll" tabIndex={0} role="region" aria-label="Ratings, scrolls sideways"><table className="roster rates">
            <thead><tr>{canSet && <td style={{ width: 34 }}><label className="check"><input type="checkbox" checked={free.length > 0 && free.every((r) => chosen.has(r.id))} disabled={!free.length} onChange={(e) => setChosen((w) => { const n = new Set(w); for (const r of free) e.target.checked ? n.add(r.id) : n.delete(r.id); return n; })} /><span className="sr">Select everyone on this page</span></label></td>}<th scope="col">Name</th><th scope="col" className="extra">Level</th><th scope="col" className="extra">Org unit</th><th scope="col" className="extra">Manager</th><th scope="col" className="rating">What</th><th scope="col" className="rating">How</th></tr></thead>
            <tbody>{data.rows.map((r) => <tr key={r.id}>
              {canSet && <td>{r.can && <label className="check"><input type="checkbox" checked={chosen.has(r.id)} onChange={(e) => setChosen((w) => { const n = new Set(w); e.target.checked ? n.add(r.id) : n.delete(r.id); return n; })} /><span className="sr">Select {r.name}</span></label>}</td>}
              <th scope="row"><Link className="name" to={`/people/${r.id}`}>{r.name}</Link><ManagerDot directs={r.directs} total={r.total} name={r.name} /><small>{r.no}</small></th>
              <td className="extra">{r.level}<small>{r.city}</small></td><td className="extra">{r.unit}<small>{r.parent}</small></td><td className="extra">{r.manager}</td>
              {(['What', 'How'] as const).map((a) => { const k = a === 'What' ? 'what' : 'how'; return <td key={a} className="rating">{r.can ? <PickRating label={`${a} for ${r.name}`} value={r[k]} onPick={(v) => rate(r, k, v)} /> : r[k] ? <span className="row" style={{ gap: 8, minHeight: 32 }}><Rate value={r[k]!} label={a} /><span aria-hidden="true">{r[k]}</span></span> : <span className="muted">Not yet</span>}{under(r, a)}</td>; })}
            </tr>)}</tbody></table></div>
          <Foot status><p>{many(data.matched, 'person', 'people')}{pages > 1 && `, page ${data.page} of ${pages}`}</p>{data.open && <p>Changes save as you make them. {canSet && data.rows.some((r) => !r.can) && 'Ratings without a menu are signed off.'}</p>}{data.look === null && canSet && data.total > data.checkedUpTo && <p>Evidence checks run for up to {data.checkedUpTo.toLocaleString('en-US')} people at a time</p>}</Foot>
          {pages > 1 && <nav aria-label="Pages" className="row" style={{ gap: 12 }}><button type="button" className="btn" aria-disabled={data.page <= 1} onClick={() => data.page > 1 && set({ page: String(data.page - 1) })}>Previous</button><button type="button" className="btn" aria-disabled={data.page >= pages} onClick={() => data.page < pages && set({ page: String(data.page + 1) })}>Next</button></nav>}
        </>}
      </section>
      {data.units.length > 0 && <section className="stack" style={{ gap: 14, maxWidth: 720 }}><h2>Who has signed off</h2><ul className="lines">{data.units.map((u) => <li key={u.id}><span><b>{u.name}</b><br /><span className="when">{u.leader}</span></span><span className={`pill ${u.signed ? 'good' : 'off'}`}><i aria-hidden="true" />{u.signed ? shortDate(u.signed.on) : 'Waiting'}</span></li>)}</ul></section>}
      {chosen.size > 0 ? <div className="tray rise" role="region" aria-label="Selected people"><b>{chosen.size} selected</b>{(['what', 'how'] as const).map((k) => <label key={k}><span className="sr">Set {k === 'what' ? 'What' : 'How'} for everyone selected</span><select className="field" value="" disabled={busy} onChange={(e) => void bulk(k, e.target.value as RatingValue)}><option value="" disabled>{k === 'what' ? 'Set What' : 'Set How'}</option>{RATINGS.map((r) => <option key={r}>{r}</option>)}</select></label>)}<button type="button" className="link" onClick={() => setChosen(new Set())}>Clear</button></div>
        : mine > 0 && <div className="tray rise" role="region" aria-label="Your changes"><span><b>{many(mine, 'change')}</b>, saved</span><button type="button" className="link" onClick={() => act(async () => { const r = await send<{ back: number }>('/api/calibrate/undo'); setMine(0); say(`${many(r.back, 'rating')} put back`); reload(); })}>Undo all of mine</button>{data.toSign && <Link className="btn" to="/calibrate/sign">Review and sign off</Link>}</div>}
      <Popup open={Boolean(look)} onClose={() => setLook(undefined)} title={look?.name ?? ''}>{look && <><p>{look.says}. {look.aspect} is {(data.rows.find((r) => r.id === look.person)?.[look.aspect === 'What' ? 'what' : 'how'] ?? '').toString()}.</p><ul className="said" style={{ gap: 8 }}>{look.sources.map((s) => <li key={s}>{s}</li>)}</ul><div className="row" style={{ gap: 20 }}><button type="button" className="btn solid" onClick={() => act(async () => { await send('/api/calibrate/keep', { person: look.person, aspect: look.aspect }); setLook(undefined); reload(); })}>Keep the rating</button><Link to={`/people/${look.person}`}>Open the E360</Link></div><Foot>Counted from {look.aspect === 'What' ? 'goals' : 'feedback everyone can read'}. The decision is yours.</Foot></>}</Popup>
    </div>
  );
}

export function CalibrateSign() {
  useTitle('Sign off ratings');
  const [q, setQ] = useSearchParams();
  const { data, problem, reload } = useGet<SignPage>(`/api/calibrate/sign?${q}`);
  const { act, busy, trouble } = useAct();
  if (problem) return <Trouble problem={problem} again={reload} />;
  if (!data) return <Loading lines={8} />;
  const ready = !data.waits && !data.signed;
  const go = (path: string, unit: number) => act(async () => { await send(path, { unit }); reload(); });
  const change = (k: string, was: RatingValue | null, now: RatingValue) => was !== now && <span className="nowrap"><span className="muted">{k}: {was ? `${was} to ` : ''}</span>{now}</span>;
  return (
    <div className="stack" style={{ gap: 40, paddingTop: 32 }}>
      <div><Link to="/calibrate" className="muted" style={{ fontSize: 14 }}>Calibrate</Link><h1 style={{ marginTop: 10 }}>Sign off {data.round === 'mid' ? 'mid-year' : 'final'} ratings</h1><p className="muted" style={{ marginTop: 8 }}>{data.unit.name}, {many(data.total, 'person', 'people')}. Due {shortDate(data.due)}.</p>{data.mine.length > 1 && <label style={{ display: 'inline-block', marginTop: 14 }}><span className="sr">Unit</span><select className="field" value={data.unit.id} onChange={(e) => setQ({ unit: e.target.value })}>{data.mine.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>}</div>
      <div className="pair">{(['what', 'how'] as const).map((k) => <section key={k} className="stack" style={{ gap: 20 }}><h2>{k === 'what' ? 'What' : 'How'}</h2>{data.changed > 0 && <Spread label="As first rated" counts={data.before[k]} foot={false} thin />}<Spread label="What you are signing" counts={data.after[k]} {...(data.target ? { target: data.target } : {})} foot={false} />
        <table className="mini"><thead className="sr"><tr><th>Rating</th><th>Before</th><th>After</th><th>Share</th></tr></thead><tbody>{RATINGS.map((r) => <tr key={r}><th scope="row">{r}</th><td className="num muted">{data.before[k][r]}</td><td className="num"><b>{data.after[k][r]}</b></td><td className="num muted">{all(data.after[k]) ? ((data.after[k][r] / all(data.after[k])) * 100).toFixed(1) : '0.0'}%</td></tr>)}</tbody></table></section>)}</div>
      {data.target && <Foot>Dashed lines mark the target, {RATINGS.map((r) => data.target![r]).join(' / ')}</Foot>}
      <div className="pair">
        <section className="stack" style={{ gap: 14 }}><h2>{data.changed ? `${many(data.changed, 'rating')} changed` : 'Nothing changed'}</h2>{data.changes.length > 0 ? <ul className="lines">{data.changes.map((c) => <li key={c.id}><span><Link className="name" to={`/people/${c.id}`}>{c.name}</Link><br /><span className="when">By {c.by}</span></span><span className="stack" style={{ gap: 2, alignItems: 'flex-end' }}>{change('What', c.whatWas, c.what)}{change('How', c.howWas, c.how)}</span></li>)}</ul> : <p className="muted">Every rating is as managers first set it.</p>}{data.changed > data.changes.length && <Foot>The first {data.changes.length} are shown. See the rest in <Link to="/calibrate?scope=organization&only=changed">Calibrate</Link>.</Foot>}</section>
        <div className="stack" style={{ gap: 32 }}><section className="stack" style={{ gap: 14 }}><h2>Who signs</h2><Chain steps={data.chain} /></section>
          {data.below.length > 0 && <section className="stack" style={{ gap: 14 }}><h2>Units below</h2><ul className="lines">{data.below.map((u) => <li key={u.id}><span><b>{u.name}</b><br /><span className="when">{u.signed ? `Signed by ${u.signed.by}, ${shortDate(u.signed.on)}` : `Waiting for ${u.leader}`}</span></span>{u.canSendBack && <button type="button" className="link" onClick={() => void go('/api/calibrate/reopen', u.id)}>Send back<span className="sr"> {u.name}</span></button>}</li>)}</ul></section>}</div>
      </div>
      {trouble && <p role="alert" className="bad">{trouble}</p>}
      {data.signed ? <div className="card quiet rise" role="status"><p><b>Signed off by {data.signed.by} on {longDate(data.signed.on)}.</b> These ratings now hold still for everyone in {data.unit.name}.</p>{data.canReopen && <button type="button" className="link" style={{ alignSelf: 'flex-start' }} onClick={() => void go('/api/calibrate/reopen', data.unit.id)}>Open them again</button>}</div>
        : <div className="row" style={{ gap: 14 }}><button type="button" className="btn solid" aria-disabled={!ready || busy} onClick={() => ready && !busy && void go('/api/calibrate/sign', data.unit.id)}>Sign off {many(data.total, 'person', 'people')}</button><Link className="btn" to="/calibrate">Keep working</Link>{data.waits && <span className="muted">{data.waits}</span>}</div>}
      <Foot>After HR closes ratings, a rating changes only inside a review, one person at a time.</Foot>
    </div>
  );
}
