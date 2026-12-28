import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { RATINGS, type RatingValue } from '@talent/core';
import type { DraftState, Drafted, EvaluateHome, FeedbackItem, Focus, GoalView, Readout, ReviewPage, Scope, SelfPage } from '@talent/api/contract';
import { longDate, send, shortDate, useAct, useGet, useTitle } from '../api.ts';
import { Expand, Notes } from '../forms.tsx';
import { Empty, Foot, Loading, ManagerDot, Popup, Rate, SeenBy, Suggestion, Trouble, UpwardBars } from '../parts.tsx';
import { PickRating } from './Calibrate.tsx';
import { Piece } from './Feedback.tsx';
import { Status } from './Goals.tsx';

const first = (n: string) => n.split(' ')[0]!;
const SCOPE: Record<Scope, string> = { directs: 'Your directs', organization: 'Your organization', coverage: 'Your coverage' };

export function Evaluate() {
  useTitle('Evaluate');
  const [q, setQ] = useSearchParams();
  const [text, setText] = useState(q.get('q') ?? '');
  const set = (next: Record<string, string | null>) => setQ((was) => { const n = new URLSearchParams(was); if (!('page' in next)) n.delete('page'); for (const [k, v] of Object.entries(next)) v ? n.set(k, v) : n.delete(k); return n; }, { replace: true });
  useEffect(() => { const t = setTimeout(() => { if (text !== (q.get('q') ?? '')) set({ q: text.trim() || null }); }, 220); return () => clearTimeout(t); }, [text]);
  const { data, problem, reload } = useGet<EvaluateHome>(`/api/evaluate?${q}`);
  const { act, trouble } = useAct();
  if (problem) return <Trouble problem={problem} again={reload} />;
  if (!data) return <Loading lines={8} />;
  const { self, writing, sum } = data, pages = Math.ceil(data.total / data.size);
  return (
    <div className="stack" style={{ gap: 40, paddingTop: 44 }}>
      <h1>Evaluate</h1>
      <div className="pair">
        {self && <section className="card quiet"><h2>Your self-evaluation</h2><p className="muted">{self.submitted ? `Sent on ${shortDate(self.submitted)}. Your manager can read it.` : self.status === 'open' ? `Due ${shortDate(self.due)}.` : self.status === 'later' ? 'Opens in November.' : 'Closed.'}</p>{(self.status === 'open' || self.started) && <Link className={`btn${self.submitted || self.status !== 'open' ? '' : ' solid'}`} style={{ alignSelf: 'flex-start' }} to="/evaluate/self">{self.submitted || self.status !== 'open' ? 'Read it' : self.started ? 'Keep writing' : 'Write it'}</Link>}</section>}
        <section className="stack" style={{ gap: 14 }}><h2>Your readouts</h2>{data.readouts.length ? <ul className="lines">{data.readouts.map((r) => <li key={r.year}><Link to={`/evaluate/readout?year=${r.year}`}>{r.year}</Link><span className="when">Opened {longDate(r.on)}</span></li>)}</ul> : <p className="muted">None yet. One opens each year after you and your manager have talked.</p>}</section>
      </div>
      {data.scope && <section className="stack" style={{ gap: 24 }} aria-label="Reviews"><div><h2>Reviews for {data.year}</h2><p className="muted" style={{ marginTop: 6 }}>{data.locked ? `HR has locked the year. ${sum.talked} of ${sum.all} conversations have happened.` : `${sum.submitted.toLocaleString('en-US')} of ${sum.all.toLocaleString('en-US')} are written. ${writing.status === 'later' ? `Writing opens ${shortDate(writing.opens)}.` : `Due ${longDate(writing.due)}.`}`}</p></div>
        <div className="bar"><div className="tabs" role="group" aria-label="Whose people">{data.scopes.map((s) => <button key={s} type="button" aria-pressed={s === data.scope} onClick={() => set({ scope: s })}>{SCOPE[s]}</button>)}</div></div>
        {(data.scope !== 'directs' || data.total > 12 || q.get('q')) && <div className="row" style={{ gap: 12 }}><label style={{ flex: '1 1 240px', maxWidth: 360 }}><span className="sr">Search by name</span><input className="field" style={{ width: '100%' }} type="search" placeholder="Name" value={text} onChange={(e) => setText(e.target.value)} /></label><button type="button" className="chip" aria-pressed={q.get('left') === 'yes'} onClick={() => set({ left: q.get('left') === 'yes' ? null : 'yes' })}>Still to write</button></div>}
        {trouble && <p role="alert" className="bad">{trouble}</p>}
        {data.rows.length === 0 ? <Empty title="Nobody matches">Clear the search or the filter.</Empty> : <div className="scroll" tabIndex={0} role="region" aria-label="Reviews, scrolls sideways"><table className="roster" style={{ minWidth: 720 }}><thead><tr><th scope="col">Name</th>{data.scope !== 'directs' && <th scope="col">Manager</th>}<th scope="col">Self-evaluation</th><th scope="col">Review</th><td /></tr></thead><tbody>{data.rows.map((r) => <tr key={r.id}><th scope="row"><Link className="name" to={`/people/${r.id}`}>{r.name}</Link><ManagerDot directs={r.directs} total={r.total} name={r.name} /><small>{r.job}</small></th>{data.scope !== 'directs' && <td>{r.manager}</td>}<td>{r.self ? shortDate(r.self) : <span className="muted">Not yet</span>}</td>
          <td><span className={`pill ${r.review === 'submitted' ? 'good' : r.review === 'draft' ? 'warn' : 'off'}`}><i aria-hidden="true" />{{ submitted: 'Submitted', draft: 'Started', 'not started': 'Not started' }[r.review]}</span></td>
          <td style={{ textAlign: 'right' }}>{data.locked && r.mine && r.review === 'submitted' ? (r.talked ? <span className="when">Talked {shortDate(r.talked)}</span> : <button type="button" className="btn" onClick={() => act(async () => { await send(`/api/evaluate/review/${r.id}/talked`); reload(); })}>We talked<span className="sr">, {r.name}</span></button>) : r.mine && writing.status === 'open' ? <Link to={`/evaluate/${r.id}`}>{{ submitted: 'Read', draft: 'Keep writing', 'not started': 'Write' }[r.review]}<span className="sr"> the review for {r.name}</span></Link> : r.review === 'submitted' && <Link to={`/evaluate/${r.id}`}>Read<span className="sr"> the review for {r.name}</span></Link>}</td></tr>)}</tbody></table></div>}
        <Foot status><p>{data.total === 1 ? '1 person' : `${data.total.toLocaleString('en-US')} people`}{pages > 1 && `, page ${data.page} of ${pages}`}</p>{data.locked && <p>“We talked” opens the review and the ratings to that person.</p>}</Foot>
        {pages > 1 && <nav aria-label="Pages" className="row" style={{ gap: 12 }}><button type="button" className="btn" aria-disabled={data.page <= 1} onClick={() => data.page > 1 && set({ page: String(data.page - 1) })}>Previous</button><button type="button" className="btn" aria-disabled={data.page >= pages} onClick={() => data.page < pages && set({ page: String(data.page + 1) })}>Next</button></nav>}
      </section>}
      {data.changes.length > 0 && <section className="stack" style={{ gap: 14, maxWidth: 820 }}><h2>Ratings changed inside a review</h2><ul className="lines">{data.changes.map((c, i) => <li key={i}><span><Link className="name" to={`/people/${c.id}`}>{c.name}</Link><br /><span className="when">By {c.by}, {shortDate(c.on)}</span></span><span>{c.whatWas !== c.what && `What: ${c.whatWas} to ${c.what}`}{c.howWas !== c.how && ` How: ${c.howWas} to ${c.how}`}</span></li>)}</ul></section>}
    </div>
  );
}

