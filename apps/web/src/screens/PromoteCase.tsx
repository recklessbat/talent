import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import type { CasePage, Drafted, Knows, SponsorPage } from '@talent/api/contract';
import { send, useAct, useGet, useTitle } from '../api.ts';
import { PersonPicker } from '../forms.tsx';
import { Foot, Loading, SeenBy, Trouble } from '../parts.tsx';
import { Picks } from './Feedback.tsx';
import { BLUE } from './Promote.tsx';

const first = (n: string) => n.split(' ')[0]!;
export const KNOWS: Knows[] = ['client', 'partner', 'advisor or mentor', 'colleague', 'other'];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** One box of the form. It saves by itself, and offers a draft only while it is empty. */
function Box({ id, label, value, onChange, disabled, from }: { id: number; label: string; value: string; onChange: (v: string) => void; disabled: boolean; from: 'why' | 'next' }) {
  const [sources, setSources] = useState<Drafted>();
  const { act, busy, trouble } = useAct();
  const now = useRef(value); now.current = value; // a draft that arrives late never replaces what someone typed
  return <div className="stack" style={{ gap: 10 }}><label className="lab"><span style={{ fontFamily: 'var(--serif)', fontSize: 20 }}>{label}</span><textarea className="field" style={{ minHeight: 132 }} placeholder="A few sentences are enough" maxLength={4000} value={value} readOnly={disabled} onChange={(e) => onChange(e.target.value)} /></label>
    {!disabled && !value.trim() && <button type="button" className="link" style={{ alignSelf: 'flex-start' }} aria-disabled={busy} onClick={() => !busy && act(async () => { const d = await send<Drafted>(`/api/promote/case/${id}/draft?for=${from}`, undefined, 'GET'); if (now.current.trim()) return; setSources(d); onChange(d.text); })}>{busy ? 'Drafting' : 'Draft from the evidence'}</button>}
    {sources && value.trim() && <Foot>{sources.sample ? <p><b>Sample draft.</b> {sources.note ?? 'Set sentences around real records.'} No AI model wrote it.</p> : <p><b>AI draft.</b> Written by Claude. Read it before you submit.</p>}<p>From {sources.sources.join('; ')}</p></Foot>}{trouble && <p role="alert" className="bad">{trouble}</p>}</div>;
}

