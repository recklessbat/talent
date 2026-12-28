import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import type { SeasonAdmin, SeasonPhase, SeasonView, Shell } from '@talent/api/contract';
import { COUNTRY, longDate, send, shortDate, useGet, useTitle, type Problem } from '../api.ts';
import { accent, Foot, Loading, Popup, Tick, Trouble } from '../parts.tsx';

const SAYS = { scheduled: 'Not started', open: 'Open', closed: 'Closed' };
const ROLE: Record<string, string> = { hr: 'HR', leader: 'the leader', committee: 'the operating committee', admin: 'an administrator', manager: 'the manager' };
const where = (s: SeasonView) => (s.country ? COUNTRY[s.country] ?? s.country : 'Everywhere else');
const path = (s: SeasonView) => `/seasons/${s.id}/${s.year}${s.country ? `/${s.country}` : ''}`;

export function Seasons({ shell }: { shell: Shell }) {
  useTitle('Seasons');
  const { data, problem, reload } = useGet<SeasonView[]>('/api/seasons');
  if (problem) return <Trouble problem={problem} again={reload} />;
  const years = [...new Set(data?.map((s) => s.year))];
  const now = (s: SeasonView) => s.phases.filter((p) => p.status === 'open').map((p) => p.name).join(', ');
  return (
    <div className="stack" style={{ gap: 40, paddingTop: 44 }}><h1>Seasons</h1>
      {!data ? <Loading /> : years.map((y) => <section key={y} className="stack" style={{ gap: 14 }}><h2>{y}</h2><div className="scroll" tabIndex={0} role="region" aria-label={`Seasons in ${y}`}><table className="roster" style={{ minWidth: 640 }}><thead><tr><th scope="col">Season</th><th scope="col">Where</th><th scope="col">Now</th><th scope="col">Signed</th></tr></thead><tbody>
        {data.filter((s) => s.year === y).map((s) => { const gates = s.phases.filter((p) => p.gate); return <tr key={path(s)}><th scope="row"><Link className="name" to={path(s)}>{s.name}</Link></th><td>{data.some((o) => o.id === s.id && o.year === y && o.country) ? where(s) : 'Everywhere'}</td><td>{now(s) || (s.status === 'open' && s.phases.every((p) => p.status === 'done') ? 'Ready to close' : SAYS[s.status])}</td><td className="num">{gates.length ? `${gates.filter((p) => p.gate!.signed).length} of ${gates.length}` : 'No gates'}</td></tr>; })}
      </tbody></table></div></section>)}
      {shell.me.roles.includes('admin') && data && <section className="stack" style={{ gap: 10 }}><h2>Change dates</h2><div className="row" style={{ gap: '4px 24px' }}>{[...new Map(data.map((s) => [s.id, s.name]))].map(([id, name]) => <Link key={id} to={`/seasons/${id}/edit`}>{name}</Link>)}</div></section>}
    </div>
  );
}

export function SeasonScreen() {
  const { id, year, country } = useParams();
  const url = `/api/seasons/${id}/${year}${country ? `/${country}` : ''}`;
  const { data, problem, reload, put } = useGet<SeasonView>(url);
  useTitle(data ? `${data.name} ${data.year}` : undefined);
  const [ask, setAsk] = useState<{ act: 'sign' | 'send back'; phase: SeasonPhase } | { act: 'close' } | null>(null);
  const [trouble, setTrouble] = useState<string>();
  const [busy, setBusy] = useState(false);
  if (problem) return <Trouble problem={problem} again={reload} />;
  if (!data) return <Loading />;
  const go = async () => {
    if (!ask || busy) return;
    setBusy(true); setTrouble(undefined);
    try { put(await send<SeasonView>(url, { version: data.version, act: ask.act, ...(ask.act === 'sign' ? { gate: ask.phase.gate!.id } : ask.act === 'send back' ? { to: ask.phase.id } : { confirm: data.id }) })); setAsk(null); }
    catch (e) { setTrouble((e as Problem).message); }
    finally { setBusy(false); }
  };
  const after = ask && ask.act === 'send back' ? data.phases.slice(data.phases.indexOf(ask.phase) + 1).filter((p) => p.status !== 'waiting') : [];
  return (
    <div className="stack" style={{ gap: 32, paddingTop: 32, ...accent(data.accent) }}>
      <div><Link to="/seasons" className="muted" style={{ fontSize: 14 }}>Seasons</Link><h1 style={{ marginTop: 10 }}>{data.name} {data.year}</h1><p className="muted" style={{ marginTop: 6 }}>{country ? `${COUNTRY[country] ?? country}. ` : ''}{SAYS[data.status]}. Run by the {data.owner.toLowerCase()}.</p></div>
      <ol className="chain" style={{ borderTop: '1px solid var(--ink)', maxWidth: 940 }}>{data.phases.map((p) => (
        <li key={p.id}><Tick state={p.status} /><div className="stack" style={{ gap: 4 }}><h2 style={{ font: '600 17px var(--sans)' }}>{p.name}</h2><p className="muted">{shortDate(p.opens)} to {shortDate(p.due)}</p>
          {p.gate && (p.gate.signed ? <p style={{ fontSize: 14 }}>{p.gate.says}. <span className="muted">Signed by {p.gate.signed.by}, {longDate(p.gate.signed.at)}.</span></p> : p.status !== 'waiting' && <><p style={{ fontSize: 14 }}>{p.gate.says}. <span className="muted">Signed by {ROLE[p.gate.signedBy]}.</span></p>{p.gate.left.map((l) => <p key={l} style={{ fontSize: 14, color: 'var(--warn)' }}>{l}</p>)}</>)}</div>
          <div className="row" style={{ gap: 16, alignItems: 'flex-start' }}>
            {p.gate?.mine && !p.gate.signed && p.status === 'open' && <button type="button" className={`btn ${p.gate.left.length ? '' : 'solid'}`} aria-disabled={p.gate.left.length > 0} aria-describedby={undefined} onClick={() => p.gate!.left.length === 0 && setAsk({ act: 'sign', phase: p })}>Sign</button>}
            {data.canSendBack && p.status === 'done' && <button type="button" className="link" onClick={() => setAsk({ act: 'send back', phase: p })}>Send back<span className="sr"> to {p.name}</span></button>}
          </div></li>))}</ol>
      {data.sentBack.length > 0 && <Foot>{data.sentBack.map((b) => <p key={b.at}>Sent back to {b.to} by {b.by}, {longDate(b.at)}</p>)}</Foot>}
      {data.canClose && <button type="button" className="btn solid" style={{ alignSelf: 'flex-start' }} onClick={() => setAsk({ act: 'close' })}>Close the season</button>}
      <Popup open={ask !== null} onClose={() => { setAsk(null); setTrouble(undefined); }} title={ask?.act === 'sign' ? 'Sign this gate' : ask?.act === 'send back' ? `Send back to ${ask.phase.name}` : `Close ${data.name} ${data.year}`}>
        <p>{ask?.act === 'sign' ? `${ask.phase.gate!.says}. The next phase opens on its date.` : ask?.act === 'send back' ? `${ask.phase.name} opens again${after.length ? `, and ${after.map((p) => p.name).join(', ').replace(/, ([^,]*)$/, ' and $1')} ${after.length > 1 ? 'wait' : 'waits'} until it is signed again` : ''}.` : 'This cannot be undone.'}</p>
        {trouble && <p role="alert" style={{ color: 'var(--warn)' }}>{trouble}</p>}
        <div className="row" style={{ gap: 16 }}><button type="button" className="btn solid" onClick={go}>{ask?.act === 'sign' ? 'Sign' : ask?.act === 'send back' ? 'Send back' : 'Close the season'}</button><button type="button" className="link" onClick={() => setAsk(null)}>Not now</button></div>
      </Popup>
    </div>
  );
}

