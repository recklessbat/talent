import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import type { Roster, Scope, SORTS } from '@talent/api/contract';
import { COUNTRY, monthYear, useGet, useTitle } from '../api.ts';
import { Empty, Foot, Loading, ManagerDot, Rate, Trouble } from '../parts.tsx';

const SCOPE: Record<Scope, string> = { directs: 'Your directs', organization: 'Your organization', coverage: 'Your coverage' };
type Sort = (typeof SORTS)[number];
const WHY: Record<string, string> = { promotion: 'Promoted', hire: 'Hired' };

export function Explore() {
  useTitle('Explore');
  const [q, setQ] = useSearchParams();
  const [text, setText] = useState(q.get('q') ?? '');
  const set = (next: Record<string, string | null>) => setQ((was) => { const n = new URLSearchParams(was); if (!('page' in next)) n.delete('page'); for (const [k, v] of Object.entries(next)) v ? n.set(k, v) : n.delete(k); return n; }, { replace: true });
  useEffect(() => { const t = setTimeout(() => { if (text !== (q.get('q') ?? '')) set({ q: text.trim() || null }); }, 220); return () => clearTimeout(t); }, [text]);
  const { data, problem, reload } = useGet<Roster>(`/api/roster?${q}`);
  const scope = (q.get('scope') as Scope | null) ?? data?.scopes[0];
  const sort = (q.get('sort') as Sort | null) ?? 'name', dir = q.get('dir') === 'desc' ? 'desc' : 'asc';
  const page = Number(q.get('page') ?? 1), pages = data ? Math.ceil(data.total / data.size) : 1;
  const head = (key: Sort, label: string) => <th scope="col" aria-sort={sort === key ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'}><button type="button" onClick={() => set({ sort: key, dir: sort === key && dir === 'asc' ? 'desc' : 'asc' })}>{label}{sort === key && <span aria-hidden="true">{dir === 'asc' ? ' ↑' : ' ↓'}</span>}</button></th>;
  if (problem) return <Trouble problem={problem} again={reload} />;
  const rated = data?.rows.some((r) => r.ratings) ?? false;
  const filtered = Boolean(q.get('q') || q.get('level') || q.get('country'));
  return (
    <div className="stack" style={{ gap: 28, paddingTop: 44 }}>
      <h1>Explore</h1>
      <div className="stack" style={{ gap: 18 }}>
        {data && data.scopes.length > 0 && <div className="tabs" role="group" aria-label="Whose people">{data.scopes.map((s) => <button key={s} type="button" aria-pressed={s === scope} onClick={() => set({ scope: s })}>{SCOPE[s]}</button>)}</div>}
        <div className="row" style={{ gap: 12 }}>
          <label style={{ flex: '1 1 280px', maxWidth: 420 }}><span className="sr">Search by name or employee ID</span><input className="field" style={{ width: '100%' }} type="search" placeholder="Name or employee ID" value={text} onChange={(e) => setText(e.target.value)} /></label>
          <label><span className="sr">Level</span><select className="field" value={q.get('level') ?? ''} onChange={(e) => set({ level: e.target.value })}><option value="">Any level</option>{['Analyst', 'Associate', 'Vice President', 'Executive Director', 'Managing Director'].map((l) => <option key={l}>{l}</option>)}</select></label>
          <label><span className="sr">Country</span><select className="field" value={q.get('country') ?? ''} onChange={(e) => set({ country: e.target.value })}><option value="">Any country</option>{data?.countries.map((c) => <option key={c} value={c}>{COUNTRY[c] ?? c}</option>)}</select></label>
          {filtered && <button type="button" className="link" onClick={() => { setText(''); set({ q: null, level: null, country: null }); }}>Clear</button>}
        </div>
      </div>
      {!data ? <Loading lines={8} /> : data.rows.length === 0 ? <Empty title="Nobody matches">Try a shorter name, or clear the filters.</Empty> : (
        <section className="stack" style={{ gap: 14 }} aria-label={scope ? SCOPE[scope] : 'People'}>
          <div className="scroll" tabIndex={0} role="region" aria-label="Roster, scrolls sideways"><table className="roster" style={{ minWidth: 1080 }}>
            <thead><tr>{head('name', 'Name')}{head('level', 'Level')}{head('unit', 'Org unit')}{head('manager', 'Manager')}{head('city', 'Location')}{rated && <th scope="col">Final What and How</th>}</tr></thead>
            <tbody>{data.rows.map((r) => (
              <tr key={r.id}>
                <th scope="row"><Link className="name" to={`/people/${r.id}`}>{r.name}</Link><ManagerDot directs={r.directs} total={r.total} name={r.name} /><small>{r.job}</small></th>
                <td>{r.level}<small>{WHY[r.sinceWhy] ?? 'Since'} {monthYear(r.since)}</small></td>
                <td>{r.unit}<small>{r.parent}</small></td>
                <td>{r.manager}</td>
                <td>{r.city}<small>{COUNTRY[r.country] ?? r.country}</small></td>
                {rated && <td>{r.ratings?.length ? <div className="stack" style={{ gap: 6 }}>{r.ratings.map((y) => <div key={y.year} className="row" style={{ gap: 6 }}><span className="muted num" style={{ fontSize: 13, width: 36 }}>{y.year}</span><Rate value={y.what} label={`${y.year} What`} /><Rate value={y.how} label="How" /></div>)}</div> : <span className="muted">No final year yet</span>}</td>}
              </tr>))}</tbody>
          </table></div>
          <Foot status><p>{data.total === 1 ? '1 person' : `${data.total.toLocaleString('en-US')} people`}{pages > 1 && `, showing ${((page - 1) * data.size + 1).toLocaleString('en-US')} to ${Math.min(page * data.size, data.total).toLocaleString('en-US')}`}</p><p>A dot marks anyone who leads people. Hover to see how many.</p></Foot>
          {pages > 1 && <nav aria-label="Pages" className="row" style={{ gap: 12 }}><button type="button" className="btn" aria-disabled={page <= 1} onClick={() => page > 1 && set({ page: String(page - 1) })}>Previous</button><button type="button" className="btn" aria-disabled={page >= pages} onClick={() => page < pages && set({ page: String(page + 1) })}>Next</button></nav>}
        </section>
      )}
    </div>
  );
}