// ---------- Evidence, beside whatever is being written ----------
function Tabs({ of, label }: { of: [string, ReactNode][]; label: string }) {
  const [at, set] = useState(of[0]![0]);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const i = Math.max(0, of.findIndex(([n]) => n === at));
  const go = (n: number) => { const k = (i + n + of.length) % of.length; set(of[k]![0]); refs.current[k]?.focus(); };
  return <section aria-label={label}><div className="bar" style={{ marginBottom: 24 }}><div className="tabs" role="tablist" aria-label={label}>{of.map(([n], k) => <button key={n} ref={(e) => { refs.current[k] = e; }} type="button" role="tab" aria-selected={k === i} tabIndex={k === i ? 0 : -1} onClick={() => set(n)} onKeyDown={(e) => { if (e.key === 'ArrowRight') { e.preventDefault(); go(1); } if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); } }}>{n}</button>)}</div></div><div role="tabpanel" aria-label={of[i]![0]} className="stack" style={{ gap: 22 }}>{of[i]![1]}</div></section>;
}
function Goals({ goals }: { goals: GoalView[] }) {
  if (!goals.length) return <p className="muted">No goals this year.</p>;
  return <div style={{ borderTop: '1px solid var(--line)' }}>{goals.map((g) => <Expand key={g.id} title={<><span style={{ fontWeight: 500 }}>{g.text}</span><br /><span className="when">{g.checkIns.length ? `${g.checkIns.length} ${g.checkIns.length === 1 ? 'check-in' : 'check-ins'}` : 'No check-ins'}{g.pinned.length > 0 && `, ${g.pinned.length} pinned`}</span></>} side={<Status s={g.status} />}>{g.checkIns.length + g.pinned.length === 0 ? <p className="muted">Nothing behind this one yet.</p> : <ul className="said">{g.checkIns.map((c) => <li key={c.id}><p className="when">{shortDate(c.on)}, {c.by}</p><p>{c.text}</p></li>)}{g.pinned.map((p) => <li key={`p${p.id}`}><p className="when">Pinned {p.source}, {shortDate(p.on)}</p><p>{p.text}</p></li>)}</ul>}</Expand>)}</div>;
}
const Said = ({ items, name }: { items: FeedbackItem[]; name?: string }) => items.length ? <ul className="said" style={{ gap: 20 }}>{items.map((f) => <div key={f.id}><Piece f={f} />{name && f.visibility === 'manager' && <p className="pill warn" style={{ marginTop: 6 }}><i aria-hidden="true" />Leaders only. {name} cannot see this</p>}</div>)}</ul> : <p className="muted">No feedback this year.</p>;
const Focuses = ({ focus }: { focus: Focus[] }) => focus.length ? <ul className="lines">{focus.map((f) => <li key={`${f.term}${f.opened}`}><span>{f.term}</span><span className="when">{f.status === 'closed' ? `Closed ${f.closed}, open since ${f.opened}` : f.status === 'reopened' ? `Came back in ${f.reopened}` : `Open since ${f.opened}`}</span></li>)}</ul> : <p className="muted">Nothing carried over.</p>;
const Words = ({ title, by, w }: { title: string; by?: string; w: { what: string; how: string } | null }) => w && <div className="card" style={{ gap: 12 }}><div className="row" style={{ justifyContent: 'space-between', gap: 12 }}><h3>{title}</h3>{by && <span className="when">{by}</span>}</div><dl className="facts brief"><dt>What</dt><dd>{w.what}</dd><dt>How</dt><dd>{w.how}</dd></dl></div>;
const Scale = ({ name, value }: { name: string; value: RatingValue }) => <div className="scale"><b>{name}</b>{RATINGS.map((r) => <span key={r} className={r === value ? 'on' : ''}>{r === value && <span className="sr">Chosen: </span>}{r}</span>)}</div>;

