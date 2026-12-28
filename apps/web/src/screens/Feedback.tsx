import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import type { AskAbout, FeedbackAbout, FeedbackItem, MyFeedback, Relationship, Scope, TeamFeedback, Term, UpwardPage } from '@talent/api/contract';
import { longDate, send, shortDate, useAct, useGet, useTitle } from '../api.ts';
import { Expand, Notes, PersonPicker, Picked } from '../forms.tsx';
import { accent, Empty, Foot, Loading, ManagerDot, SeenBy, Trouble, UpwardBars } from '../parts.tsx';

const PLUM = accent('#7A3E8E');
const first = (n: string) => n.split(' ')[0]!;
const REL: Record<Relationship, string> = { colleague: 'Colleague', partner: 'Partner', 'client team': 'Client team' };

function Head({ says, scopes, at, leads }: { says?: ReactNode; scopes: Scope[]; at: 'mine' | 'upward' | Scope; leads: boolean }) {
  const tab = (to: string, name: string, here: boolean) => <Link to={to} aria-current={here ? 'page' : undefined}>{name}</Link>;
  return <><div className="row" style={{ justifyContent: 'space-between', gap: '16px 32px', alignItems: 'flex-end' }}><div><h1>Feedback</h1>{says && <p className="muted" style={{ marginTop: 8 }}>{says}</p>}</div><div className="row" style={{ gap: 14 }}><Link className="btn" to="/feedback/give">Give feedback</Link><Link className="btn" to="/feedback/ask">Ask for feedback</Link></div></div>
    <div className="bar"><nav className="tabs" aria-label="Feedback">{tab('/feedback', 'Yours', at === 'mine')}{scopes.includes('directs') && tab('/feedback/team?scope=directs', 'Your directs', at === 'directs')}{scopes.includes('organization') && tab('/feedback/team?scope=organization', 'Your organization', at === 'organization')}{scopes.includes('coverage') && tab('/feedback/team?scope=coverage', 'Your coverage', at === 'coverage')}{leads && tab('/feedback/upward', 'Upward', at === 'upward')}</nav></div></>;
}

export function Piece({ f, who = 'from' }: { f: FeedbackItem; who?: 'from' | 'about' }) {
  const picks = (k: string, xs: string[]) => xs.length > 0 && <span>{k}: {xs.join(', ')}</span>;
  return <li><p className="when">{longDate(f.on)}, {who === 'from' ? f.from : `about ${f.about}`}, {REL[f.relationship].toLowerCase()}</p><p>{f.text}</p>{(f.strengths.length > 0 || f.development.length > 0) && <p className="when row" style={{ gap: '2px 18px', marginTop: 4 }}>{picks('Strengths', f.strengths)}{picks('To develop', f.development)}</p>}</li>;
}

