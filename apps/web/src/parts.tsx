import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { RATINGS, SHORT, type RatingValue } from '@talent/core';
import type { Problem } from './api.ts';

/** Notes under a table or chart. Always its own line, always last, never inside a row or beside a legend. */
export const Foot = ({ children, status }: { children: ReactNode; status?: boolean }) => <div className="foot" {...(status ? { role: 'status' } : {})}>{children}</div>;

export const Rate = ({ value, label }: { value: RatingValue; label?: string }) => <span className={`rate ${SHORT[value]}`} title={value}><span aria-hidden="true">{SHORT[value]}</span><span className="sr">{label ? `${label} ` : ''}{value}</span></span>;

export function ManagerDot({ directs, total, name }: { directs: number; total: number; name: string }) {
  if (!directs) return null;
  return <span className="mg" tabIndex={0} role="img" aria-label={`${name} leads people: ${directs} direct reports, ${total} in all`}><span className="tip" aria-hidden="true"><b>{directs}</b> direct reports<br /><b>{total}</b> in all</span></span>;
}

export function Spread({ counts, target, label, foot = true, thin = false }: { counts: Record<RatingValue, number>; target?: Record<RatingValue, number>; label: string; foot?: boolean; thin?: boolean }) {
  const all = RATINGS.reduce((n, r) => n + counts[r], 0) || 1;
  const tone = { Standout: 'var(--so)', Achiever: 'var(--a)', 'Needs Improvement': 'var(--ni)' };
  const pct = (r: RatingValue) => Math.round((counts[r] / all) * 100);
  return (
    <figure className="stack" style={{ gap: 14 }}>
      <figcaption className="row" style={{ justifyContent: 'space-between', gap: '4px 24px' }}>{thin ? <span className="muted">{label}</span> : <b>{label}</b>}<span className="row num muted" style={{ gap: 16 }}>{RATINGS.map((r) => <span key={r}>{SHORT[r]} {pct(r)}%</span>)}</span></figcaption>
      <div className={`spread${thin ? ' thin' : ''}`} role="img" aria-label={`${label}: ${RATINGS.map((r) => `${r} ${pct(r)} percent`).join(', ')}`}>
        {RATINGS.filter((r) => counts[r] > 0).map((r) => <span key={r} style={{ flex: `0 1 ${(counts[r] / all) * 100}%`, background: tone[r] }} />)}
        {target && <><span className="mark" style={{ left: `${target.Standout}%` }} /><span className="mark" style={{ left: `${target.Standout + target.Achiever}%` }} /></>}
      </div>
      {target && foot && <Foot>Dashed lines mark the target, {RATINGS.map((r) => target[r]).join(' / ')}</Foot>}
    </figure>
  );
}

const BARS = ['var(--bar1)', 'var(--bar2)', 'var(--bar3)'];
export function UpwardBars({ years }: { years: { year: number; shown: boolean; answered: number | null; asked: number | null; scores: { area: string; average: number | null }[] }[] }) {
  const shown = years.filter((y) => y.shown).slice(0, 3), hidden = years.filter((y) => !y.shown);
  const areas = shown[0]?.scores.map((s) => s.area) ?? [];
  return (
    <div className="stack" style={{ gap: 16 }}>
      {shown.length > 1 && <div className="row" style={{ gap: 18, fontSize: 13 }}>{shown.map((y, i) => <span key={y.year} className="row" style={{ gap: 7 }}><i aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 2, background: BARS[i] }} />{y.year}</span>)}</div>}
      {areas.map((a) => (
        <div key={a} className="stack" style={{ gap: 5 }}><span style={{ fontSize: 14 }}>{a}</span>
          {shown.map((y, i) => { const v = y.scores.find((s) => s.area === a)?.average; return v == null ? <span key={y.year} className="muted" style={{ fontSize: 13 }}>{y.year}: too few answers to show</span> : <div key={y.year} className="ubar" title={`${a}, ${y.year}: ${v}`}><i style={{ width: `${(v / 5) * 100}%`, background: BARS[i] }} /><span className="num" style={{ fontSize: 13 }}><span className="sr">{y.year}: </span>{v.toFixed(1)}</span></div>; })}
        </div>
      ))}
      <Foot>{shown.length > 0 && <p>Average out of 5, from direct reports</p>}{hidden.map((y) => <p key={y.year}>{y.year} is hidden, because fewer than three people answered</p>)}</Foot>
    </div>
  );
}