export function SelfEvaluation() {
  useTitle('Your self-evaluation');
  const { data, problem, reload, put } = useGet<SelfPage>('/api/evaluate/self');
  const [what, setWhat] = useState(''), [how, setHow] = useState(''), [saved, setSaved] = useState(''), [again, setAgain] = useState(false);
  const { act, busy, trouble } = useAct();
  const ready = useRef(false);
  useEffect(() => { if (data && !ready.current) { ready.current = true; setWhat(data.review.what); setHow(data.review.how); } }, [data]);
  const sent = data?.review.submitted, dirty = Boolean(data) && ready.current && (what.trim() !== data!.review.what || how.trim() !== data!.review.how);
  useEffect(() => { if (!dirty || sent || !data?.open) return; setSaved('Saving'); const t = setTimeout(() => void act(async () => { put(await send<SelfPage>('/api/evaluate/self', { what, how }, 'PUT')); setSaved('Saved'); }), 700); return () => clearTimeout(t); }, [what, how, dirty]);
  if (problem) return <Trouble problem={problem} again={reload} />;
  if (!data) return <Loading lines={8} />;
  const boss = first(data.manager ?? 'your manager'), full = what.trim() && how.trim(), locked = !data.open || (Boolean(sent) && !again);
  const submit = () => act(async () => { put(await send<SelfPage>('/api/evaluate/self', { what, how, submit: true }, 'PUT')); setAgain(false); setSaved(''); });
  return (
    <div className="stack" style={{ gap: 32, paddingTop: 32 }}><div><Link to="/evaluate" className="muted" style={{ fontSize: 14 }}>Evaluate</Link><h1 style={{ marginTop: 10 }}>Your self-evaluation</h1><p className="muted" style={{ marginTop: 8 }}>{!data.open ? 'Self-evaluations have closed.' : `Due ${shortDate(data.due)}. ${boss} reads it before ratings are settled.`}</p></div>
      <div className="write"><Tabs label="Your year" of={[['Goals', <Goals key="g" goals={data.goals} />], ['Feedback', <Said key="f" items={data.feedback} />], ['Focus areas', <Focuses key="o" focus={data.focus} />], ...(data.last ? [[`${data.last.year}`, <div key="l" className="stack" style={{ gap: 20 }}><Words title="What you wrote" w={data.last.self} />{data.last.manager && <Words title="Your manager’s review" by={data.last.manager.by} w={data.last.manager} />}</div>] as [string, ReactNode]] : [])]} />
        <div className="stack" style={{ gap: 26 }}>{([['What you delivered', what, setWhat], ['How you delivered it', how, setHow]] as const).map(([l, v, on]) => <label key={l} className="lab"><span style={{ fontFamily: 'var(--serif)', fontSize: 21, fontWeight: 600 }}>{l}</span><textarea className="field" style={{ minHeight: 170 }} maxLength={8000} readOnly={locked} value={v} onChange={(e) => on(e.target.value)} /></label>)}
          {trouble && <p role="alert" className="bad">{trouble}</p>}
          {locked ? sent && <div className="card quiet rise" role="status"><p><b>Sent on {longDate(sent)}.</b> {boss} can read it.</p>{data.open && <button type="button" className="link" style={{ alignSelf: 'flex-start' }} onClick={() => setAgain(true)}>Change it</button>}</div>
            : <div className="row" style={{ gap: 18 }}><button type="button" className="btn solid" aria-disabled={!full || busy} onClick={() => full && !busy && void submit()}>{sent ? 'Send again' : `Send to ${boss}`}</button><span className="muted" role="status">{sent ? `${boss} still has the earlier version` : saved || 'Saved as you go. Only you can see it until you send it.'}</span></div>}
        </div></div></div>
  );
}

