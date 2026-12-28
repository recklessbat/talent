import { useEffect, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import type { CascadePage, GoalStatus, GoalView, MyGoals, NextYear, Plan, Scope, TeamGoals } from '@talent/api/contract';
import { longDate, send, shortDate, useAct, useGet, useTitle } from '../api.ts';
import { Expand, Notes, PersonPicker, Picked } from '../forms.tsx';
import { accent, Empty, Foot, Loading, ManagerDot, Popup, SeenBy, Trouble } from '../parts.tsx';

const FROM: Record<GoalView['source'], string> = { firm: 'Firm', organization: 'Organization', manager: 'Manager', self: 'Self' };
const TONE: Record<GoalStatus, string> = { Met: 'good', 'On track': '', Behind: 'warn', 'Not met': 'warn', Moved: 'off', 'Not started': 'off' };
const STATUSES: GoalStatus[] = ['On track', 'Behind', 'Met', 'Moved', 'Not met', 'Not started'];
const CATEGORIES = ['Leadership', 'Technical', 'Stakeholder and client'];
export const Status = ({ s }: { s: GoalStatus }) => <span className={`pill ${TONE[s]}`}><i aria-hidden="true" />{s}</span>;

function Head({ title, says, leads, scopes, at }: { title: string; says?: ReactNode; leads: boolean; scopes: Scope[]; at: 'mine' | Scope | 'next' | 'teams' }) {
  const tab = (to: string, name: string, here: boolean) => <Link to={to} aria-current={here ? 'page' : undefined}>{name}</Link>;
  return <><div><h1>{title}</h1>{says && <p className="muted" style={{ marginTop: 8 }}>{says}</p>}</div>
    <div className="bar"><nav className="tabs" aria-label="Goals">{tab('/goals', 'Your goals', at === 'mine')}{scopes.includes('directs') && tab('/goals/team?scope=directs', 'Your directs', at === 'directs')}{scopes.includes('organization') && tab('/goals/team?scope=organization', 'Your organization', at === 'organization')}{tab('/goals/next', 'Next year', at === 'next')}</nav>{leads && at !== 'teams' && <Link className="btn" style={{ marginBottom: 8 }} to="/goals/teams">Set goals for your teams</Link>}</div></>;
}

/** Everything behind one goal, and the quickest way to add to it. */
export function GoalInside({ g, person, onChange, lead }: { g: GoalView; person: { id: number; first: string } | null; onChange: (all: GoalView[]) => void; lead: boolean }) {
  const { act, busy, trouble } = useAct();
  const [text, setText] = useState('');
  const [status, setStatus] = useState<GoalStatus>(g.status);
  const [pin, setPin] = useState<{ source: string; text: string }>();
  const [note, setNote] = useState(false);
  useEffect(() => setStatus(g.status), [g.status]);
  const save = () => act(async () => { if (text.trim()) onChange(await send(`/api/goals/${g.id}/check-ins`, { text, status })); else onChange(await send(`/api/goals/${g.id}`, { status }, 'PATCH')); setText(''); });
  const dirty = Boolean(text.trim()) || status !== g.status;
  return (
    <>
      {g.checkIns.length > 0 ? <ul className="said">{g.checkIns.map((c) => <li key={c.id}><p className="when">{shortDate(c.on)}, {c.by}</p><p>{c.text}</p></li>)}</ul> : <p className="muted">No check-ins yet.</p>}
      {(g.partners.length > 0 || g.setBy) && <p className="when">{[g.setBy && `Set by ${g.setBy}`, g.partners.length > 0 && `With ${g.partners.join(', ')}`].filter(Boolean).join('. ')}</p>}
      {g.pinned.length > 0 && <div className="stack" style={{ gap: 8 }}><h3>Pinned evidence</h3>{g.pinned.map((e) => <p key={e.id}>{e.text}<br /><span className="when">{e.source[0]!.toUpperCase() + e.source.slice(1)}, {shortDate(e.on)}{e.mine && <> <button type="button" className="link" style={{ fontSize: 13, fontWeight: 500, minHeight: 24 }} onClick={() => act(async () => onChange(await send(`/api/evidence/${e.id}`, undefined, 'DELETE')))}>Take back</button></>}</span></p>)}</div>}
      <div className="form" style={{ maxWidth: 620 }}><label>Add a check-in<textarea className="field" style={{ minHeight: 72 }} value={text} onChange={(e) => setText(e.target.value)} /></label>
        <div className="row" style={{ gap: '10px 16px' }}><label><span className="sr">Status</span><select className="field" value={status} onChange={(e) => setStatus(e.target.value as GoalStatus)}>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select></label><button type="button" className="btn" aria-disabled={!dirty || busy} onClick={() => dirty && !busy && save()}>Save</button>
          <button type="button" className="link" onClick={() => setPin(pin ? undefined : { source: 'email', text: '' })}>Pin evidence</button>{lead && person && <button type="button" className="link" onClick={() => setNote(true)}>Private note</button>}</div>
        {pin && <div className="form" style={{ gap: 10, borderLeft: '2px solid var(--line)', paddingLeft: 16 }}><label>From<select className="field" style={{ maxWidth: 200 }} value={pin.source} onChange={(e) => setPin({ ...pin, source: e.target.value })}><option value="email">Email</option><option value="message">Message</option><option value="document">Document</option></select></label><label>The part that matters<textarea className="field" style={{ minHeight: 64 }} value={pin.text} onChange={(e) => setPin({ ...pin, text: e.target.value })} /></label><button type="button" className="btn" style={{ alignSelf: 'flex-start' }} aria-disabled={!pin.text.trim()} onClick={() => pin.text.trim() && act(async () => { onChange(await send(`/api/goals/${g.id}/evidence`, pin)); setPin(undefined); })}>Pin it</button></div>}
        <SeenBy>{lead && person ? `${person.first}, their leaders and HR can read check-ins.` : 'You, your leaders and HR can read this.'}</SeenBy>
        {trouble && <p role="alert" className="bad">{trouble}</p>}
      </div>
      {person && <Popup open={note} onClose={() => setNote(false)} title={`Notes on ${person.first}`}><Notes person={person.id} first={person.first} workflow="Goals" goal={g} compact /></Popup>}
    </>
  );
}
const Title = ({ g }: { g: GoalView }) => <><span style={{ fontWeight: 500 }}>{g.text}</span><br /><span className="when">{FROM[g.source]}{g.checkIns.length > 0 && `. Last check-in ${shortDate(g.checkIns[0]!.on)}`}</span></>;

export function GoalsMine() {
  useTitle('Goals');
  const { data, problem, reload, put } = useGet<MyGoals>('/api/goals/mine');
  const [adding, setAdding] = useState(false);
  if (problem) return <Trouble problem={problem} again={reload} />;
  if (!data) return <Loading />;
  const met = data.goals.filter((g) => g.status === 'Met').length;
  return (
    <div className="stack" style={{ gap: 28, paddingTop: 44, ...accent('#8A5A00') }}>
      <Head title="Goals" says={data.goals.length ? `${met} of ${data.goals.length} met in ${data.year}` : undefined} leads={data.leads} scopes={data.scopes} at="mine" />
      {data.goals.length === 0 ? <Empty title={`No goals for ${data.year} yet`}>Add the first one. A sentence is enough.</Empty> : <section aria-label={`Goals for ${data.year}`} style={{ marginTop: -20 }}>{data.goals.map((g) => <Expand key={g.id} title={<Title g={g} />} side={<Status s={g.status} />}><GoalInside g={g} person={null} lead={false} onChange={(goals) => put({ ...data, goals })} /></Expand>)}</section>}
      <button type="button" className="btn" style={{ alignSelf: 'flex-start' }} onClick={() => setAdding(true)}>Add a goal</button>
      <NewGoal open={adding} year={data.year} onClose={() => setAdding(false)} onDone={(goals) => { put({ ...data, goals }); setAdding(false); }} />
    </div>
  );
}

export function NewGoal({ open, year, person, onClose, onDone }: { open: boolean; year: number; person?: { id: number; first: string }; onClose: () => void; onDone: (all: GoalView[]) => void }) {
  const [text, setText] = useState(''), [category, setCategory] = useState(CATEGORIES[1]!), [partners, setPartners] = useState<{ id: number; name: string }[]>([]);
  const { act, busy, trouble } = useAct();
  const save = () => text.trim() && !busy && act(async () => { onDone(await send('/api/goals', { year, text, category, partners: partners.map((p) => p.id), ...(person ? { person: person.id } : {}) })); setText(''); setPartners([]); });
  return <Popup open={open} onClose={onClose} title={person ? `A goal for ${person.first} in ${year}` : `A goal for ${year}`}><div className="form"><label>What do you want to get done?<textarea className="field" style={{ minHeight: 72 }} value={text} onChange={(e) => setText(e.target.value)} /></label><label>Kind<select className="field" value={category} onChange={(e) => setCategory(e.target.value)}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label><PersonPicker label="Who with?" hint="Optional. They can be asked for feedback later." onPick={(p) => setPartners((w) => (w.some((x) => x.id === p.id) ? w : [...w, p]))} /><Picked people={partners} onDrop={(id) => setPartners((w) => w.filter((p) => p.id !== id))} />{trouble && <p role="alert" className="bad">{trouble}</p>}<div className="row" style={{ gap: 16 }}><button type="button" className="btn solid" aria-disabled={!text.trim() || busy} onClick={save}>Add the goal</button><button type="button" className="link" onClick={onClose}>Not now</button></div></div></Popup>;
}

export function GoalsTeam() {
  useTitle('Goals');
  const [q, setQ] = useSearchParams();
  const [text, setText] = useState(q.get('q') ?? '');
  const set = (next: Record<string, string | null>) => setQ((was) => { const n = new URLSearchParams(was); if (!('page' in next)) n.delete('page'); for (const [k, v] of Object.entries(next)) v ? n.set(k, v) : n.delete(k); return n; }, { replace: true });
  useEffect(() => { const t = setTimeout(() => { if (text !== (q.get('q') ?? '')) set({ q: text.trim() || null }); }, 220); return () => clearTimeout(t); }, [text]);
  const { data, problem, reload } = useGet<TeamGoals>(`/api/goals/team?${q}`);
  if (problem) return <Trouble problem={problem} again={reload} />;
  if (!data) return <Loading />;
  const pages = Math.ceil(data.total / data.size), next = data.year !== data.thisYear;
  return (
    <div className="stack" style={{ gap: 28, paddingTop: 44, ...accent('#8A5A00') }}>
      <Head title="Goals" says={next ? `Goals for ${data.year}` : `${data.sum.met} of ${data.sum.all} goals are met, and ${data.sum.behind === 1 ? '1 is' : `${data.sum.behind} are`} behind`} leads scopes={data.scopes} at={data.scope} />
      <div className="row" style={{ gap: '10px 14px' }}><label style={{ flex: '1 1 240px', maxWidth: 360 }}><span className="sr">Search by name</span><input className="field" style={{ width: '100%' }} type="search" placeholder="Name" value={text} onChange={(e) => setText(e.target.value)} /></label><button type="button" className="chip" aria-pressed={q.get('behind') === 'yes'} onClick={() => set({ behind: q.get('behind') === 'yes' ? null : 'yes' })}>Behind</button>{data.nextOpen && <button type="button" className="chip" aria-pressed={next} onClick={() => set({ year: next ? null : String(data.thisYear + 1) })}>{data.thisYear + 1}</button>}</div>
      {data.rows.length === 0 ? <Empty title="Nobody matches">Clear the search or the filter.</Empty> : <section aria-label="People and their goals" style={{ borderTop: '1px solid var(--ink)' }}>{data.rows.map((r) => <Row key={`${r.id}-${data.year}`} r={r} year={data.year} next={next} onAgreed={reload} />)}</section>}
      <Foot status><p>{data.total === 1 ? '1 person' : `${data.total} people`}{pages > 1 && `, page ${data.page} of ${pages}`}</p>{!next && <p>Each square is a goal: dark is met, light is on track, orange is behind, and hollow has moved or not started</p>}</Foot>
      {pages > 1 && <nav aria-label="Pages" className="row" style={{ gap: 12 }}><button type="button" className="btn" aria-disabled={data.page <= 1} onClick={() => data.page > 1 && set({ page: String(data.page - 1) })}>Previous</button><button type="button" className="btn" aria-disabled={data.page >= pages} onClick={() => data.page < pages && set({ page: String(data.page + 1) })}>Next</button></nav>}
    </div>
  );
}
function Row({ r, year, next, onAgreed }: { r: TeamGoals['rows'][number]; year: number; next: boolean; onAgreed: () => void }) {
  const met = r.goals.filter((g) => g.status === 'Met').length, first = r.name.split(' ')[0]!;
  return <Expand title={<><span className="name">{r.name}</span><ManagerDot directs={r.directs} total={r.total} name={r.name} /><br /><span className="when">{next ? (r.plan ?? (r.goals.length ? 'Still working on them' : 'Nothing yet')) : r.latest ? `${shortDate(r.latest.on)}, ${r.latest.by.split(' ')[0]}: ${r.latest.text}` : 'No check-ins yet'}</span></>} side={next ? <span className="when">{r.goals.length === 1 ? '1 goal' : `${r.goals.length} goals`}</span> : <span className="row" style={{ gap: 12 }}><span className="dots" aria-hidden="true">{r.goals.map((g) => <i key={g.id} className={TONE[g.status] === 'off' ? 'off' : g.status === 'Not met' ? 'Behind' : g.status} />)}</span><span className="when num">{met} of {r.goals.length} met</span></span>}><Theirs person={{ id: r.id, first }} year={year} plan={r.plan} onAgreed={onAgreed} /></Expand>;
}
function Theirs({ person, year, plan, onAgreed }: { person: { id: number; first: string }; year: number; plan: TeamGoals['rows'][number]['plan']; onAgreed: () => void }) {
  const { data, problem, reload, put } = useGet<GoalView[]>(`/api/goals/person/${person.id}?year=${year}`);
  const [adding, setAdding] = useState(false), [agreeing, setAgreeing] = useState(false);
  const { act, trouble } = useAct();
  if (problem) return <Trouble problem={problem} again={reload} />;
  if (!data) return <Loading lines={3} />;
  return <div>{data.length === 0 && <p className="muted">No goals for {year} yet.</p>}{data.map((g) => <Expand key={g.id} title={<Title g={g} />} side={<Status s={g.status} />}><GoalInside g={g} person={person} lead onChange={put} /></Expand>)}
    <div className="row" style={{ gap: 20, paddingTop: 14 }}>{plan === 'Sent to you' && <button type="button" className="btn solid" onClick={() => setAgreeing(true)}>Agree these goals</button>}<button type="button" className="link" onClick={() => setAdding(true)}>Add a goal for {person.first}</button><Link to={`/people/${person.id}`}>Open the E360</Link></div>
    <NewGoal open={adding} year={year} person={person} onClose={() => setAdding(false)} onDone={(g) => { put(g); setAdding(false); }} />
    <Popup open={agreeing} onClose={() => setAgreeing(false)} title={`Agree ${person.first}’s goals`}><ul style={{ paddingLeft: 20 }}>{data.map((g) => <li key={g.id}>{g.text}</li>)}</ul>{trouble && <p role="alert" className="bad">{trouble}</p>}<div className="row" style={{ gap: 16 }}><button type="button" className="btn solid" onClick={() => act(async () => { await send('/api/goals/plan', { act: 'agree', person: person.id }); setAgreeing(false); onAgreed(); })}>Agree</button><button type="button" className="link" onClick={() => setAgreeing(false)}>Not now</button></div></Popup></div>;
}

export function GoalsNext() {
  const mine = useGet<MyGoals>('/api/goals/mine');
  const { data, problem, reload, put } = useGet<NextYear>('/api/goals/next');
  useTitle(data ? `Goals for ${data.year}` : 'Goals');
  const [left, setLeft] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const { act, busy, trouble } = useAct();
  if (problem) return problem.status === 409 ? <Empty title={problem.message}>Your goals for this year are still open.</Empty> : <Trouble problem={problem} again={reload} />;
  if (!data || !mine.data) return <Loading />;
  const keep = (i: NextYear['ideas'][number]) => act(async () => { const kept = await send<GoalView[]>('/api/goals', { year: data.year, text: i.text, category: i.category, ...(i.objective ? { objective: i.objective, source: i.source } : {}) }); put({ ...data, kept, ideas: data.ideas.filter((x) => x.key !== i.key) }); });
  const ideas = data.ideas.filter((i) => !left.includes(i.key)), agreed = data.plan?.agreed;
  return (
    <div className="stack" style={{ gap: 28, paddingTop: 44, ...accent('#8A5A00') }}>
      <Head title={`Goals for ${data.year}`} says={agreed ? `Agreed by ${data.plan!.by}, ${longDate(agreed)}` : data.plan ? `Sent to ${data.manager}, ${longDate(data.plan.sent)}` : 'Keep the ones that fit, and add your own'} leads={mine.data.leads} scopes={mine.data.scopes} at="next" />
      <div className={ideas.length && !agreed ? 'two' : ''}>
        <section className="stack" style={{ gap: 14 }}><h2>Yours</h2>{data.kept.length === 0 ? <p className="muted">Nothing kept yet.</p> : <ul style={{ listStyle: 'none', borderTop: '1px solid var(--ink)' }}>{data.kept.map((g) => <li key={g.id} className="need" style={{ padding: '16px 0' }}><div><p style={{ fontWeight: 500 }}>{g.text}</p><p className="when">{FROM[g.source]}{g.setBy && `, set by ${g.setBy}`}</p></div>{!agreed && <button type="button" className="link" onClick={() => act(async () => { await send(`/api/goals/${g.id}`, undefined, 'DELETE'); reload(); })}>Take out<span className="sr"> {g.text}</span></button>}</li>)}</ul>}
          {trouble && <p role="alert" className="bad">{trouble}</p>}
          {!agreed && <div className="row" style={{ gap: 20 }}>{data.manager && <button type="button" className="btn solid" aria-disabled={!data.kept.length || busy} onClick={() => data.kept.length && act(async () => { put({ ...data, plan: await send<Plan>('/api/goals/plan', { act: 'send' }) }); })}>{data.plan ? 'Send again' : `Send to ${data.manager.split(' ')[0]}`}</button>}<button type="button" className="link" onClick={() => setAdding(true)}>Add your own</button></div>}
        </section>
        {ideas.length > 0 && !agreed && <section className="card quiet"><h2>To consider</h2>{ideas.map((i) => <div key={i.key} className="stack" style={{ gap: 4 }}><p style={{ fontWeight: 500 }}>{i.text}</p><p className="when">{i.because}</p><div className="row" style={{ gap: 20 }}><button type="button" className="link" aria-disabled={busy} onClick={() => !busy && keep(i)}>Keep<span className="sr">: {i.text}</span></button><button type="button" className="link muted" onClick={() => setLeft((w) => [...w, i.key])}>Leave out<span className="sr">: {i.text}</span></button></div></div>)}</section>}
      </div>
      <NewGoal open={adding} year={data.year} onClose={() => setAdding(false)} onDone={(kept) => { put({ ...data, kept }); setAdding(false); }} />
    </div>
  );
}

export function GoalsTeams() {
  const { data, problem, reload, put } = useGet<CascadePage>('/api/goals/cascade');
  useTitle('Set goals for your teams');
  const [text, setText] = useState(''), [category, setCategory] = useState(CATEGORIES[1]!), [parent, setParent] = useState<number>();
  const [teams, setTeams] = useState<Record<number, 'adapt' | 'as written'>>({});
  const [sure, setSure] = useState(false);
  const { act, busy, trouble } = useAct();
  if (problem) return <Trouble problem={problem} again={reload} />;
  if (!data) return <Loading />;
  const chosen = data.teams.filter((t) => teams[t.id]);
  const reach = chosen.reduce((n, t) => n + 1 + (teams[t.id] === 'as written' ? t.total : 0), 0);
  const ready = Boolean(text.trim()) && chosen.length > 0;
  const go = () => act(async () => { put(await send('/api/goals/cascade', { text, category, ...(parent ? { parent } : {}), teams: chosen.map((t) => ({ leader: t.id, how: teams[t.id] })) })); setSure(false); setText(''); setTeams({}); setParent(undefined); });
  return (
    <div className="stack" style={{ gap: 32, paddingTop: 32, ...accent('#8A5A00') }}>
      <div><Link to="/goals" className="muted" style={{ fontSize: 14 }}>Goals</Link><h1 style={{ marginTop: 10 }}>Set goals for {data.year}</h1></div>
      <div className="two"><div className="form" style={{ gap: 28 }}>
        <label>The goal<textarea className="field" style={{ minHeight: 72 }} value={text} onChange={(e) => { setText(e.target.value); setParent(undefined); }} /></label>
        <label>Kind<select className="field" style={{ maxWidth: 280 }} value={category} onChange={(e) => setCategory(e.target.value)}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
        <fieldset><legend>Who gets it?</legend><p className="hint" style={{ marginBottom: 6 }}>Adapt: the team’s leader makes it their own and passes it on. As written: everyone in the team gets these words.</p>
          {data.teams.map((t) => <div key={t.id} className="need" style={{ padding: '10px 0' }}><label className="check" style={{ flex: '1 1 220px' }}><input type="checkbox" checked={Boolean(teams[t.id])} onChange={(e) => setTeams((w) => { const n = { ...w }; if (e.target.checked) n[t.id] = 'adapt'; else delete n[t.id]; return n; })} /><span>{t.name}<br /><span className="when">{t.unit}{t.total > 0 && `, ${t.total} people`}</span></span></label>{teams[t.id] && t.total > 0 && <div className="chips" role="group" aria-label={`How ${t.name}’s team gets it`}>{(['adapt', 'as written'] as const).map((h) => <button key={h} type="button" className="chip" aria-pressed={teams[t.id] === h} onClick={() => setTeams((w) => ({ ...w, [t.id]: h }))}>{h === 'adapt' ? 'Adapt' : 'As written'}</button>)}</div>}</div>)}
        </fieldset>
        <div className="row" style={{ gap: 20 }}><button type="button" className="btn solid" aria-disabled={!ready} onClick={() => ready && setSure(true)}>Send</button><span className="muted" role="status">{chosen.length ? `Reaches ${reach === 1 ? '1 person' : `${reach} people`}` : ''}</span></div>
      </div>
      <div className="stack" style={{ gap: 32 }}>{data.start.length > 0 && <section className="card quiet"><h2>Start from</h2>{data.start.map((o) => <div key={o.id}><button type="button" className="link" style={{ textAlign: 'left', fontWeight: 500 }} onClick={() => { setText(o.text); setCategory(o.category); setParent(o.id); }}>{o.text}</button><p className="when">{o.from}</p></div>)}</section>}
        {data.sent.length > 0 && <section className="stack" style={{ gap: 14 }}><h2>Already sent</h2>{data.sent.map((o) => <div key={o.id}><p style={{ fontWeight: 500 }}>{o.text}</p><p className="when">{o.people === 1 ? '1 person' : `${o.people} people`}, through {o.teams.length > 2 ? `${o.teams.length} teams` : o.teams.join(' and ')}</p></div>)}</section>}</div></div>
      <Popup open={sure} onClose={() => setSure(false)} title="Send this goal"><p style={{ fontWeight: 500 }}>{text}</p><p className="muted">{reach === 1 ? '1 person' : `${reach} people`} will see it in their goals for {data.year}, through {chosen.map((t) => t.name).join(', ')}.</p>{trouble && <p role="alert" className="bad">{trouble}</p>}<div className="row" style={{ gap: 16 }}><button type="button" className="btn solid" aria-disabled={busy} onClick={() => !busy && go()}>Send</button><button type="button" className="link" onClick={() => setSure(false)}>Not now</button></div></Popup>
    </div>
  );
}
