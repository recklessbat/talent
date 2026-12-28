import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import type { ApprovePage, CaseRow, Decision, DirectorsPage } from '@talent/api/contract';
import { longDate, send, shortDate, useAct, useGet, useTitle } from '../api.ts';
import { Chain, Decide, Foot, Loading, ManagerDot, Trouble } from '../parts.tsx';
import { BLUE, Compare, ShapeTable, Three, ThreeHead } from './Promote.tsx';

const SAY: Record<Decision, string> = { approve: 'Approve', 'send back': 'Send back', decline: 'Decline' };
const years = (from: string, today: string) => Math.max(0, Math.floor((Date.parse(today) - Date.parse(from)) / 31557600000));
const count = (n: number, one: string, more = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : more}`;
const names = (rows: CaseRow[]) => <>{rows.slice(0, 4).map((r, i) => <span key={r.case}>{i > 0 && ', '}<Link to={`/promote/case/${r.case}`}>{r.name}</Link></span>)}{rows.length > 4 && ` and ${count(rows.length - 4, 'other')}`}</>;

export function PromoteApprove() {
  useTitle('Approve promotions');
  const [q, setQ] = useSearchParams();
  const unit = q.get('unit');
  const { data, problem, reload, put } = useGet<ApprovePage>(`/api/promote/approve${unit ? `?unit=${unit}` : ''}`);
  const [chosen, setChosen] = useState<Set<number>>(new Set());
  const { act, busy, trouble } = useAct();
  if (problem) return <Trouble problem={problem} again={reload} />;
  if (!data) return <Loading lines={8} />;
  const compare = (q.get('compare') ?? '').split(',').map(Number).filter(Boolean);
  const set = (k: string, v: string | null) => setQ((was) => { const n = new URLSearchParams(was); v ? n.set(k, v) : n.delete(k); return n; });
  if (compare.length) return <Compare cases={compare} needed={data.needed} exit="Back to approvals" onExit={() => { setChosen(new Set()); set('compare', null); }} />;
  const { rows } = data, left = rows.filter((r) => !r.decision).length, going = rows.filter((r) => r.decision === null || r.decision === 'approve'), out = rows.filter((r) => r.decision && r.decision !== 'approve');
  // Every number follows the decisions as they are made.
  const I = { 'Managing Director': 3, 'Executive Director': 2, 'Vice President': 1, Associate: 0, Analyst: 0 } as const;
  const after = [...data.shape.after]; for (const r of out) { after[I[r.to]]!--; after[I[r.level]]!++; }
  const decide = (cases: number[], d: Decision | null) => { put({ ...data, rows: rows.map((r) => (cases.includes(r.case) ? { ...r, decision: d } : r)) }); void act(async () => { try { await send('/api/promote/decide', { unit: data.unit.id, cases, decision: d }); } catch (e) { reload(); throw e; } }); };
  const short = going.filter((r) => r.confirmed < data.needed), today = new Date().toISOString();
  const all = rows.map((r) => r.case), every = rows.length > 0 && chosen.size === rows.length;
  const approve = () => act(async () => { await send('/api/promote/approve', { unit: data.unit.id }); setChosen(new Set()); reload(); window.scrollTo(0, 0); });
  const levels = (['Managing Director', 'Executive Director', 'Vice President', 'Associate'] as const).map((l) => [l, going.filter((r) => r.to === l)] as const).filter(([, r]) => r.length);
  return (
    <div className="stack" style={{ gap: 44, paddingTop: 32, ...BLUE }}>
      <div><Link to="/promote" className="muted" style={{ fontSize: 14 }}>Back to the slate</Link><h1 style={{ marginTop: 10 }}>{rows.length ? `${count(rows.length, 'promotion')} to decide` : data.done ? 'Promotions approved' : 'Nothing to decide yet'}</h1><p className="muted" style={{ marginTop: 8 }}>{data.unit.name}, effective January {data.year}. Due {shortDate(data.due)}.</p>{data.mine.length > 1 && <label style={{ display: 'inline-block', marginTop: 14 }}><span className="sr">Unit</span><select className="field" value={data.unit.id} onChange={(e) => set('unit', e.target.value)}>{data.mine.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>}</div>
      {!rows.length && data.done && <div className="card quiet rise" role="status"><p><b>{count(data.done.approve, 'person', 'people')} approved</b>{data.done['send back'] > 0 && `, ${data.done['send back']} sent back`}{data.done.decline > 0 && `, ${data.done.decline} declined`}, on {longDate(data.done.on)}.</p>{data.withManagers > 0 && <p className="muted">{count(data.withManagers, 'form is', 'forms are')} with managers. They come back to you here.</p>}</div>}
      {data.below.length > 0 && <div className="card quiet"><p><b>{data.below.length === 1 ? data.below[0]!.leader : `${data.below.length} leaders`} still {data.below.length === 1 ? 'has' : 'have'} {count(data.below.reduce((n, b) => n + b.n, 0), 'person', 'people')} to decide on.</b> You can approve the slate once {data.below.length === 1 ? 'they are' : 'everyone is'} done.</p></div>}
      <div className="pair"><section className="stack" style={{ gap: 18 }}><h2>Your organization, before and after</h2><ShapeTable shape={{ before: data.shape.before, after }} /></section>
        <section className="stack" style={{ gap: 18 }}><h2>Who you are promoting</h2><ul className="lines">{levels.map(([l, r]) => <li key={l} style={{ display: 'block' }}><b>{r.length} to {l}</b><p>{names(r)}</p></li>)}<li><span>Against last January</span><b className="num">{going.length} and {data.lastYear}</b></li><li><span>{data.needed === 3 ? 'Three' : data.needed} confirmed sponsors</span><b className="num">{going.length - short.length} of {going.length}</b></li></ul>
          {short.length > 0 && <p className="muted">{names(short)} {short.length === 1 ? 'goes' : 'go'} through only once {data.needed === 3 ? 'three sponsors have' : 'enough sponsors have'} confirmed.</p>}{data.withHr > 0 && <p className="muted">HR is still checking {count(data.withHr, 'person', 'people')}.</p>}</section></div>
      <section className="stack" style={{ gap: 14, maxWidth: 720 }}><h2>Who approves</h2><Chain steps={data.chain} /></section>
      {rows.length > 0 && <section className="stack" style={{ gap: 18 }} aria-label="Candidates"><div><h2>Candidates</h2><p className="muted" style={{ marginTop: 6 }}>Decide one person at a time, or select several and decide together.</p></div>
        <label className="check" style={{ alignSelf: 'flex-start' }}><input type="checkbox" checked={every} onChange={(e) => setChosen(new Set(e.target.checked ? all : []))} /><b>Select all {rows.length}</b></label>
        {trouble && <p role="alert" className="bad">{trouble}</p>}
        <div className="scroll" tabIndex={0} role="region" aria-label="Candidates, scrolls sideways"><table className="roster" style={{ minWidth: 1200 }}><thead><tr><td style={{ width: 32 }}><span className="sr">Select</span></td><th scope="col">Name</th><th scope="col">Form</th><th scope="col">What<br /><ThreeHead recent={rows[0]!.recent} /></th><th scope="col">How<br /><ThreeHead recent={rows[0]!.recent} /></th><th scope="col">Tenure</th><th scope="col">Reports</th><th scope="col">Manager</th><th scope="col">Org unit</th><th scope="col">Decision</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.case}><td><label className="check"><input type="checkbox" checked={chosen.has(r.case)} onChange={(e) => setChosen((w) => { const n = new Set(w); e.target.checked ? n.add(r.case) : n.delete(r.case); return n; })} /><span className="sr">Select {r.name}</span></label></td>
            <th scope="row"><Link className="name" to={`/people/${r.id}`}>{r.name}</Link><ManagerDot directs={r.directs} total={r.total} name={r.name} /><small>to {r.to}</small></th><td><Link to={`/promote/case/${r.case}`}>Open<span className="sr"> the form for {r.name}</span></Link><small className="nowrap" style={r.confirmed < data.needed ? { color: 'var(--warn)' } : {}}>{count(r.confirmed, 'sponsor')}</small></td><td><Three recent={r.recent} of="what" /></td><td><Three recent={r.recent} of="how" /></td>
            <td className="nowrap">{count(years(r.hired, today), 'year')}<small>{years(r.since, today)} in level</small></td><td className="nowrap">{r.directs ? <>{r.directs} direct<small>{r.total} in all</small></> : 'None'}</td><td>{r.manager}</td><td>{r.unit}<small>{r.city}</small></td>
            <td><Decide tight label={`Decision for ${r.name}`} options={['Approve', 'Send back', 'Decline']} value={r.decision ? (SAY[r.decision] as 'Approve') : null} onChange={(v) => decide([r.case], (Object.keys(SAY) as Decision[]).find((k) => SAY[k] === v)!)} /></td></tr>)}</tbody></table></div>
        <Foot><p>Sending someone back returns the form to the manager who nominated them. Nobody is asked for a reason.</p></Foot></section>}
      {rows.length > 0 && <div className="tray" role="region" aria-label="Decide">{chosen.size > 0 ? <><b>{chosen.size} selected</b>{(Object.keys(SAY) as Decision[]).map((d) => <button key={d} type="button" className="btn" onClick={() => { decide([...chosen], d); setChosen(new Set()); }}>{SAY[d]}</button>)}{chosen.size <= 4 && <button type="button" className="link" onClick={() => set('compare', [...chosen].join(','))}>{chosen.size === 1 ? 'See the details' : 'Compare'}</button>}<button type="button" className="link" onClick={() => setChosen(new Set())}>Clear</button></>
        : <><span role="status"><b>{left ? `${left} to decide` : `${going.length} approved`}</b>{!left && out.length > 0 && `, ${out.length} sent back or declined`}</span>{left > 0 && <button type="button" className="link" onClick={() => setChosen(new Set(all))}>Select all {rows.length}</button>}<button type="button" className="btn" style={{ marginLeft: 'auto' }} aria-disabled={left > 0 || busy || data.below.length > 0} onClick={() => !left && !busy && !data.below.length && void approve()}>{going.length ? `Approve ${count(going.length, 'promotion')}` : 'Finish'}</button></>}</div>}
    </div>
  );
}

export function PromoteDirectors() {
  useTitle('Managing Director numbers');
  const { data, problem, reload, put } = useGet<DirectorsPage>('/api/promote/directors');
  const { act, busy, trouble } = useAct();
  if (problem) return <Trouble problem={problem} again={reload} />;
  if (!data) return <Loading lines={8} />;
  const all = (k: 'people' | 'today' | 'last' | 'moving' | 'waiting') => data.rows.reduce((n, r) => n + r[k], 0), waiting = data.rows.filter((r) => r.waiting), share = (n: number, of: number) => (of ? `${((n / of) * 100).toFixed(1)}%` : '0.0%');
  const go = (body: object) => act(async () => put(await send<DirectorsPage>('/api/promote/directors', body)));
  return (
    <div className="stack" style={{ gap: 36, paddingTop: 32, ...BLUE }}><div><Link to="/promote" className="muted" style={{ fontSize: 14 }}>Promote</Link><h1 style={{ marginTop: 10 }}>Managing Director numbers</h1><p className="muted" style={{ marginTop: 8 }}>Effective January {data.year}. Due {shortDate(data.due)}.</p></div>
      {trouble && <p role="alert" className="bad">{trouble}</p>}
      <div className="stack" style={{ gap: 12 }}><div className="scroll" tabIndex={0} role="region" aria-label="By business, scrolls sideways"><table className="roster nums" style={{ minWidth: 900 }}><thead><tr><th scope="col">Business</th><th scope="col">Today</th><th scope="col">Last January</th><th scope="col">This January</th><th scope="col">Share today</th><th scope="col">Share after</th><th scope="col">Now</th><td /></tr></thead>
        <tbody>{data.rows.map((r) => <tr key={r.id}><th scope="row"><b>{r.business}</b><small>{r.leader}</small></th><td>{r.today}</td><td className="muted">{r.last}</td><td><b>{r.moving}</b></td><td className="muted">{share(r.today, r.people)}</td><td><b>{share(r.today + r.moving, r.people)}</b></td><td>{r.waiting ? <span className="pill off"><i aria-hidden="true" />{r.waiting} to decide</span> : <span className="pill good"><i aria-hidden="true" />Finished</span>}</td><td>{data.canSign && !data.signed && r.moving > 0 && !r.waiting && <button type="button" className="link" onClick={() => void go({ act: 'send back', unit: r.id })}>Send back<span className="sr"> {r.business}</span></button>}</td></tr>)}
          <tr><th scope="row"><b>All businesses</b></th><td>{all('today')}</td><td className="muted">{all('last')}</td><td><b>{all('moving')}</b></td><td className="muted">{share(all('today'), all('people'))}</td><td><b>{share(all('today') + all('moving'), all('people'))}</b></td><td /><td /></tr></tbody></table></div><Foot>Share is Managing Directors out of everyone in the business. Names stay with each business.</Foot></div>
      {data.signed ? <div className="card quiet" role="status"><p><b>Signed by {data.signed.by} on {longDate(data.signed.on)}.</b> HR signs off next.</p></div> : data.canSign ? <div className="row" style={{ gap: 16 }}><button type="button" className="btn solid" aria-disabled={waiting.length > 0 || busy} onClick={() => !waiting.length && !busy && void go({ act: 'sign' })}>Sign off {count(all('moving'), 'move')}</button>{waiting.length > 0 && <span className="muted">Waiting for {waiting.map((w) => w.business).join(', ')}</span>}</div> : <p className="muted">The operating committee signs these.</p>}</div>
  );
}
