import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { Found, NoteView, PersonNotes } from '@talent/api/contract';
import { longDate, send, useAct, useGet } from './api.ts';
import { Loading, SeenBy, Trouble } from './parts.tsx';

/** Finds anyone at the firm by name. Works by keyboard and says what it found. */
export function PersonPicker({ label, hint, onPick, not = [], mine = false }: { label: string; hint?: string; onPick: (p: Found) => void; not?: number[]; /** Only people I lead. */ mine?: boolean }) {
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Found[]>([]);
  const [at, setAt] = useState(0);
  const [open, setOpen] = useState(false);
  const id = useId();
  useEffect(() => {
    if (q.trim().length < 2) { setFound([]); return; }
    let gone = false;
    const t = setTimeout(() => { fetch(`/api/find?q=${encodeURIComponent(q)}${mine ? '&mine=yes' : ''}`).then((r) => r.json()).then((x: Found[]) => { if (!gone) { setFound(x.filter((p) => !not.includes(p.id))); setAt(0); setOpen(true); } }).catch(() => {}); }, 160);
    return () => { gone = true; clearTimeout(t); };
  }, [q]);
  const pick = (p: Found | undefined) => { if (!p) return; onPick(p); setQ(''); setFound([]); setOpen(false); };
  const show = open && q.trim().length > 1;
  return (
    <div className="lab"><label htmlFor={id}>{label}</label>{hint && <span className="hint">{hint}</span>}
      <div className="find" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
        <input id={id} className="field" style={{ width: '100%' }} role="combobox" aria-expanded={show} aria-controls={`${id}-list`} aria-autocomplete="list" aria-activedescendant={show && found[at] ? `${id}-${at}` : undefined} autoComplete="off" placeholder="Type a name" value={q} onChange={(e) => setQ(e.target.value)} onFocus={() => setOpen(true)}
          onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); setAt((n) => Math.min(found.length - 1, n + 1)); } else if (e.key === 'ArrowUp') { e.preventDefault(); setAt((n) => Math.max(0, n - 1)); } else if (e.key === 'Enter' && show) { e.preventDefault(); pick(found[at]); } else if (e.key === 'Escape' && show) { e.stopPropagation(); e.preventDefault(); setOpen(false); } }} />
        <ul id={`${id}-list`} role="listbox" aria-label={label} hidden={!show || !found.length}>{found.map((p, i) => <li key={p.id} id={`${id}-${i}`} role="option" aria-selected={i === at} onMouseDown={(e) => { e.preventDefault(); pick(p); }}><b style={{ fontWeight: 500 }}>{p.name}</b><br /><span className="when">{p.job}, {p.unit}, {p.city}</span></li>)}</ul>
        <span role="status" className="sr">{show ? (found.length ? `${found.length} people found` : 'Nobody found') : ''}</span>
      </div>
    </div>
  );
}
export const Picked = ({ people, onDrop }: { people: { id: number; name: string }[]; onDrop: (id: number) => void }) => people.length ? <div className="chips">{people.map((p) => <button key={p.id} type="button" className="chip" onClick={() => onDrop(p.id)}>{p.name}<span aria-hidden="true">×</span><span className="sr">, remove</span></button>)}</div> : null;

export function Expand({ title, side, children, start = false }: { title: ReactNode; side?: ReactNode; children: ReactNode; start?: boolean }) {
  const [open, set] = useState(start);
  return <div className="item"><button type="button" className="open" aria-expanded={open} onClick={() => set(!open)}><svg className="chev" aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 1.5l4.5 4.5L4 10.5" /></svg><span>{title}</span><span>{side}</span></button>{open && <div className="inside rise">{children}</div>}</div>;
}