export function Decide<T extends string>({ label, options, value, onChange, tight = false }: { tight?: boolean; label: string; options: readonly T[]; value: T | null; onChange: (v: T) => void }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const at = Math.max(0, options.indexOf(value as T));
  const move = (n: number) => { const i = (at + n + options.length) % options.length; refs.current[i]?.focus(); onChange(options[i]!); };
  return <div className={`decide${tight ? ' tight' : ''}`} role="radiogroup" aria-label={label}>{options.map((o, i) => <button key={o} ref={(e) => { refs.current[i] = e; }} type="button" role="radio" aria-checked={o === value} tabIndex={i === at ? 0 : -1} onClick={() => onChange(o)} onKeyDown={(e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); move(1); } if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); move(-1); } }}>{o}</button>)}</div>;
}

export interface Source { what: string; href?: string }
/** Nothing AI says is shown without a source. A card with none renders nothing at all. */
export function EvidenceCard({ says, sources }: { says: string; sources: Source[] }) {
  if (!sources.length) return null;
  return <div className="card" style={{ gap: 8, padding: '16px 20px' }}><p>{says}</p><p className="muted" style={{ fontSize: 13 }}>From {sources.map((s, i) => <span key={s.what}>{i > 0 && ', '}{s.href ? <a href={s.href}>{s.what}</a> : s.what}</span>)}</p></div>;
}
export function Suggestion({ says, sources, onUse, onDismiss }: { says: string; sources: Source[]; onUse: () => void; onDismiss: () => void }) {
  if (!sources.length) return null;
  return <div className="card quiet" style={{ gap: 8, padding: '16px 20px' }}><p>{says}</p><p className="muted" style={{ fontSize: 13 }}>From {sources.map((s) => s.what).join(', ')}</p><div className="row" style={{ gap: 20 }}><button type="button" className="link" onClick={onUse}>Add it</button><button type="button" className="link muted" onClick={onDismiss}>Not now</button></div></div>;
}
export function Nudge({ asks, sources, onKeep }: { asks: string; sources: Source[]; onKeep: () => void }) {
  if (!sources.length) return null;
  return <div style={{ borderLeft: '3px solid var(--accent)', padding: '4px 0 4px 18px' }} className="stack"><p>{asks}</p><p className="muted" style={{ fontSize: 13 }}>From {sources.map((s) => s.what).join(', ')}</p><button type="button" className="link" style={{ alignSelf: 'flex-start' }} onClick={onKeep}>Keep my rating</button></div>;
}
export function Draft({ title, text, sources }: { title: string; text: string; sources: Source[] }) {
  const [value, set] = useState(text);
  const [state, mark] = useState<'AI draft' | 'Kept' | 'Edited'>('AI draft');
  const id = useId();
  return (
    <div className="draft"><div className="row" style={{ justifyContent: 'space-between', gap: 12 }}><label htmlFor={id}><b>{title}</b></label><span className="tag" role="status">{state}</span></div>
      <textarea id={id} className="field" style={{ padding: '12px 14px', minHeight: 132, resize: 'vertical' }} value={value} onChange={(e) => { set(e.target.value); mark('Edited'); }} />
      <Foot><p>From {sources.map((s) => s.what).join(', ')}</p></Foot>
      {state === 'AI draft' && <button type="button" className="btn" style={{ alignSelf: 'flex-start' }} onClick={() => mark('Kept')}>Keep it</button>}
    </div>
  );
}
export const Thread = ({ term, status, opened, closed, reopened }: { term: string; status: string; opened: number; closed: number | null; reopened: number | null }) => (
  <div className="row" style={{ justifyContent: 'space-between', gap: '2px 20px' }}><span>{term}</span><span className="muted" style={{ fontSize: 14, color: status === 'reopened' ? 'var(--warn)' : undefined }}>{status === 'closed' ? `Closed ${closed}, open since ${opened}` : status === 'reopened' ? `Came back in ${reopened}` : `Open since ${opened}`}</span></div>
);
export const Flow = ({ items }: { items: { key: string; when: string; what: ReactNode; detail?: ReactNode }[] }) => <ol className="flow">{items.map((i) => <li key={i.key}><p className="muted" style={{ fontSize: 13 }}>{i.when}</p><p style={{ fontWeight: 500 }}>{i.what}</p>{i.detail && <p className="muted" style={{ fontSize: 14 }}>{i.detail}</p>}</li>)}</ol>;
export const SeenBy = ({ children }: { children: ReactNode }) => <p className="seen"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4"><path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z" /><circle cx="8" cy="8" r="1.8" /></svg>{children}</p>;
export const CompareHead = ({ names, exit, onExit }: { names: string[]; exit: string; onExit: () => void }) => <div className="cmp"><div><h2 style={{ fontSize: 20 }}>{names.length > 1 ? `Comparing ${names.length} people` : 'Details'}</h2><p style={{ color: '#d3dbe3', fontSize: 14 }}>{names.join(' and ')}</p></div><button type="button" className="btn" onClick={onExit}>{exit}</button></div>;
export const Tick = ({ state }: { state: 'waiting' | 'open' | 'done' }) => <span className={`tick ${state === 'waiting' ? '' : state}`} aria-hidden="true">{state === 'done' && <svg width="11" height="11" viewBox="0 0 11 11" fill="none" stroke="currentColor" strokeWidth="2"><path d="M1.5 6l2.6 2.6L9.5 2.8" /></svg>}</span>;
export const Chain = ({ steps }: { steps: { key: string; name: string; detail: string; state: 'waiting' | 'open' | 'done' }[] }) => <ol className="chain">{steps.map((s) => <li key={s.key}><Tick state={s.state} /><div><b>{s.name}</b><p className="muted">{s.detail}</p></div><span className="muted">{{ waiting: 'Waiting', open: 'Now', done: 'Done' }[s.state]}</span></li>)}</ol>;