export function FeedbackMine() {
  useTitle('Feedback');
  const { data, problem, reload } = useGet<MyFeedback>('/api/feedback/mine');
  const [show, setShow] = useState<'received' | 'given' | 'sent'>('received');
  const { act } = useAct();
  if (problem) return <Trouble problem={problem} again={reload} />;
  if (!data) return <Loading />;
  const now = data.received.filter((f) => f.on.startsWith(String(data.year)));
  const list = show === 'given' ? data.given : data.received;
  const years = [...new Set(list.map((f) => f.on.slice(0, 4)))];
  const count = (k: 'strengths' | 'development') => { const m = new Map<string, number>(); for (const f of now) for (const t of f[k]) m.set(t, (m.get(t) ?? 0) + 1); return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5); };
  const themes = [['Strengths', count('strengths')], ['To develop', count('development')]] as const;
  return (
    <div className="stack" style={{ gap: 28, paddingTop: 44, ...PLUM }}>
      <Head says={now.length === 0 ? `Nothing yet in ${data.year}` : now.length === 1 ? `1 piece in ${data.year}` : `${now.length} pieces in ${data.year}`} scopes={data.scopes} at="mine" leads={data.leads} />
      {data.asks.length > 0 && <section className="stack" style={{ gap: 4 }}><h2>Waiting for you</h2>{data.asks.map((a) => <div key={a.id} className="need"><div><p style={{ fontWeight: 500 }}>{a.self ? `${a.from}, about their own work` : `${a.from}, about ${a.about.name}`}</p>{a.prompt && <p className="muted">{a.prompt}</p>}{a.goal && <p className="when">On “{a.goal}”</p>}</div><div className="row" style={{ gap: 20 }}><Link className="btn" to={`/feedback/give?about=${a.about.id}&ask=${a.id}`}>Give feedback<span className="sr"> about {a.about.name}</span></Link><button type="button" className="link muted" onClick={() => act(async () => { await send(`/api/feedback/ask/${a.id}/decline`); reload(); })}>Decline<span className="sr"> {a.from}’s request</span></button></div></div>)}</section>}
      <div className={show === 'received' && now.length ? 'two' : ''}>
        <section className="stack" style={{ gap: 22 }}><div className="tabs" role="group" aria-label="Which feedback">{([['received', 'Received'], ['given', 'Given'], ['sent', 'Asked for']] as const).map(([k, n]) => <button key={k} type="button" aria-pressed={show === k} onClick={() => setShow(k)}>{n}</button>)}</div>
          {show === 'sent' ? (data.sent.length ? <ul className="said">{data.sent.map((s) => <li key={s.id} className="row" style={{ justifyContent: 'space-between', gap: 16 }}><span>{s.to}<br /><span className="when">About {s.about}, {longDate(s.on)}</span></span><span className={`pill ${s.status === 'answered' ? 'good' : 'off'}`}><i aria-hidden="true" />{{ asked: 'Waiting', answered: 'Answered', declined: 'Declined' }[s.status]}</span></li>)}</ul> : <p className="muted">You have not asked anyone yet.</p>)
            : list.length === 0 ? <p className="muted">{show === 'given' ? 'You have not given any yet.' : 'Nothing yet. Asking one person is a good start.'}</p> : years.map((y) => <div key={y} className="stack" style={{ gap: 16 }}><h2>{y}</h2><ul className="said" style={{ gap: 22 }}>{list.filter((f) => f.on.startsWith(y)).map((f) => <Piece key={f.id} f={f} who={show === 'given' ? 'about' : 'from'} />)}</ul></div>)}
        </section>
        {show === 'received' && now.length > 0 && <section className="card quiet"><h2>What people see in {data.year}</h2>{themes.map(([k, xs]) => xs.length > 0 && <div key={k} className="stack" style={{ gap: 8 }}><h3>{k}</h3>{xs.map(([t, n]) => <div key={t} className="row" style={{ justifyContent: 'space-between' }}><span>{t}</span><span className="num muted">{n}</span></div>)}</div>)}<Foot>Numbers are times picked</Foot></section>}
      </div>
    </div>
  );
}

export function Picks({ label, terms, max, picked, set, other = '', setOther }: { label: string; terms: Term[]; max: number; picked: number[]; set: (x: number[]) => void; other?: string; /** Leave out to offer the list only. */ setOther?: (x: string) => void }) {
  const [open, setOpen] = useState(false);
  const full = picked.length + (other.trim() ? 1 : 0) >= max;
  const toggle = (id: number) => picked.includes(id) ? set(picked.filter((x) => x !== id)) : full || set([...picked, id]);
  const chosen = terms.filter((t) => picked.includes(t.id));
  return <fieldset><legend>{label} <span className="hint">Optional, up to {max}</span></legend>
    {!open ? <div className="chips">{chosen.map((t) => <button key={t.id} type="button" className="chip set" onClick={() => toggle(t.id)}>{t.label}<span aria-hidden="true">×</span><span className="sr">, remove</span></button>)}{other.trim() && <button type="button" className="chip set" onClick={() => setOther?.('')}>{other}<span aria-hidden="true">×</span><span className="sr">, remove</span></button>}{!full && <button type="button" className="chip" onClick={() => setOpen(true)}>Add</button>}</div>
      : <div className="stack rise" style={{ gap: 14 }}>{(['What', 'How'] as const).map((s) => <div key={s} className="chips" role="group" aria-label={`${label}, ${s}`}>{terms.filter((t) => t.section === s).map((t) => { const on = picked.includes(t.id); return <button key={t.id} type="button" className="chip" title={t.meaning ?? undefined} aria-pressed={on} aria-disabled={!on && full} onClick={() => toggle(t.id)}>{t.label}</button>; })}</div>)}
        <div className="row" style={{ gap: 14 }}>{setOther && <label><span className="sr">Something else</span><input className="field" placeholder="Something else" maxLength={60} value={other} disabled={full && !other.trim()} onChange={(e) => setOther(e.target.value)} /></label>}<button type="button" className="link" onClick={() => setOpen(false)}>Done</button></div></div>}
  </fieldset>;
}

