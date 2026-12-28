import { Link } from 'react-router';
import type { Home, Shell } from '@talent/api/contract';
import { longDate, send, shortDate, soon, useAct, useGet, useTitle } from '../api.ts';
import { Foot, Loading, Trouble } from '../parts.tsx';

export function HomeScreen({ shell }: { shell: Shell }) {
  const { data, problem, reload } = useGet<Home>('/api/home');
  useTitle('Home');
  const { act } = useAct();
  return (
    <div className="stack" style={{ gap: 48, paddingTop: 44 }}>
      <div><h1>{data?.headline ?? 'One moment'}</h1><p className="muted" style={{ marginTop: 8 }}>{longDate(shell.today)}</p></div>
      {problem ? <Trouble problem={problem} again={reload} /> : !data ? <Loading lines={4} /> : (data.needs.length > 0 || data.notices.length > 0) && (
        <div className={data.notices.length ? 'home' : ''}>
          <section aria-label="What needs you" style={{ borderTop: '1px solid var(--ink)' }}>{data.needs.map((n) => (
            <div key={n.title} className="need"><div><h2 style={{ font: '600 17px var(--sans)' }}>{n.title}</h2><p className="muted">{n.detail}</p></div>
              <div className="row" style={{ gap: 24 }}>{n.due && <span className="muted">{shortDate(n.due)}</span>}{n.path ? <Link className="btn" to={n.path}>{n.action}</Link> : <span className="muted">{n.action}</span>}</div></div>))}
          </section>
          {data.notices.length > 0 && <section className="card quiet"><div className="row" style={{ justifyContent: 'space-between', gap: 16 }}><h2>What changed</h2><button type="button" className="link muted" onClick={() => act(async () => { await send('/api/home/read'); reload(); })}>Clear</button></div>{data.notices.map((n) => <p key={n.id}>{n.says}{n.about && <><br /><span className="muted">About {n.about}</span></>}</p>)}</section>}
        </div>
      )}
      <Year shell={shell} />
    </div>
  );
}

function Year({ shell }: { shell: Shell }) {
  const y = Number(shell.today.slice(0, 4));
  const from = Date.UTC(y, 0, 1), all = Date.UTC(y + 1, 0, 1) - from;
  const x = (d: string) => Math.max(0, Math.min(100, ((Date.parse(`${d}T00:00:00Z`) - from) / all) * 100));
  const move = (d: string, by: number) => `${Number(d.slice(0, 4)) + by}${d.slice(4)}`;
  return (
    <section className="stack" style={{ gap: 14 }}><h2>Your talent year</h2>
      <div className="scroll" tabIndex={0} role="region" aria-label="Your talent year"><div className="cal">
        <div className="line" style={{ border: 0, minHeight: 32, fontSize: 13 }} aria-hidden="true"><span /><div style={{ display: 'grid', gridTemplateColumns: 'repeat(12, 1fr)' }}>{['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].map((m, i) => <span key={m} className="muted" style={i + 1 === Number(shell.today.slice(5, 7)) ? { color: 'var(--ink)', fontWeight: 600 } : {}}>{m}</span>)}</div><span /></div>
        {shell.year.map((p) => {
          const by = y - p.year, a = x(move(p.opens, by)), b = x(move(p.due, by)), open = p.status === 'open';
          return <div key={p.number} className="line"><span style={{ fontWeight: open ? 600 : 400 }}>{p.name}</span><div className="track"><span className={open ? 'open' : ''} style={{ left: `${a}%`, width: `${Math.max(1, b - a)}%` }} /><i className="now" style={{ left: `${x(shell.today)}%` }} /></div><span style={{ textAlign: 'right', fontSize: 14, color: open ? 'var(--teal)' : 'var(--muted)', fontWeight: open ? 600 : 400 }}>{open ? (p.opens.slice(5) === '01-01' ? 'Always open' : `Due ${shortDate(p.due)}`) : p.status === 'later' ? `Opens ${shortDate(p.opens)}` : soon(p.next, shell.today) ? `Opens ${shortDate(p.next!)}` : 'Done'}</span></div>;
        })}
      </div></div>
      <Foot>The dashed line is today</Foot>
    </section>
  );
}
