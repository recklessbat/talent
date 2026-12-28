import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { SHORT } from '@talent/core';
import type { CaseFull, CaseRow, PromotePage, Scope, Shape } from '@talent/api/contract';
import { send, shortDate, useAct, useGet, useTitle } from '../api.ts';
import { PersonPicker } from '../forms.tsx';
import { accent, CompareHead, Decide, Empty, Foot, Loading, ManagerDot, Popup, Trouble } from '../parts.tsx';

export const BLUE = accent('#1F4FA3');
const SCOPE: Record<Scope, string> = { directs: 'Your directs', organization: 'Your organization', coverage: 'Your coverage' };
const people = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'person' : 'people'}`;
const NAMES = ['Managing Director', 'Executive Director', 'Vice President', 'Below VP'];
const total = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const pct = (n: number, all: number) => (all ? `${((n / all) * 100).toFixed(1)}%` : '0.0%');

/** The organization by level, today and after. Dashed is before, solid is after. */
export function ShapeTable({ shape, moves, last }: { shape: Shape; moves?: number[]; last?: number[] }) {
  const all = total(shape.before), top = Math.max(...shape.before, ...shape.after, 1);
  const line = (name: string, before: number, after: number, m?: number, l?: number, bar = true) => <tr key={name} className={bar ? '' : 'sum'}><th scope="row">{name}</th><td className="wide">{bar && <span className="funnel" aria-hidden="true">{after > 0 && <i style={{ width: `${(after / top) * 100}%` }} />}{before > 0 && <b style={{ width: `${(before / top) * 100}%` }} />}</span>}</td>{moves && <><td className="num"><b style={{ color: 'var(--accent)' }}>{m || ''}</b></td><td className="num muted past">{l || ''}</td></>}<td className="num nowrap"><span className="muted">{before.toLocaleString('en-US')} to </span><b>{after.toLocaleString('en-US')}</b></td><td className="num nowrap"><span className="muted">{pct(before, all)} to </span><b>{pct(after, all)}</b></td></tr>;
  const four = (x: number[]) => [x[4]!, x[3]!, x[2]!, 0], m = moves && four(moves), l = last && four(last);
  const b = [...shape.before].reverse(), a = [...shape.after].reverse();
  return <div className="stack" style={{ gap: 12 }}><div className="scroll" tabIndex={0} role="region" aria-label="People by level"><table className="shape"><thead><tr><th scope="col"><span className="sr">Level</span></th><td className="wide" />{moves && <><th scope="col">Moving</th><th scope="col" className="past">Last year</th></>}<th scope="col">People</th><th scope="col">Share</th></tr></thead><tbody>{NAMES.map((n, i) => line(n, b[i]!, a[i]!, m?.[i], l?.[i]))}{line('VP and above', b[0]! + b[1]! + b[2]!, a[0]! + a[1]! + a[2]!, m && total(m), l && total(l), false)}</tbody></table></div><Foot>Dashed is before, solid is after</Foot></div>;
}
const TONES = [['Managing Director', '#173a7a', 4], ['Executive Director', '#3d6cc4', 3], ['Vice President', '#8fb0e4', 2], ['Associate', '#cddcf5', 1]] as const;
function YearBars({ moves }: { moves: PromotePage['moves'] }) {
  const top = Math.max(1, ...moves.map((m) => total(m.levels)));
  return <figure className="stack" style={{ gap: 16 }}><div className="row" style={{ gap: '4px 16px', fontSize: 13 }}>{TONES.map(([n, c]) => <span key={n} className="row" style={{ gap: 7 }}><i aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 2, background: c }} />{n}</span>)}</div>
    <div className="years">{moves.map((m) => <div key={m.year} role="img" aria-label={`January ${m.year}: ${TONES.map(([n, , i]) => `${m.levels[i]} to ${n}`).join(', ')}`} title={TONES.map(([n, , i]) => `${m.levels[i]} to ${n}`).join('\n')}><b className="num">{total(m.levels)}</b><span style={{ height: `${(total(m.levels) / top) * 150}px` }}>{TONES.map(([n, c, i]) => m.levels[i]! > 0 && <i key={n} style={{ flex: m.levels[i], background: c }} />)}</span><small className="num">{m.year}</small></div>)}</div><Foot>Promotions each January</Foot></figure>;
}
/** Three years side by side, oldest first. */
export const Three = ({ recent, of }: { recent: CaseRow['recent']; of: 'what' | 'how' }) => <span className="three">{recent.map((r) => <span key={r.year} title={`${r.year}: ${r[of] ?? 'not rated'}`} className={r[of] === 'Standout' ? 'so' : ''}><span aria-hidden="true">{r[of] ? SHORT[r[of]!] : '·'}</span><span className="sr">{r.year}: {r[of] ?? 'not rated'}. </span></span>)}</span>;
export const ThreeHead = ({ recent }: { recent: CaseRow['recent'] | undefined }) => <span className="three" aria-hidden="true">{recent?.map((r) => <span key={r.year}>’{String(r.year).slice(2)}</span>)}</span>;
export const Sponsored = ({ c, needed }: { c: CaseRow; needed: number }) => <>{c.confirmed} of {needed}<small style={c.confirmed < needed ? { color: 'var(--warn)' } : {}}>{c.confirmed >= needed ? 'confirmed' : c.declined && !c.asked ? `${c.declined} declined` : c.asked ? `${c.asked} to answer` : 'confirmed'}</small></>;

const remember = (k: string, v?: string) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { /* private window */ } return null; };

function Eligible({ c, onDone }: { c: CaseRow; onDone: () => void }) {
  const { act, trouble } = useAct();
  const [why, setWhy] = useState(c.reason ?? '');
  const save = (eligible: boolean, reason?: string) => act(async () => { await send(`/api/promote/case/${c.case}/eligible`, { eligible, ...(reason ? { reason } : {}) }, 'PUT'); onDone(); });
  if (!['on the radar', 'not eligible'].includes(c.outcome)) return <>{c.eligible ? 'Eligible' : 'Not eligible'}</>;
  return <div className="stack" style={{ gap: 8 }}><Decide label={`Eligibility for ${c.name}`} options={['Eligible', 'Not eligible']} value={c.eligible === null ? null : c.eligible ? 'Eligible' : 'Not eligible'} onChange={(v) => void save(v === 'Eligible')} />{c.eligible === false && <label><span className="sr">Reason, HR only</span><input className="field" style={{ width: '100%', minHeight: 36, fontSize: 14 }} placeholder="Reason, HR only. Optional" maxLength={300} value={why} onChange={(e) => setWhy(e.target.value)} onBlur={() => why !== (c.reason ?? '') && void save(false, why)} /></label>}{trouble && <small role="alert" className="bad">{trouble}</small>}</div>;
}

export function Compare({ cases, needed, exit, onExit }: { cases: number[]; needed: number; exit: string; onExit: () => void }) {
  const { data, problem, reload } = useGet<CaseFull[]>(`/api/promote/compare?cases=${cases.join(',')}`);
  useEffect(() => { window.scrollTo(0, 0); }, []);
  if (problem) return <Trouble problem={problem} again={reload} />;
  if (!data) return <Loading />;
  const row = (name: ReactNode, cell: (c: CaseFull) => ReactNode) => <tr><th scope="row">{name}</th>{data.map((c) => <td key={c.case}>{cell(c)}</td>)}</tr>;
  const years = (d: string) => { const n = Math.floor((Date.now() - Date.parse(d)) / 31557600000); return n < 1 ? 'Under a year' : `${n} ${n === 1 ? 'year' : 'years'}`; };
  return <div className="stack" style={{ gap: 0, paddingTop: 32, ...BLUE }}><CompareHead names={data.map((c) => c.name)} exit={exit} onExit={onExit} />
    <div className="scroll" tabIndex={0} role="region" aria-label="Side by side"><table className="side" style={{ minWidth: 160 + data.length * 240 }}><thead><tr><td />{data.map((c) => <th key={c.case} scope="col"><Link className="name" to={`/people/${c.id}`}>{c.name}</Link><small>{c.job}</small></th>)}</tr></thead><tbody>
      {row('Moving to', (c) => <>{c.to}<small>from {c.level}, {years(c.since)} in level</small></>)}{row('At the firm', (c) => <>{years(c.hired)}<small>{c.unit}, {c.city}</small></>)}{row('Leads', (c) => (c.directs ? <>{c.directs} direct<small>{c.total} in all</small></> : 'Nobody yet'))}
      {row(<>What<br /><ThreeHead recent={data[0]!.recent} /></>, (c) => <Three recent={c.recent} of="what" />)}{row(<>How<br /><ThreeHead recent={data[0]!.recent} /></>, (c) => <Three recent={c.recent} of="how" />)}
      {row('Why now', (c) => c.why || <span className="muted">Not written yet</span>)}{row('At the next level', (c) => c.next || <span className="muted">Not written yet</span>)}
      {row('Sponsors', (c) => <div className="stack" style={{ gap: 14 }}><span>{c.confirmed} of {needed} confirmed</span>{c.sponsors.map((s) => <span key={s.id}><b style={{ fontWeight: 500 }}>{s.name}</b><small>{s.knows}, {s.answer === 'asked' ? 'has not answered' : s.answer}</small>{s.strengths.length > 0 && <small>Sees {s.strengths.join(', ').toLowerCase()}</small>}{s.development.length > 0 && <small>Would develop {s.development.join(', ').toLowerCase()}</small>}{s.note && <small>“{s.note}”</small>}</span>)}</div>)}
      {row('HR eligibility', (c) => (c.eligible === null ? 'HR is checking' : c.eligible ? 'Eligible' : 'Not eligible'))}
    </tbody></table></div></div>;
}

export function Promote() {
  useTitle('Promote');
  const [q, setQ] = useSearchParams();
  const go = useNavigate();
  const [chosen, setChosen] = useState<number[]>([]), [numbers, setNumbers] = useState(remember('promote-numbers') !== 'hidden'), [who, setWho] = useState<{ id: number; name: string }>(), [naming, setNaming] = useState(false);
  const set = (next: Record<string, string | null>, replace = true) => setQ((was) => { const n = new URLSearchParams(was); for (const [k, v] of Object.entries(next)) v ? n.set(k, v) : n.delete(k); return n; }, { replace });
  const compare = (q.get('compare') ?? '').split(',').map(Number).filter(Boolean);
  const keep = new URLSearchParams([...q].filter(([k]) => ['scope', 'year', 'page'].includes(k)));
  const { data, problem, reload } = useGet<PromotePage>(`/api/promote?${keep}`);
  const { act, busy, trouble, clear } = useAct();
  const wanted = q.get('nominate'), name = q.get('name');
  useEffect(() => { if (wanted && name) { setWho({ id: Number(wanted), name }); setNaming(true); set({ nominate: null, name: null }); } }, [wanted, name]);
  if (problem) return <Trouble problem={problem} again={reload} />;
  if (!data) return <Loading lines={8} />;
  if (compare.length) return <Compare cases={compare} needed={data.needed} exit="Back to the slate" onExit={() => { setChosen([]); set({ compare: null }); }} />;
  const at = data.years.find((y) => y.year === data.year)!, open = at.state === 'Open', hr = data.scope === 'coverage', on = data.rows.filter((r) => r.outcome === 'on the radar').length;
  const next = data.years.find((y) => y.state === 'Open'), into = open ? data.year : next?.year;
  const nominate = (ids: number[]) => act(async () => { const r = await send<{ cases: number[] }>('/api/promote/nominate', { people: ids, year: into }); setNaming(false); setWho(undefined); if (ids.length === 1) go(`/promote/case/${r.cases[0]}`); else reload(); });
  const pages = Math.ceil(data.total / data.size);
  return (
    <div className="stack" style={{ gap: 36, paddingTop: 44, ...BLUE }}>
      <div className="row" style={{ justifyContent: 'space-between', gap: '18px 32px', alignItems: 'flex-end' }}><div><h1>Promote</h1><p className="muted" style={{ marginTop: 8 }}>{open ? 'Open for nominations. Sponsors and the form can follow.' : at.state === 'Final' ? 'Final. Managers can tell people.' : `In review. Approve by ${shortDate(data.due!)}.`}</p></div>
        <div className="row picks" style={{ gap: 10 }} role="group" aria-label="Which January">{data.years.map((y) => <button key={y.year} type="button" aria-pressed={y.year === data.year} onClick={() => { setChosen([]); set({ year: String(y.year), page: null }); }}><b>January {y.year}</b><small>{y.state}</small></button>)}</div></div>
      {data.asks.length > 0 && !hr && <div className="stack" style={{ gap: 12 }}>{data.asks.map((a) => <div key={a.case} className="card quiet row" style={{ flexDirection: 'row', justifyContent: 'space-between', padding: '18px 26px', gap: '8px 32px' }}><p>{a.by} asked you to sponsor {a.name} for {a.to}, January {a.year}.</p><Link className="btn" to={`/promote/sponsor/${a.case}`}>Respond<span className="sr"> about {a.name}</span></Link></div>)}</div>}
      <section className="stack" style={{ gap: 26 }} aria-label="Numbers"><div className="row" style={{ justifyContent: 'space-between', gap: '8px 24px' }}><p>{people(total(data.moves[2]!.levels))} {open ? 'on the radar' : 'nominated'}, against {total(data.moves[1]!.levels)} the year before</p><button type="button" className="link" aria-expanded={numbers} onClick={() => { remember('promote-numbers', numbers ? 'hidden' : 'shown'); setNumbers(!numbers); }}>{numbers ? 'Hide numbers' : 'Show numbers'}</button></div>
        {numbers && <div className="split rise"><div className="stack" style={{ gap: 18 }}><h2>Shape of {hr ? 'your coverage' : data.scope === 'directs' ? 'your team' : 'your organization'}</h2><ShapeTable shape={data.shape} moves={data.moves[2]!.levels} last={data.moves[1]!.levels} /></div><div className="stack" style={{ gap: 18 }}><h2>Promotions</h2><YearBars moves={data.moves} /></div></div>}</section>
      <section className="stack" style={{ gap: 20 }} aria-label="Slate">
        <div className="row" style={{ justifyContent: 'space-between', gap: '14px 32px', alignItems: 'flex-end' }}><div className="bar" style={{ flex: '1 1 320px' }}><div className="tabs" role="group" aria-label="Whose people">{data.scopes.map((s) => <button key={s} type="button" aria-pressed={s === data.scope} onClick={() => { setChosen([]); set({ scope: s, page: null }); }}>{SCOPE[s]}</button>)}</div></div>
          <div className="row" style={{ gap: 12 }}>{data.committee && !open && <Link className="btn" to="/promote/directors">Managing Director numbers</Link>}{open && !hr ? <button type="button" className="btn solid" onClick={() => setNaming(true)}>Nominate someone</button> : data.toApprove && !open && <Link className="btn" to="/promote/approve">Go to approvals</Link>}</div></div>
        {trouble && !naming && <p role="alert" className="bad">{trouble}</p>}
        {data.rows.length === 0 ? <Empty title={`Nobody is on the ${data.year} radar yet`}>{open && 'Nominate someone, or bring back a person who was considered before.'}</Empty> : <>
          <div className="scroll" tabIndex={0} role="region" aria-label="Slate, scrolls sideways"><table className="roster" style={{ minWidth: hr ? 1260 : 1160 }}><thead><tr><td style={{ width: 32 }}><span className="sr">Select</span></td><th scope="col">Name</th><th scope="col">Moving to</th><th scope="col">Org unit</th><th scope="col">Form</th><th scope="col">Sponsors</th><th scope="col">What<br /><ThreeHead recent={data.rows[0]!.recent} /></th><th scope="col">How<br /><ThreeHead recent={data.rows[0]!.recent} /></th><th scope="col" style={hr ? { width: 230 } : {}}>HR eligibility</th><th scope="col">Now</th></tr></thead>
            <tbody>{data.rows.map((c) => <tr key={c.case} className={c.outcome === 'on the radar' || c.outcome === 'promoted' ? '' : 'faint'}><td><label className="check"><input type="checkbox" checked={chosen.includes(c.case)} disabled={!chosen.includes(c.case) && chosen.length >= 4} onChange={(e) => setChosen((w) => (e.target.checked ? [...w, c.case] : w.filter((x) => x !== c.case)))} /><span className="sr">Select {c.name}</span></label></td>
              <th scope="row"><Link className="name" to={`/people/${c.id}`}>{c.name}</Link><ManagerDot directs={c.directs} total={c.total} name={c.name} /><small>{c.no}</small></th><td>{c.to}<small>from {c.level}</small></td><td>{c.unit}<small>{c.city}</small></td>
              <td><Link to={`/promote/case/${c.case}`}>{{ 'not started': 'Not started', draft: 'Draft', complete: 'Complete' }[c.form]}<span className="sr"> form for {c.name}</span></Link><small>by {c.by}</small></td><td><Sponsored c={c} needed={data.needed} /></td><td><Three recent={c.recent} of="what" /></td><td><Three recent={c.recent} of="how" /></td>
              <td>{hr ? <Eligible c={c} onDone={reload} /> : c.eligible === null ? <span className="muted">{open ? 'Not yet' : 'HR is checking'}</span> : c.eligible ? 'Eligible' : 'Not eligible'}</td><td>{c.step}</td></tr>)}</tbody></table></div>
          <Foot status><p>{people(data.total)}{pages > 1 && `, page ${data.page} of ${pages}`}. {on} still on the radar.</p><p>Nobody is told they were nominated. Select up to four people to compare.</p></Foot>
          {pages > 1 && <nav aria-label="Pages" className="row" style={{ gap: 12 }}><button type="button" className="btn" aria-disabled={data.page <= 1} onClick={() => data.page > 1 && set({ page: String(data.page - 1) })}>Previous</button><button type="button" className="btn" aria-disabled={data.page >= pages} onClick={() => data.page < pages && set({ page: String(data.page + 1) })}>Next</button></nav>}
        </>}
      </section>
      {data.considered.length > 0 && <section className="stack" style={{ gap: 18 }}><div className="row" style={{ justifyContent: 'space-between', gap: '10px 32px', alignItems: 'flex-end' }}><div><h2>Considered before</h2><p className="muted" style={{ marginTop: 6, maxWidth: 560 }}>Adding someone brings back their last form as a draft and asks their sponsors again.</p></div>{data.considered.length > 1 && <button type="button" className="link" onClick={() => void nominate(data.considered.map((c) => c.id))}>Add all {data.considered.length} to {data.year}</button>}</div>
        <ul className="lines">{data.considered.map((c) => <li key={c.id}><span><Link className="name" to={`/people/${c.id}`}>{c.name}</Link><ManagerDot directs={c.directs} total={c.total} name={c.name} /><br /><span className="when">{c.level} to {c.to}. January {c.year}, {c.outcome}</span></span><button type="button" className="link" onClick={() => void nominate([c.id])}>Add to {data.year}<span className="sr">, {c.name}</span></button></li>)}</ul></section>}
      {chosen.length > 0 && <div className="tray rise" role="region" aria-label="Selected people"><b>{chosen.length} selected</b><button type="button" className="btn" onClick={() => set({ compare: chosen.join(',') }, false)}>{chosen.length === 1 ? 'See the details' : 'Compare'}</button>{open && !hr && <button type="button" className="link" onClick={() => act(async () => { for (const c of chosen) await send(`/api/promote/case/${c}/radar`, { what: 'off' }); setChosen([]); reload(); })}>Take off the radar</button>}<button type="button" className="link" onClick={() => setChosen([])}>Clear</button></div>}
      <Popup open={naming} onClose={() => { setNaming(false); setWho(undefined); clear(); }} title={`Nominate for January ${into ?? ''}`}>
        {who ? <p><b>{who.name}</b><button type="button" className="link" style={{ marginLeft: 16 }} onClick={() => setWho(undefined)}>Someone else</button></p> : <PersonPicker label="Who?" mine onPick={setWho} />}
        {trouble && <p role="alert" className="bad">{trouble}</p>}
        <div className="row" style={{ gap: 20 }}><button type="button" className="btn solid" aria-disabled={!who || busy} onClick={() => who && !busy && void nominate([who.id])}>Put on the radar</button></div><Foot>Nobody is told until promotions are final. The form and sponsors come next.</Foot></Popup>
    </div>
  );
}