export function FeedbackGive() {
  useTitle('Give feedback');
  const [q, setQ] = useSearchParams();
  const about = q.get('about');
  return <div className="stack" style={{ gap: 28, paddingTop: 32, maxWidth: 720, ...PLUM }}><div><Link to="/feedback" className="muted" style={{ fontSize: 14 }}>Feedback</Link><h1 style={{ marginTop: 10 }}>Give feedback</h1></div>{about ? <Give key={about} about={about} ask={q.get('ask')} onChange={() => setQ({})} /> : <PersonPicker label="Who is it about?" onPick={(p) => setQ({ about: String(p.id) })} />}</div>;
}
function Give({ about, ask, onChange }: { about: string; ask: string | null; onChange: () => void }) {
  const { data, problem, reload } = useGet<FeedbackAbout>(`/api/feedback/about/${about}${ask ? `?ask=${ask}` : ''}`);
  const [text, setText] = useState(''), [rel, setRel] = useState<Relationship>('colleague'), [seen, setSeen] = useState<'both' | 'employee' | 'manager'>('both');
  const [strengths, setStrengths] = useState<number[]>([]), [development, setDevelopment] = useState<number[]>([]), [os, setOs] = useState(''), [od, setOd] = useState('');
  const [done, setDone] = useState(false);
  const { act, busy, trouble } = useAct();
  if (problem) return <Trouble problem={problem} again={reload} />;
  if (!data) return <Loading />;
  const n = first(data.person.name);
  if (done) return <div className="stack rise" style={{ gap: 18 }} role="status"><h2>Sent</h2><p className="muted">{seen === 'manager' ? `${n}’s leaders can read it. ${n} cannot.` : `${n} can read it now.`}</p><div className="row" style={{ gap: 20 }}><button type="button" className="btn" onClick={onChange}>Give more feedback</button><Link to="/feedback">Back to Feedback</Link></div></div>;
  const save = () => act(async () => { await send('/api/feedback', { about: data.person.id, text, relationship: rel, visibility: seen, strengths, development, ...(os.trim() ? { otherStrength: os } : {}), ...(od.trim() ? { otherDevelopment: od } : {}), ...(data.ask ? { ask: data.ask.id } : {}) }); setDone(true); });
  return (
    <div className="form" style={{ gap: 26 }}>
      <div className="row" style={{ justifyContent: 'space-between', gap: 16 }}><p><b>{data.person.name}</b><br /><span className="when">{data.person.job}, {data.person.unit}</span></p>{!data.ask && <button type="button" className="link" onClick={onChange}>Someone else</button>}</div>
      {data.ask?.prompt && <p style={{ borderLeft: '3px solid var(--accent)', paddingLeft: 16 }}>{data.ask.prompt}<br /><span className="when">{data.ask.from} asked, {shortDate(data.ask.on)}</span></p>}
      <label>What did you see, and what difference did it make?<textarea className="field" style={{ minHeight: 140 }} value={text} onChange={(e) => setText(e.target.value)} /></label>
      <fieldset><legend>Who can read it?</legend><div className="chips" role="group" aria-label="Who can read it">{([['both', `${n} and leaders`], ['employee', `Only ${n}`], ['manager', 'Only leaders']] as const).map(([k, l]) => <button key={k} type="button" className="chip" aria-pressed={seen === k} onClick={() => setSeen(k)}>{l}</button>)}</div><div style={{ marginTop: 10 }}><SeenBy>{seen === 'both' ? `${n}, their leaders and HR will read this, with your name.` : seen === 'employee' ? `Only ${n} will read this, with your name.` : `${n}’s leaders and HR will read this, with your name. ${n} will not.`}</SeenBy></div></fieldset>
      <fieldset><legend>You work together as</legend><div className="chips" role="group" aria-label="You work together as">{(['colleague', 'partner', 'client team'] as const).map((r) => <button key={r} type="button" className="chip" aria-pressed={rel === r} onClick={() => setRel(r)}>{REL[r]}s</button>)}</div></fieldset>
      <Picks label="Strengths" terms={data.terms} max={data.picks} picked={strengths} set={setStrengths} other={os} setOther={setOs} />
      <Picks label="To develop" terms={data.terms} max={data.picks} picked={development} set={setDevelopment} other={od} setOther={setOd} />
      {trouble && <p role="alert" className="bad">{trouble}</p>}
      <button type="button" className="btn solid" style={{ alignSelf: 'flex-start' }} aria-disabled={!text.trim() || busy} onClick={() => text.trim() && !busy && save()}>Send</button>
    </div>
  );
}