export function EditSeason() {
  const { id } = useParams();
  const { data, problem, reload } = useGet<SeasonAdmin>(`/api/season-config/${id}`);
  useTitle(data?.config.name);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [says, setSays] = useState<{ ok: boolean; text: string }>();
  const go = useNavigate();
  if (problem) return <Trouble problem={problem} again={reload} />;
  if (!data) return <Loading />;
  const { config } = data;
  const places = [null, ...Object.keys(config.variants ?? {})];
  const read = (phase: number, place: string | null, key: 'opens' | 'due') => { const p = config.phases[phase]!; return edits[`${phase}/${place}/${key}`] ?? (place ? config.variants?.[place]?.phases?.[p.id]?.[key] : undefined) ?? p[key]; };
  const save = async () => {
    const next = structuredClone(config);
    for (const [k, v] of Object.entries(edits)) { const [i, place, key] = k.split('/') as [string, string, 'opens' | 'due']; const p = next.phases[Number(i)]!; if (place === 'null') p[key] = v; else { const v0 = (next.variants![place]!.phases ??= {}); (v0[p.id] ??= {})[key] = v; } }
    try { await send(`/api/season-config/${id}`, { config: next, version: data.version }, 'PUT'); setEdits({}); setSays({ ok: true, text: 'Saved. The earlier dates are kept in the history.' }); reload(); } catch (e) { setSays({ ok: false, text: (e as Problem).message }); }
  };
  const changed = Object.keys(edits).length > 0;
  return (
    <div className="stack" style={{ gap: 28, paddingTop: 32 }}>
      <div><Link to="/seasons" className="muted" style={{ fontSize: 14 }}>Seasons</Link><h1 style={{ marginTop: 10 }}>{config.name}</h1><p className="muted" style={{ marginTop: 6 }}>Dates by country. Owned by the {config.owner.toLowerCase()}.</p></div>
      <div className="scroll" tabIndex={0} role="region" aria-label="Dates"><table className="roster" style={{ minWidth: 260 + places.length * 290 }}><thead><tr><th scope="col">Phase</th>{places.map((c) => <th key={c} scope="col">{c ? COUNTRY[c] ?? c : 'Everywhere else'}</th>)}</tr></thead><tbody>
        {config.phases.map((p, i) => <tr key={p.id}><th scope="row">{p.name}</th>{places.map((c) => <td key={c}><div className="row" style={{ gap: 8 }}>{(['opens', 'due'] as const).map((k) => <label key={k}><span className="sr">{p.name}, {c ? COUNTRY[c] : 'everywhere else'}, {k}</span><input className="field num" style={{ width: 92 }} pattern="\d\d-\d\d" value={read(i, c, k)} onChange={(e) => { setSays(undefined); setEdits((w) => ({ ...w, [`${i}/${c}/${k}`]: e.target.value })); }} /></label>)}</div></td>)}</tr>)}
      </tbody></table></div>
      <Foot><p>Month and day. The first date opens the phase, and the second is when it is due.</p><p>Changes apply at once, including to a season that is running.</p></Foot>
      <div className="row" style={{ gap: 16 }}><button type="button" className="btn solid" aria-disabled={!changed} onClick={() => changed && save()}>Save dates</button><button type="button" className="link" onClick={() => go('/seasons')}>Back to seasons</button></div>
      <p role="status" style={{ color: says && !says.ok ? 'var(--warn)' : 'var(--teal)' }}>{says?.text}</p>
    </div>
  );
}