export function PromoteCase() {
  const { id } = useParams();
  const { data, problem, reload, put } = useGet<CasePage>(`/api/promote/case/${id}`);
  useTitle(data ? `Promotion form, ${data.name}` : 'Promotion form');
  const [why, setWhy] = useState(''), [next, setNext] = useState(''), [saved, setSaved] = useState<'' | 'Saving' | 'Saved'>(''), [more, setMore] = useState(false);
  const { act, busy, trouble } = useAct(), side = useAct();
  const loaded = useRef(false);
  useEffect(() => { if (data && !loaded.current) { loaded.current = true; setWhy(data.why); setNext(data.next); setMore(data.sponsors.filter((s) => s.answer !== 'declined').length > data.needed); } }, [data]);
  const dirty = Boolean(data) && loaded.current && (why.trim() !== data!.why || next.trim() !== data!.next);
  useEffect(() => { if (!dirty || !data?.canEdit || data.form === 'complete') return; setSaved('Saving'); const t = setTimeout(() => void act(async () => { put(await send<CasePage>(`/api/promote/case/${id}`, { why, next }, 'PUT')); setSaved('Saved'); }), 700); return () => clearTimeout(t); }, [why, next, dirty]);
  if (problem) return <Trouble problem={problem} again={reload} />;
  if (!data) return <Loading lines={8} />;
  const n = first(data.name), live = data.sponsors.filter((s) => s.answer !== 'declined').length, off = data.outcome === 'taken off', full = live >= data.needed && !more;
  const call = (path: string, body: unknown, method: 'POST' | 'PUT' | 'DELETE' = 'POST') => side.act(async () => put(await send<CasePage>(`/api/promote/case/${id}${path}`, body, method)));
  const ready = why.trim() && next.trim();
  return (
    <div className="stack" style={{ gap: 36, paddingTop: 32, ...BLUE }}>
      <div className="row" style={{ justifyContent: 'space-between', gap: '18px 32px', alignItems: 'flex-end' }}><div><Link to={`/promote?year=${data.year}`} className="muted" style={{ fontSize: 14 }}>Promote</Link><h1 style={{ marginTop: 10 }}>{data.name}</h1><p className="muted" style={{ marginTop: 8 }}>{data.level} to {data.to}. Nominated by {data.by}. <Link to={`/people/${data.id}`}>Open the E360</Link></p></div>
        <div className="row" style={{ gap: '10px 20px' }}>{data.openYears.includes(data.year) && data.canEdit ? <><label className="lab"><span className="sr">Radar year</span><select className="field" value={data.year} onChange={(e) => void call('/radar', { what: 'move', year: Number(e.target.value) })}>{data.openYears.map((y) => <option key={y} value={y}>January {y}</option>)}</select></label><button type="button" className="link" onClick={() => void call('/radar', { what: 'off' })}>Take off the radar</button></> : off ? <button type="button" className="btn" onClick={() => void call('/radar', { what: 'back' })}>Put back on the radar</button> : <span className="pill"><i aria-hidden="true" />January {data.year}. {data.step}</span>}</div></div>
      {data.sentBack && <p style={{ borderLeft: '3px solid var(--accent)', paddingLeft: 16 }}>This form was sent back. Change what you need, then submit it again.</p>}
      <div className="pair">
        <div className="stack" style={{ gap: 30 }}><Box id={data.case} from="why" label={`Why ${n}, and why now?`} value={why} onChange={setWhy} disabled={!data.canEdit || off} /><Box id={data.case} from="next" label="What comes at the next level?" value={next} onChange={setNext} disabled={!data.canEdit || off} />
          {trouble && <p role="alert" className="bad">{trouble}</p>}
          {data.canEdit && !off && <div className="row" style={{ gap: 18 }}><button type="button" className="btn solid" aria-disabled={!ready || busy || (data.form === 'complete' && !dirty)} onClick={() => ready && !busy && act(async () => { put(await send<CasePage>(`/api/promote/case/${id}`, { why, next, submit: true }, 'PUT')); setSaved(''); })}>{data.form === 'complete' ? (dirty ? 'Submit again' : 'Submitted') : 'Submit the form'}</button><span className="muted" role="status">{data.form === 'complete' && !dirty ? 'You can still change it' : saved || 'Saved as you go'}</span></div>}
          <SeenBy>{n}’s leaders and HR can read this. {n} cannot.</SeenBy></div>
        <section className="stack" style={{ gap: 18 }}><h2>Sponsors</h2><p className="muted">{data.needed === 3 ? 'Three' : data.needed} are needed, at {n}’s level or above. {n}’s manager and team cannot sponsor. {data.confirmed} confirmed so far.</p>
          {side.trouble && <p role="alert" className="bad">{side.trouble}</p>}
          <ul className="lines">{data.sponsors.map((s) => <li key={s.id} style={{ flexDirection: 'column', gap: 10 }}><div className="row" style={{ justifyContent: 'space-between', width: '100%', gap: 16 }}><span><b>{s.name}</b><br /><span className="when">{s.level}, {s.job}</span></span><span className={`pill ${{ confirmed: 'good', asked: 'off', declined: 'warn' }[s.answer]}`}><i aria-hidden="true" />{cap(s.answer)}</span></div>
            <div className="row" style={{ gap: '8px 18px' }}>{s.answer === 'asked' && data.canEdit ? <label className="row" style={{ gap: 10, fontSize: 14 }}><span className="muted">Knows {n} as</span><select className="field" style={{ minHeight: 38 }} value={s.knows} onChange={(e) => void call(`/sponsors/${s.id}`, { knows: e.target.value }, 'PUT')}>{KNOWS.map((k) => <option key={k} value={k}>{cap(k)}</option>)}</select></label> : <span className="when">Knows {n} as {s.knows === 'other' ? 'something else' : `a ${s.knows}`.replace('a advisor', 'an advisor')}</span>}{data.outcome === 'on the radar' && <button type="button" className="link" style={{ fontWeight: 500, fontSize: 14 }} onClick={() => void call(`/sponsors/${s.id}`, undefined, 'DELETE')}>Remove<span className="sr"> {s.name}</span></button>}</div>
            {(s.strengths.length > 0 || s.development.length > 0) && <p className="when">{s.strengths.length > 0 && `Sees ${s.strengths.join(', ').toLowerCase()}. `}{s.development.length > 0 && `Would develop ${s.development.join(', ').toLowerCase()}.`}</p>}{s.note && <p className="when">“{s.note}”</p>}</li>)}
            {Array.from({ length: Math.max(0, data.needed - live) }, (_, i) => <li key={`empty${i}`} className="muted">{['First', 'Second', 'Third', 'Fourth', 'Fifth'][live + i] ?? 'Next'} sponsor, still to choose</li>)}</ul>
          {data.outcome === 'on the radar' && live >= data.needed && <label className="check"><input type="checkbox" checked={more} onChange={(e) => setMore(e.target.checked)} />Ask more than {data.needed}</label>}
          {data.outcome === 'on the radar' && !full && <><PersonPicker label="Ask someone" not={[data.id, ...data.sponsors.map((s) => s.id)]} onPick={(p) => void call('/sponsors', { person: p.id, knows: 'colleague' })} />
            {data.suggested.length > 0 && <div className="stack" style={{ gap: 8 }}><p className="hint">People who have worked with {n}</p><div className="chips">{data.suggested.map((s) => <button key={s.id} type="button" className="chip" title={`${s.why}. ${s.level}`} onClick={() => void call('/sponsors', { person: s.id, knows: 'colleague' })}><span aria-hidden="true">+</span>{s.name}<span className="sr">, {s.why.toLowerCase()}</span></button>)}</div></div>}</>}
        </section>
      </div>
    </div>
  );
}