export function FeedbackAsk() {
  useTitle('Ask for feedback');
  const [q] = useSearchParams();
  const about = q.get('about') ?? '';
  const { data, problem, reload } = useGet<AskAbout>(`/api/feedback/ask?about=${about}`);
  const [to, setTo] = useState<{ id: number; name: string }[]>([]), [prompt, setPrompt] = useState(''), [goal, setGoal] = useState(''), [sent, setSent] = useState(0);
  const { act, busy, trouble } = useAct();
  const go = useNavigate();
  if (problem) return <Trouble problem={problem} again={reload} />;
  if (!data) return <Loading />;
  const add = (p: { id: number; name: string }) => setTo((w) => (w.some((x) => x.id === p.id) ? w : [...w, p]));
  const who = data.self ? 'your work' : data.people.map((p) => p.name).join(', ');
  const save = () => act(async () => { const r = await send<{ sent: number }>('/api/feedback/ask', { about: data.people.map((p) => p.id), to: to.map((p) => p.id), prompt, ...(goal ? { goal: Number(goal) } : {}) }); setSent(r.sent); });
  const left = data.suggested.filter((s) => !to.some((t) => t.id === s.id));
  return (
    <div className="stack" style={{ gap: 28, paddingTop: 32, maxWidth: 720, ...PLUM }}><div><Link to="/feedback" className="muted" style={{ fontSize: 14 }}>Feedback</Link><h1 style={{ marginTop: 10 }}>Ask for feedback</h1><p className="muted" style={{ marginTop: 8 }}>About {who}</p></div>
      {sent > 0 ? <div className="stack rise" style={{ gap: 18 }} role="status"><h2>{sent === 1 ? 'Request sent' : `${sent} requests sent`}</h2><button type="button" className="btn" style={{ alignSelf: 'flex-start' }} onClick={() => go('/feedback')}>Back to Feedback</button></div> :
        <div className="form" style={{ gap: 26 }}>
          <div className="stack" style={{ gap: 14 }}><PersonPicker label="Who do you want to ask?" not={[...data.people, ...to].map((p) => p.id)} onPick={add} /><Picked people={to} onDrop={(id) => setTo((w) => w.filter((p) => p.id !== id))} />
            {left.length > 0 && <div className="stack" style={{ gap: 8 }}><p className="hint">People who have worked with {data.self ? 'you' : data.people.length === 1 ? first(data.people[0]!.name) : 'them'}</p><div className="chips">{left.map((s) => <button key={s.id} type="button" className="chip" title={s.why} onClick={() => add(s)}><span aria-hidden="true">+</span>{s.name}<span className="sr">, {s.why.toLowerCase()}</span></button>)}</div></div>}</div>
          <label>What would help most? <span className="hint">Optional</span><textarea className="field" style={{ minHeight: 72 }} value={prompt} onChange={(e) => setPrompt(e.target.value)} /></label>
          {data.goals.length > 0 && <label>About a goal? <span className="hint">Optional</span><select className="field" value={goal} onChange={(e) => setGoal(e.target.value)}><option value="">No goal in particular</option>{data.goals.map((g) => <option key={g.id} value={g.id}>{g.text}</option>)}</select></label>}
          {trouble && <p role="alert" className="bad">{trouble}</p>}
          <button type="button" className="btn solid" style={{ alignSelf: 'flex-start' }} aria-disabled={!to.length || busy} onClick={() => to.length && !busy && save()}>{to.length > 1 ? `Ask ${to.length} people` : 'Ask'}</button>
        </div>}
    </div>
  );
}