/** One section of a review. A draft must be kept or edited before the review can go. */
function Section({ title, value, state, onText, onKeep, draft, rating, off, drafting }: { drafting: boolean; title: string; value: string; state: DraftState; onText: (v: string) => void; onKeep: () => void; draft: Drafted | null | undefined; rating: ReactNode; off: boolean }) {
  const [skip, setSkip] = useState(false);
  const waiting = state === 'AI draft' && !off;
  return <section className="stack" style={{ gap: 12 }}><div className="row" style={{ justifyContent: 'space-between', gap: '10px 20px' }}><h2>{title}</h2><div className="rating">{rating}</div></div>
    <div className={waiting ? 'pending' : ''}><span role="status" className="sr">{drafting ? `Drafting ${title}` : waiting ? `A draft of ${title} is ready` : ''}</span>{waiting && <div className="row" style={{ justifyContent: 'space-between', gap: 12, padding: '8px 10px 8px 16px' }}><span><b>{draft && !draft.sample ? 'AI draft.' : 'Sample draft.'}</b> {draft?.note && `${draft.note} `}Keep it, or click in and edit it.</span><button type="button" className="btn" style={{ minHeight: 38, padding: '0 16px' }} onClick={onKeep}>Keep it<span className="sr"> for {title}</span></button></div>}<textarea className="field" aria-label={title} maxLength={8000} readOnly={off} placeholder={drafting ? 'Drafting from the evidence. You can start typing instead.' : undefined} value={value} onChange={(e) => onText(e.target.value)} /></div>
    {!off && draft && state !== 'written' && <Foot><p>{draft.sample ? '' : 'Drafted by Claude. '}{state === 'kept' ? 'Kept as drafted. ' : state === 'edited' ? 'Edited by you. ' : ''}From {draft.sources.join('; ')}</p></Foot>}
    {!off && !skip && draft?.missed && !value.includes(draft.missed.add) && <Suggestion says={`${draft.missed.says}.`} sources={[{ what: draft.missed.source }]} onUse={() => onText(`${value.trim()} ${draft.missed!.add}`.trim())} onDismiss={() => setSkip(true)} />}
  </section>;
}

