import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, Route, Routes, useLocation } from 'react-router';
import type { Persona, Shell } from '@talent/api/contract';
import { shortDate, soon, useGet } from './api.ts';
import { Explore } from './screens/Explore.tsx';
import { Calibrate, CalibrateSign } from './screens/Calibrate.tsx';
import { Evaluate, ReadoutPage, Review, SelfEvaluation } from './screens/Evaluate.tsx';
import { FeedbackAsk, FeedbackGive, FeedbackMine, FeedbackTeam, FeedbackUpward, NotesPage } from './screens/Feedback.tsx';
import { Promote } from './screens/Promote.tsx';
import { PromoteApprove, PromoteDirectors } from './screens/PromoteApprove.tsx';
import { PromoteCase, SponsorForm } from './screens/PromoteCase.tsx';
import { Gallery } from './screens/Gallery.tsx';
import { GoalsMine, GoalsNext, GoalsTeam, GoalsTeams } from './screens/Goals.tsx';
import { HomeScreen } from './screens/Home.tsx';
import { Person } from './screens/Person.tsx';
import { EditSeason, SeasonScreen, Seasons } from './screens/Seasons.tsx';
import { Empty, Loading, Trouble } from './parts.tsx';

function Menu({ label, children }: { label: string; children: ReactNode }) {
  const [open, set] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!ref.current?.contains(e.target as Node)) set(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { set(false); ref.current?.querySelector('button')?.focus(); } };
    document.addEventListener('pointerdown', away); document.addEventListener('focusin', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('focusin', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  return <div className="menu" ref={ref}><button type="button" aria-expanded={open} onClick={() => set(!open)}>{label}<svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M2 4l4 4 4-4" /></svg></button>{open && <div onClick={() => set(false)}>{children}</div>}</div>;
}

export function App() {
  const { data: shell, problem, reload } = useGet<Shell>('/api/shell');
  const people = useGet<Persona[]>('/api/personas');
  const at = useLocation().pathname;
  useEffect(() => { window.scrollTo(0, 0); }, [at]);
  if (problem) return <main className="page"><Trouble problem={problem} again={reload} /></main>;
  if (!shell) return <main className="page"><Loading /></main>;
  const become = (no: string) => { document.cookie = `person=${no}; path=/; samesite=strict`; location.href = '/'; };
  return (
    <>
      <a className="skip" href="#main">Skip to the page</a>
      <header className="top"><div><div className="in">
        <Link className="brand" to="/">Talent</Link>
        <nav aria-label="Main" style={{ flex: '1 1 auto' }}><ul className="lenses">{shell.lenses.map((l) => {
          const here = l.path === '/' ? at === '/' : l.path !== null && at.startsWith(l.path);
          const dot = l.state === 'open' && <><span className="on" aria-hidden="true" /><span className="sr">, open now</span></>;
          if (l.path) return <li key={l.name}><Link className={`lens ${l.state === 'later' ? 'later' : ''}`} to={l.path} aria-current={here ? 'page' : undefined}>{l.name}{dot}</Link></li>;
          return <li key={l.name}><span className={`lens ${l.state}`} title={l.state === 'later' && l.opens ? `Opens in ${l.opens}` : 'Being built'}>{l.name}{dot}<span className="sr">{l.state === 'later' && l.opens ? `, opens in ${l.opens}` : ', being built'}</span></span></li>;
        })}</ul></nav>
        <Menu label="Talent year"><ul className="drop">{shell.year.map((y) => { const lens = shell.lenses.find((l) => l.name === y.lens)?.path, path = lens && y.name === 'Self-evaluations' ? '/evaluate/self' : lens, row = <><span><span style={{ fontWeight: 500 }}>{y.name}</span><br /><span className="muted" style={{ fontSize: 13 }}>{y.lens}</span></span><span className="muted" style={{ fontSize: 13, textAlign: 'right', color: y.status === 'open' ? 'var(--teal)' : undefined }}>{y.status === 'open' ? `Until ${shortDate(y.due)}` : y.status === 'later' ? `Opens ${shortDate(y.opens)}` : soon(y.next, shell.today) ? `Opens ${shortDate(y.next!)}` : 'Done'}</span></>; return <li key={y.number}>{path ? <Link to={path}>{row}</Link> : <div>{row}</div>}</li>; })}</ul></Menu>
        <Menu label={shell.me.name}><ul className="drop"><li><p className="muted" style={{ fontSize: 13, display: 'block' }}>See it as</p></li>{people.data?.filter((p) => p.no !== shell.me.no).map((p) => <li key={p.no}><button type="button" onClick={() => become(p.no)}><span><span style={{ fontWeight: 500 }}>{p.name}</span><br /><span className="muted" style={{ fontSize: 13 }}>{p.says}</span></span></button></li>)}</ul></Menu>
      </div></div></header>
      <main id="main" className="page" tabIndex={-1} style={{ outline: 'none' }}>
        <Routes>
          <Route path="/" element={<HomeScreen shell={shell} />} />
          <Route path="/explore" element={<Explore />} />
          <Route path="/goals" element={<GoalsMine />} />
          <Route path="/goals/team" element={<GoalsTeam />} />
          <Route path="/goals/next" element={<GoalsNext />} />
          <Route path="/goals/teams" element={<GoalsTeams />} />
          <Route path="/calibrate" element={<Calibrate />} />
          <Route path="/calibrate/sign" element={<CalibrateSign />} />
          <Route path="/promote" element={<Promote />} />
          <Route path="/promote/approve" element={<PromoteApprove />} />
          <Route path="/promote/directors" element={<PromoteDirectors />} />
          <Route path="/promote/case/:id" element={<PromoteCase />} />
          <Route path="/promote/sponsor/:id" element={<SponsorForm />} />
          <Route path="/evaluate" element={<Evaluate />} />
          <Route path="/evaluate/self" element={<SelfEvaluation />} />
          <Route path="/evaluate/readout" element={<ReadoutPage />} />
          <Route path="/evaluate/:id" element={<Review />} />
          <Route path="/feedback" element={<FeedbackMine />} />
          <Route path="/feedback/give" element={<FeedbackGive />} />
          <Route path="/feedback/ask" element={<FeedbackAsk />} />
          <Route path="/feedback/team" element={<FeedbackTeam />} />
          <Route path="/feedback/upward" element={<FeedbackUpward />} />
          <Route path="/notes" element={<NotesPage />} />
          <Route path="/people/:id" element={<Person />} />
          <Route path="/seasons" element={<Seasons shell={shell} />} />
          <Route path="/seasons/:id/edit" element={<EditSeason />} />
          <Route path="/seasons/:id/:year/:country?" element={<SeasonScreen />} />
          <Route path="/gallery" element={<Gallery />} />
          <Route path="*" element={<Empty title="There is nothing here">Try the menu above.</Empty>} />
        </Routes>
      </main>
    </>
  );
}