export function FeedbackTeam() {
  useTitle('Feedback');
  const [q, setQ] = useSearchParams();
  const [text, setText] = useState(q.get('q') ?? ''), [chosen, setChosen] = useState<number[]>([]);
  const set = (next: Record<string, string | null>) => setQ((was) => { const n = new URLSearchParams(was); if (!('page' in next)) n.delete('page'); for (const [k, v] of Object.entries(next)) v ? n.set(k, v) : n.delete(k); return n; }, { replace: true });
  useEffect(() => { const t = setTimeout(() => { if (text !== (q.get('q') ?? '')) set({ q: text.trim() || null }); }, 220); return () => clearTimeout(t); }, [text]);
  const { data, problem, reload } = useGet<TeamFeedback>(`/api/feedback/team?${q}`);
  if (problem) return <Trouble problem={problem} again={reload} />;
  if (!data) return <Loading />;
  const pages = Math.ceil(data.total / data.size), canAsk = data.scope !== 'coverage', leads = data.scopes.includes('directs');
  return (
    <div className="stack" style={{ gap: 28, paddingTop: 44, ...PLUM }}>
      <Head says={data.thin === 0 ? `Everyone has at least two pieces in ${data.year}` : `${data.thin === 1 ? '1 person has' : `${data.thin} people have`} fewer than two pieces in ${data.year}`} scopes={data.scopes} at={data.scope} leads={leads} />
      <div className="row" style={{ gap: '10px 14px' }}><label style={{ flex: '1 1 240px', maxWidth: 360 }}><span className="sr">Search by name</span><input className="field" style={{ width: '100%' }} type="search" placeholder="Name" value={text} onChange={(e) => setText(e.target.value)} /></label><button type="button" className="chip" aria-pressed={q.get('thin') === 'yes'} onClick={() => set({ thin: q.get('thin') === 'yes' ? null : 'yes' })}>Very little</button></div>
      {data.rows.length === 0 ? <Empty title="Nobody matches">Clear the search or the filter.</Empty> : <section aria-label="People and their feedback" style={{ borderTop: '1px solid var(--ink)' }}>{data.rows.map((r) => { const n = r.colleague + r.partner + r.client; return <div key={r.id} style={{ display: 'grid', gridTemplateColumns: canAsk ? '32px minmax(0, 1fr)' : 'minmax(0, 1fr)' }}>{canAsk && <label className="check" style={{ paddingTop: 20 }}><input type="checkbox" style={{ marginTop: 2 }} checked={chosen.includes(r.id)} onChange={(e) => setChosen((w) => (e.target.checked ? [...w, r.id] : w.filter((x) => x !== r.id)))} /><span className="sr">Select {r.name}</span></label>}<Expand title={<><span className="name">{r.name}</span><ManagerDot directs={r.directs} total={r.total} name={r.name} /><br /><span className="when">{r.last ? `Last on ${shortDate(r.last)}` : r.job}</span></>} side={<span className="when num" style={n < 2 ? { color: 'var(--warn)' } : {}}><span className="sr">{n} pieces: </span>{[[r.colleague, 'colleague'], [r.partner, 'partner'], [r.client, 'client']].filter(([k]) => k).map(([k, w]) => `${k} ${w}`).join(', ') || 'None'}</span>}><Theirs id={r.id} name={r.name} /></Expand></div>; })}</section>}
      <Foot status><p>{data.total === 1 ? '1 person' : `${data.total} people`}{pages > 1 && `, page ${data.page} of ${pages}`}</p><p>Counts leave out feedback that was shared only with the person</p></Foot>
      {pages > 1 && <nav aria-label="Pages" className="row" style={{ gap: 12 }}><button type="button" className="btn" aria-disabled={data.page <= 1} onClick={() => data.page > 1 && set({ page: String(data.page - 1) })}>Previous</button><button type="button" className="btn" aria-disabled={data.page >= pages} onClick={() => data.page < pages && set({ page: String(data.page + 1) })}>Next</button></nav>}
      {chosen.length > 0 && <div className="tray rise" role="region" aria-label="Selected people"><b>{chosen.length} selected</b><Link className="btn" to={`/feedback/ask?about=${chosen.join(',')}`}>Ask for feedback</Link><button type="button" className="link" onClick={() => setChosen([])}>Clear</button></div>}
    </div>
  );
}
function Theirs({ id, name }: { id: number; name: string }) {
  const { data, problem, reload } = useGet<FeedbackItem[]>(`/api/feedback/person/${id}`);
  if (problem) return <Trouble problem={problem} again={reload} />;
  if (!data) return <Loading lines={3} />;
  return <>{data.length ? <ul className="said" style={{ gap: 20 }}>{data.map((f) => <div key={f.id}><Piece f={f} />{f.visibility === 'manager' && <p className="when" style={{ marginTop: 4 }}>{first(name)} cannot see this one</p>}</div>)}</ul> : <p className="muted">Nothing you can read yet this year.</p>}<Link to={`/people/${id}`}>Open the E360</Link></>;
}