export function SponsorForm() {
  const { id } = useParams();
  const { data, problem, reload } = useGet<SponsorPage>(`/api/promote/sponsor/${id}`);
  useTitle(data ? `Sponsor ${data.person.name}` : 'Sponsor');
  const [knows, setKnows] = useState<Knows>(), [strengths, setS] = useState<number[]>([]), [development, setD] = useState<number[]>([]), [note, setNote] = useState(''), [done, setDone] = useState<'confirmed' | 'declined'>();
  const { act, busy, trouble } = useAct();
  useEffect(() => { if (data && !knows) { setKnows(data.knows); setS(data.strengths); setD(data.development); setNote(data.note); } }, [data]);
  if (problem) return <Trouble problem={problem} again={reload} />;
  if (!data || !knows) return <Loading />;
  const n = first(data.person.name), answer = (a: 'confirmed' | 'declined') => act(async () => { await send(`/api/promote/sponsor/${id}`, { answer: a, knows, strengths, development, note }); setDone(a); });
  if (done) return <div className="stack rise" style={{ gap: 18, paddingTop: 44, ...BLUE }} role="status"><h1>{done === 'confirmed' ? 'Confirmed' : 'Declined'}</h1><p className="muted">{data.by} can see your answer. {n} cannot.</p><Link className="btn" style={{ alignSelf: 'flex-start' }} to="/">Back to Home</Link></div>;
  return (
    <div className="stack" style={{ gap: 28, paddingTop: 44, maxWidth: 720, ...BLUE }}><div><h1>Sponsor {data.person.name}</h1><p className="muted" style={{ marginTop: 8 }}>{data.by} asked you to support {n} for {data.to}, January {data.year}.{data.answer !== 'asked' && ` You ${data.answer === 'confirmed' ? 'confirmed' : 'declined'} before, and can change it.`}</p></div>
      <div className="form" style={{ gap: 26 }}>
        <fieldset><legend>How do you know {n}?</legend><div className="chips" role="group" aria-label={`How do you know ${n}?`}>{KNOWS.map((k) => <button key={k} type="button" className="chip" aria-pressed={k === knows} onClick={() => setKnows(k)}>{cap(k)}</button>)}</div></fieldset>
        <Picks label="Strengths" terms={data.terms} max={data.picks} picked={strengths} set={setS} /><Picks label="To develop" terms={data.terms} max={data.picks} picked={development} set={setD} />
        <label>Anything to add? <span className="hint">Optional</span><textarea className="field" style={{ minHeight: 84 }} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} /></label>
        <SeenBy>{n}’s leaders and HR will read this, with your name. {n} will not.</SeenBy>
        {trouble && <p role="alert" className="bad">{trouble}</p>}
        {data.final ? <p className="muted">This nomination is settled.</p> : <div className="row" style={{ gap: 14 }}><button type="button" className="btn solid" aria-disabled={busy} onClick={() => !busy && void answer('confirmed')}>Confirm</button><button type="button" className="btn" aria-disabled={busy} onClick={() => !busy && void answer('declined')}>Decline</button></div>}
      </div></div>
  );
}