/** A pop-up for a decision about one thing. Escape and the backdrop close it, and focus goes back where it was. */
export function Popup({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => { const d = ref.current; if (open && !d?.open) d?.showModal(); if (!open && d?.open) d.close(); }, [open]);
  return <dialog ref={ref} className="sheet pop" aria-labelledby={id} onClose={onClose} onClick={(e) => e.target === ref.current && onClose()}>{open && <div className="stack rise" style={{ gap: 18 }}><h2 id={id}>{title}</h2>{children}</div>}</dialog>;
}

export const Loading = ({ lines = 5 }: { lines?: number }) => <div role="status" className="stack" style={{ gap: 18, padding: '12px 0' }}><span className="sr">Loading</span>{Array.from({ length: lines }, (_, i) => <div key={i} className="ghost" style={{ width: `${88 - ((i * 17) % 40)}%` }} />)}</div>;
export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => <div style={{ padding: '40px 0' }} className="stack"><h2>{title}</h2>{children && <p className="muted" style={{ maxWidth: 520, marginTop: 6 }}>{children}</p>}</div>;
export const Trouble = ({ problem, again }: { problem: Problem; again: () => void }) => <div role="alert" style={{ padding: '40px 0', gap: 14 }} className="stack"><h2>{problem.status === 404 ? 'This is not available' : 'That did not load'}</h2><p className="muted">{problem.status === 404 ? 'It may have moved, or it may not be open to you.' : problem.message}</p>{problem.status !== 404 && <button type="button" className="btn" style={{ alignSelf: 'flex-start' }} onClick={again}>Try again</button>}</div>;
export const accent = (color: string) => ({ '--accent': color }) as CSSProperties;