export function Review() { const { id } = useParams(); return <ReviewOf key={id} id={id!} />; }
function ReviewOf({ id }: { id: string }) {
  const { data, problem, reload, put } = useGet<ReviewPage>(`/api/evaluate/review/${id}`);
  useTitle(data ? `Review, ${data.person.name}` : 'Review');
  const [text, setText] = useState({ what: '', how: '' }), [state, setState] = useState<{ what: DraftState; how: DraftState }>({ what: 'written', how: 'written' });
  const [drafts, setDrafts] = useState<{ what?: Drafted | null; how?: Drafted | null }>(), [talk, setTalk] = useState<Drafted | null>(), [asking, setAsking] = useState(false), [saved, setSaved] = useState(''), [drafting, setDrafting] = useState(false);
  const { act, busy, trouble } = useAct();
  // The review has gone by now, so nobody waits for these, and a failure here is not a failure to submit.
  const getTalk = () => { void send<{ talk: Drafted | null }>(`/api/evaluate/review/${id}/drafts?for=talk`, undefined, 'GET').then((d) => setTalk(d.talk)).catch(() => {}); };
  const ready = useRef(false), touched = useRef(false), typed = useRef({ what: false, how: false }), nav = useNavigate();
  const off = !data?.canWrite || Boolean(data.review?.submitted);
  useEffect(() => {
    if (!data || ready.current) return;
    ready.current = true;
    const r = data.review;
    if (r) { setText({ what: r.what, how: r.how }); setState({ what: r.whatDraft, how: r.howDraft }); }
    if (!data.canWrite) return;
    if (r?.submitted) { getTalk(); return; }
    // An empty box opens with a draft. Nothing is saved until the manager keeps it or types.
    setDrafting(true);
    void send<{ what: Drafted | null; how: Drafted | null }>(`/api/evaluate/review/${id}/drafts`, undefined, 'GET').then((d) => { setDrafts(d); for (const k of ['what', 'how'] as const) if (!r?.[k] && d[k] && !typed.current[k]) { setText((t) => ({ ...t, [k]: d[k]!.text })); setState((s) => ({ ...s, [k]: 'AI draft' })); } }).catch(() => {}).finally(() => setDrafting(false));
  }, [data]);
  const body = { what: text.what, how: text.how, whatDraft: state.what, howDraft: state.how };
  useEffect(() => { if (!touched.current || off) return; setSaved('Saving'); const t = setTimeout(() => void act(async () => { put(await send<ReviewPage>(`/api/evaluate/review/${id}`, body, 'PUT')); setSaved('Saved'); }), 700); return () => clearTimeout(t); }, [text, state]);
  if (problem) return <Trouble problem={problem} again={reload} />;
  if (!data) return <Loading lines={9} />;
  const { person: p } = data, n = first(p.name), done = data.team.filter((t) => t.done).length, next = data.team.find((t) => !t.done && t.id !== p.id);
  const edit = (k: 'what' | 'how') => (v: string) => { touched.current = true; typed.current[k] = true; setText((t) => ({ ...t, [k]: v })); setState((s) => ({ ...s, [k]: s[k] === 'written' ? 'written' : 'edited' })); };
  const keep = (k: 'what' | 'how') => () => { touched.current = true; setState((s) => ({ ...s, [k]: 'kept' })); };
  const why = state.what === 'AI draft' || state.how === 'AI draft' ? 'Read the drafts first. Keep each one, or edit it.' : !text.what.trim() || !text.how.trim() ? 'What and How both need a few words.' : !data.what || !data.how ? 'Pick a What and a How.' : '';
  const rate = (k: 'what' | 'how') => (v: RatingValue) => act(async () => put(await send<ReviewPage>(`/api/evaluate/review/${id}/rate`, { [k]: v })));
  const submit = () => act(async () => { touched.current = false; put(await send<ReviewPage>(`/api/evaluate/review/${id}`, { ...body, submit: true }, 'PUT')); setAsking(false); setSaved(''); window.scrollTo(0, 0); getTalk(); });
  const rating = (k: 'what' | 'how') => data.canRate && !data.review?.submitted ? <PickRating label={`${k === 'what' ? 'What' : 'How'} for ${p.name}`} value={data[k]} onPick={(v) => void rate(k)(v)} /> : data[k] && <span className="row" style={{ gap: 8 }}><Rate value={data[k]} /><span aria-hidden="true">{data[k]}</span></span>;
  const met = data.goals.filter((g) => g.status === 'Met').length, terms = (k: 'strengths' | 'development') => { const m = new Map<string, number>(); for (const f of data.feedback) for (const t of f[k]) m.set(t, (m.get(t) ?? 0) + 1); return [...m].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([t]) => t.toLowerCase()).join(', '); };
  const since = data.focus.filter((f) => f.closed === data.year || f.reopened === data.year || f.status === 'open');
  const tabs: [string, ReactNode][] = [
    ['Summary', <div key="s" className="stack" style={{ gap: 22 }}><div><h3>Against goals</h3><p>{data.goals.length ? `${met} of ${data.goals.length} met.` : 'No goals this year.'} {data.goals.filter((g) => g.status === 'Behind' || g.status === 'Not met').map((g) => `“${g.text}” is behind.`).join(' ')}</p></div><div><h3>Against last year</h3><p>{since.length ? since.map((f) => `${f.term} ${f.status === 'closed' ? 'has closed' : f.status === 'reopened' ? 'has come back' : 'is still open'}.`).join(' ') : 'No focus areas carried over.'}</p></div><div><h3>What people said</h3><p>{data.feedback.length ? `${data.feedback.length} ${data.feedback.length === 1 ? 'piece' : 'pieces'} of feedback. ${terms('strengths') ? `Strong on ${terms('strengths')}. ` : ''}${terms('development') ? `To develop: ${terms('development')}.` : ''}` : 'Nobody has given feedback this year.'}</p></div><Foot>Counted from the tabs beside this one</Foot></div>],
    ['Goals', <Goals key="g" goals={data.goals} />], ['Feedback', <Said key="f" items={data.feedback} name={n} />],
    ['Self-evaluation', data.self ? <Words key="w" title={`Sent ${shortDate(data.self.on)}`} w={data.self} /> : <p key="w" className="muted">{n} has not sent one yet.</p>],
    ...(data.canWrite ? [['Notes', <Notes key="n" person={p.id} first={n} workflow="Evaluate" compact />] as [string, ReactNode]] : []),
    ...(data.upward?.length ? [['Team', <div key="t" className="stack" style={{ gap: 22 }}><UpwardBars years={data.upward.slice(0, 2)} />{data.upward[0]!.strengths.length > 0 && <p><b>Strengths</b><br />{data.upward[0]!.strengths.join(', ')}</p>}{data.upward[0]!.development.length > 0 && <p><b>To develop</b><br />{data.upward[0]!.development.join(', ')}</p>}</div>] as [string, ReactNode]] : []),
    ...(data.last ? [['Last year', <div key="l" className="stack" style={{ gap: 24 }}><div className="stack" style={{ gap: 10 }}><h3>{data.last.year}</h3><Scale name="What" value={data.last.what} /><Scale name="How" value={data.last.how} /></div>{data.last.earlier.length > 0 && <table className="mini early"><thead><tr><td />{data.last.earlier.map((e) => <th key={e.year} scope="col">{e.year}</th>)}</tr></thead><tbody>{(['what', 'how'] as const).map((k) => <tr key={k}><th scope="row">{k === 'what' ? 'What' : 'How'}</th>{data.last!.earlier.map((e) => <td key={e.year}><Rate value={e[k]} /></td>)}</tr>)}</tbody></table>}{data.last.manager && <Words title="Manager’s review" by={data.last.manager.by} w={data.last.manager} />}<Words title="Self-evaluation" w={data.last.self} /></div>] as [string, ReactNode]] : []),
  ];
  return (
    <div className="stack" style={{ gap: 32, paddingTop: 32 }}>
      <div className="row" style={{ justifyContent: 'space-between', gap: '18px 32px', alignItems: 'flex-end' }}><div><Link to="/evaluate" className="muted" style={{ fontSize: 14 }}>Evaluate</Link><h1 style={{ marginTop: 10 }}>{p.name}</h1><p className="muted" style={{ marginTop: 8 }}>{p.level}, {p.unit}. <Link to={`/people/${p.id}`}>Open the E360</Link></p></div>
        {data.team.length > 1 && <label className="lab"><span className="hint">{done} of {data.team.length} written, due {shortDate(data.due)}</span><select className="field" aria-label="Person" value={p.id} onChange={(e) => void nav(`/evaluate/${e.target.value}`)}>{data.team.map((t) => <option key={t.id} value={t.id}>{t.name}{t.done ? ', written' : ''}</option>)}</select></label>}</div>
      <div className="write"><Tabs label="Evidence" of={tabs} />
        <div className="stack" style={{ gap: 34 }}>
          {data.review?.submitted && <div className="card quiet rise" role="status"><p><b>Submitted on {longDate(data.review.submitted)}.</b> {n} sees it after HR locks the year and you have talked.</p><div className="row" style={{ gap: 20 }}>{next && data.canWrite && <Link className="btn" to={`/evaluate/${next.id}`}>Next, {next.name}</Link>}{data.canWrite && <button type="button" className="link" onClick={() => act(async () => { put(await send<ReviewPage>(`/api/evaluate/review/${id}`, { what: data.review!.what, how: data.review!.how, whatDraft: data.review!.whatDraft, howDraft: data.review!.howDraft }, 'PUT')); })}>Change it</button>}</div></div>}
          {data.review?.submitted && talk && <section className="stack" style={{ gap: 12 }}><h2>For your conversation</h2><ul className="lines">{talk.text.split('\n').map((l) => <li key={l}>{l}</li>)}</ul><Foot><p>{talk.sample ? 'Sample points' : 'Points by Claude'}, from {talk.sources.join('; ')}</p></Foot></section>}
          {!data.canWrite && !data.review && <p className="muted">This review is not submitted yet.</p>}
          {(data.canWrite || data.review) && (['what', 'how'] as const).map((k) => <Section key={k} drafting={drafting && !text[k]} title={k === 'what' ? `What ${n} delivered` : `How ${n} delivered it`} value={text[k]} state={state[k]} onText={edit(k)} onKeep={keep(k)} draft={drafts?.[k]} rating={rating(k)} off={off} />)}
          {trouble && !asking && <p role="alert" className="bad">{trouble}</p>}
          {!off && <><SeenBy>{n} reads this once you have talked. Leaders above you and HR read it once you submit.</SeenBy><div className="row" style={{ gap: 18 }}><button type="button" className="btn solid" aria-disabled={Boolean(why)} onClick={() => !why && setAsking(true)}>Submit review</button><span className="muted" role="status">{why || saved}</span></div></>}
        </div></div>
      <Popup open={asking} onClose={() => setAsking(false)} title={`Submit the review for ${p.name}?`}><dl className="facts brief"><dt>What</dt><dd>{data.what}</dd><dt>How</dt><dd>{data.how}</dd><dt>Written</dt><dd>{(['what', 'how'] as const).map((k) => `${k === 'what' ? 'What' : 'How'}: ${{ kept: 'draft kept', edited: 'draft edited', written: 'by you', 'AI draft': '' }[state[k]]}`).join('. ')}</dd></dl>{trouble && <p role="alert" className="bad">{trouble}</p>}<button type="button" className="btn solid" style={{ alignSelf: 'flex-start' }} aria-disabled={busy} onClick={() => !busy && void submit()}>Submit</button></Popup>
    </div>
  );
}