export function FeedbackUpward() {
  useTitle('Upward feedback');
  const { data, problem, reload } = useGet<UpwardPage>('/api/feedback/upward');
  if (problem) return <Trouble problem={problem} again={reload} />;
  if (!data) return <Loading />;
  const now = data.mine[0];
  return (
    <div className="stack" style={{ gap: 28, paddingTop: 44, ...PLUM }}><Head says={now?.shown ? `${now.answered} of ${now.asked} answered in ${now.year}` : undefined} scopes={data.scopes} at="upward" leads />
      <div className="two"><section className="stack" style={{ gap: 20 }}><h2>About you</h2>{data.mine.length ? <UpwardBars years={data.mine} /> : <p className="muted">No survey has closed yet.</p>}<Foot>You never see names or quotes. The leaders above you and HR see the same as you do.</Foot></section>
        <div className="stack" style={{ gap: 32 }}>{now && (now.strengths.length > 0 || now.development.length > 0) && <section className="card quiet"><h2>What your team sees</h2>{now.strengths.length > 0 && <div><h3>Strengths</h3><p>{now.strengths.join(', ')}</p></div>}{now.development.length > 0 && <div><h3>To develop</h3><p>{now.development.join(', ')}</p></div>}<Foot>Picked by three or more people</Foot></section>}
          {data.leaders.length > 0 && <section className="stack" style={{ gap: 14 }}><h2>Leaders on your team</h2>{data.leaders.map((l) => <div key={l.id} className="stack" style={{ gap: 5 }}><Link className="name" to={`/people/${l.id}`}>{l.name}</Link>{([[data.year, l.now, 'var(--bar1)'], [data.year - 1, l.before, 'var(--bar3)']] as const).map(([y, v, c]) => v === null ? <span key={y} className="when">{y}: too few answers to show</span> : <div key={y} className="ubar"><i style={{ width: `${(v / 5) * 100}%`, background: c }} /><span className="num" style={{ fontSize: 13 }}><span className="sr">{y}: </span>{v.toFixed(1)}</span></div>)}</div>)}<Foot>Overall score out of 5. The darker bar is {data.year}, the lighter one is {data.year - 1}.</Foot></section>}</div></div>
    </div>
  );
}

/** HR's own place to read, edit and remove notes on the people they cover. */
export function NotesPage() {
  useTitle('Notes');
  const [q, setQ] = useSearchParams();
  const id = q.get('person'), name = q.get('name') ?? '';
  return <div className="stack" style={{ gap: 28, paddingTop: 44, maxWidth: 820 }}><div><h1>Notes</h1><p className="muted" style={{ marginTop: 8 }}>Every note on one person you cover. Edits are flagged, and the author is told.</p></div>
    <PersonPicker label="Whose notes?" onPick={(p) => setQ({ person: String(p.id), name: p.name })} />
    {id && <section className="stack" style={{ gap: 20 }}><h2>{name}</h2><Notes key={id} person={Number(id)} first={first(name) || 'They'} workflow="Notes" /></section>}</div>;
}