const ROLE = { hr: ', HR', leader: '', manager: '' };
/** The one list of notes on a person, wherever it is opened. */
export function Notes({ person, first, workflow, goal, compact = false }: { person: number; first: string; workflow: string; goal?: { id: number; text: string }; compact?: boolean }) {
  const { data, problem, reload, put } = useGet<PersonNotes>(`/api/notes/${person}`);
  const { act, busy, trouble } = useAct();
  const [text, setText] = useState('');
  const [share, setShare] = useState<number[]>([]);
  const [editing, setEditing] = useState<{ id: number; text: string }>();
  const [undo, setUndo] = useState<number>();
  const [here, setHere] = useState(Boolean(goal));
  if (problem) return <Trouble problem={problem} again={reload} />;
  if (!data) return <Loading lines={3} />;
  const save = () => text.trim() && act(async () => { put(await send<PersonNotes>('/api/notes', { person, text, workflow, goal: goal?.id ?? null, share })); setText(''); setShare([]); });
  const list = data.notes.filter((n) => !here || !goal || n.goal === goal.text);
  return (
    <div className="stack" style={{ gap: 22 }}>
      <div className="form"><label>{goal ? 'A note on this goal' : 'A note'}<textarea className="field" value={text} onChange={(e) => setText(e.target.value)} style={compact ? { minHeight: 72 } : {}} /></label>
        <SeenBy>{data.asHr ? `HR partners who cover ${first} can read this. ${first} and their managers cannot.` : `You${share.length ? `, ${data.share.filter((s) => share.includes(s.id)).map((s) => s.name).join(' and ')}` : ''} and HR can read this. ${first} never sees it.`}</SeenBy>
        <div className="row" style={{ gap: '8px 20px' }}><button type="button" className="btn" aria-disabled={!text.trim() || busy} onClick={save}>Save note</button>{text && data.share.map((s) => <label key={s.id} className="check" style={{ alignItems: 'center' }}><input type="checkbox" style={{ marginTop: 0 }} checked={share.includes(s.id)} onChange={(e) => setShare((w) => (e.target.checked ? [...w, s.id] : w.filter((x) => x !== s.id)))} />Share with {s.name}</label>)}</div>
        {trouble && <p role="alert" className="bad">{trouble}</p>}
      </div>
      {goal && data.notes.length > 0 && <div className="tabs" role="group" aria-label="Which notes"><button type="button" aria-pressed={here} onClick={() => setHere(true)}>This goal</button><button type="button" aria-pressed={!here} onClick={() => setHere(false)}>Everything on {first}</button></div>}
      {list.length === 0 ? <p className="muted">{here && data.notes.length ? 'No notes on this goal yet.' : 'No notes yet.'}</p> : <ul className="said" style={{ gap: 22 }}>{list.map((n) => <Note key={n.id} n={n} editing={editing?.id === n.id ? editing.text : undefined} setEditing={(t) => setEditing(t === undefined ? undefined : { id: n.id, text: t })} undo={undo === n.id} busy={busy}
        onSave={(t) => act(async () => { put(await send<PersonNotes>(`/api/notes/${n.id}`, { text: t }, 'PATCH')); setEditing(undefined); })}
        onRemove={() => act(async () => { put(await send<PersonNotes>(`/api/notes/${n.id}`, undefined, 'DELETE')); setUndo(n.id); })}
        onUndo={() => act(async () => { put(await send<PersonNotes>(`/api/notes/${n.id}/undo`)); setUndo(undefined); })} />)}</ul>}
    </div>
  );
}
function Note({ n, editing, setEditing, undo, busy, onSave, onRemove, onUndo }: { n: NoteView; editing: string | undefined; setEditing: (t: string | undefined) => void; undo: boolean; busy: boolean; onSave: (t: string) => void; onRemove: () => void; onUndo: () => void }) {
  const [old, setOld] = useState(false);
  const from = useRef<HTMLButtonElement>(null);
  if (n.removed) return <li role="status"><p className="when">{longDate(n.on)}, {n.author}{ROLE[n.role]}</p><p className="muted">{undo ? 'Note removed.' : `This note was removed by ${n.removed.by}, ${longDate(n.removed.on)}.`} {undo && <button type="button" className="link" onClick={onUndo}>Undo</button>}</p></li>;
  return (
    <li><div className="row" style={{ justifyContent: 'space-between', gap: '0 18px' }}><p className="when">{longDate(n.on)}, {n.author}{ROLE[n.role]}{n.shared.length > 0 && `, shared with ${n.shared.join(' and ')}`}</p>{n.canChange && editing === undefined && <span className="row" style={{ gap: 14 }}><button ref={from} type="button" className="link" style={{ fontSize: 13, fontWeight: 500 }} onClick={() => setEditing(n.text ?? '')}>Edit<span className="sr"> the note from {longDate(n.on)}</span></button><button type="button" className="link" style={{ fontSize: 13, fontWeight: 500 }} onClick={onRemove}>Remove<span className="sr"> the note from {longDate(n.on)}</span></button></span>}</div>
      {n.goal && <p className="when">On “{n.goal}”</p>}
      {editing === undefined ? <p>{n.text}</p> : <div className="form" style={{ gap: 10, marginTop: 6 }}><textarea className="field" aria-label="Edit the note" autoFocus style={{ minHeight: 72 }} value={editing} onChange={(e) => setEditing(e.target.value)} /><div className="row" style={{ gap: 16 }}><button type="button" className="btn" aria-disabled={!editing.trim() || busy} onClick={() => editing.trim() && onSave(editing)}>Save</button><button type="button" className="link" onClick={() => setEditing(undefined)}>Cancel</button></div></div>}
      {n.edited && <p className="when" style={{ marginTop: 4 }}>Edited {longDate(n.edited.on)} by {n.edited.by}{n.earlier.length > 0 && <> <button type="button" className="link" style={{ fontSize: 13, fontWeight: 500, minHeight: 24 }} aria-expanded={old} onClick={() => setOld(!old)}>{old ? 'Hide' : 'Show'} earlier wording</button></>}</p>}
      {old && n.earlier.map((e, i) => <p key={i} className="when" style={{ borderLeft: '2px solid var(--line)', paddingLeft: 12, marginTop: 6 }}>{e.text}</p>)}
    </li>
  );
}