/** A year to keep. Words first, ratings in their place. */
export function ReadoutPage() {
  const [q] = useSearchParams();
  const { data, problem, reload } = useGet<Readout>(`/api/evaluate/readout?${q}`);
  useTitle(data ? `Your ${data.year}` : 'Readout');
  if (problem) return <Trouble problem={problem} again={reload} />;
  if (!data) return <Loading lines={8} />;
  const next = data.focus.filter((f) => f.status !== 'closed'), closed = data.focus.filter((f) => f.closed === data.year);
  return (
    <div className="stack readout" style={{ gap: 48, paddingTop: 32 }}><header><Link to="/evaluate" className="muted noprint" style={{ fontSize: 14 }}>Evaluate</Link><h1>Your {data.year}</h1><p className="muted">Shared by {data.review.by} on {longDate(data.on)}</p>{data.years.length > 1 && <nav className="tabs noprint" aria-label="Year" style={{ marginTop: 16 }}>{data.years.map((y) => <Link key={y} to={`/evaluate/readout?year=${y}`} aria-current={y === data.year ? 'page' : undefined}>{y}</Link>)}</nav>}</header>
      <div className="pair">{([['What you delivered', data.what, data.review.what], ['How you delivered it', data.how, data.review.how]] as const).map(([l, r, t]) => <section key={l}><h2>{l}</h2><p className="mark">{r}</p><blockquote>{t}</blockquote></section>)}</div>
      <div className="pair">{data.strengths.length > 0 && <section className="stack" style={{ gap: 14 }}><h2>What others saw in you</h2><ul className="lines">{data.strengths.map((s) => <li key={s.term}><span>{s.term}</span><span className="when">{s.n === 1 ? 'Named once' : `Named ${s.n} times`}</span></li>)}</ul></section>}{data.met.length > 0 && <section className="stack" style={{ gap: 14 }}><h2>Goals you met</h2><ul className="lines">{data.met.map((g) => <li key={g}>{g}</li>)}</ul></section>}</div>
      {(next.length > 0 || closed.length > 0) && <section className="card quiet"><h2>To carry forward</h2>{next.length > 0 ? <p>{next.map((f) => f.term).join(', ')}</p> : <p>Nothing left open.</p>}{closed.length > 0 && <p className="muted">You set out to work on {closed.map((f) => f.term.toLowerCase()).join(' and ')}, and did.</p>}</section>}
      <button type="button" className="btn noprint" style={{ alignSelf: 'flex-start' }} onClick={() => window.print()}>Print or save</button></div>
  );
}
