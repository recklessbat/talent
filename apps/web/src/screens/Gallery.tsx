import { useState, type ReactNode } from 'react';
import { RATINGS, type RatingValue } from '@talent/core';
import { Problem, useTitle } from '../api.ts';
import { accent, Chain, CompareHead, Decide, Draft, Empty, EvidenceCard, Flow, Foot, Loading, ManagerDot, Nudge, Popup, Rate, SeenBy, Spread, Suggestion, Thread, Trouble, UpwardBars } from '../parts.tsx';

const Item = ({ name, children }: { name: string; children: ReactNode }) => <section className="stack" style={{ gap: 18 }}><h2>{name}</h2>{children}</section>;
const src = [{ what: 'feedback from Kofi Mensah, 8 October' }];

/** Every shared component in every state. Look here before building a new one. */
export function Gallery() {
  useTitle('Gallery');
  const [pop, setPop] = useState(false);
  const [rate, setRate] = useState<RatingValue | null>('Achiever');
  const [decision, setDecision] = useState<'Approve' | 'Send back' | 'Decline' | null>(null);
  const [note, setNote] = useState('');
  return (
    <div className="stack" style={{ gap: 28, paddingTop: 44 }}><h1>Gallery</h1><p className="muted">Every shared component, in every state.</p>
      <div className="dash" style={{ gap: '56px 64px', marginTop: 20 }}>
        <Item name="Ratings"><div className="row" style={{ gap: 10 }}>{RATINGS.map((r) => <Rate key={r} value={r} />)}</div><Decide label="What" options={RATINGS} value={rate} onChange={setRate} /><Decide label="Decision" options={['Approve', 'Send back', 'Decline'] as const} value={decision} onChange={setDecision} /></Item>
        <Item name="Spread"><Spread label="What" counts={{ Standout: 40, Achiever: 189, 'Needs Improvement': 11 }} target={{ Standout: 15, Achiever: 80, 'Needs Improvement': 5 }} /><Spread label="How" counts={{ Standout: 0, Achiever: 8, 'Needs Improvement': 0 }} /></Item>
        <Item name="Upward scores"><UpwardBars years={[{ year: 2026, shown: true, answered: 7, asked: 9, scores: [{ area: 'Direction', average: 4.3 }, { area: 'Coaching', average: null }] }, { year: 2025, shown: true, answered: 8, asked: 9, scores: [{ area: 'Direction', average: 4.1 }, { area: 'Coaching', average: 3.6 }] }, { year: 2024, shown: false, answered: null, asked: null, scores: [] }]} /></Item>
        <Item name="Leads people"><p><b>Helen Marsh</b><ManagerDot name="Helen Marsh" directs={11} total={84} /></p><Foot>Hover or focus the dot</Foot></Item>
        <Item name="AI draft"><Draft title="What" text="Cut client onboarding from nine days to five, and held it there for six weeks." sources={[{ what: 'one goal' }, { what: 'two check-ins' }]} /></Item>
        <Item name="AI cards"><EvidenceCard says="A client asked for Amanda by name on the next project." sources={src} /><Suggestion says="Add the client’s request to How." sources={src} onUse={() => setNote('Added')} onDismiss={() => setNote('Dismissed')} /><Nudge asks="Four pieces of feedback describe standout work. Does Achiever still fit?" sources={[{ what: 'four pieces of feedback' }]} onKeep={() => setNote('Kept')} /><EvidenceCard says="This card has no source, so you should never see it." sources={[]} /><p role="status" className="muted">{note}</p></Item>
        <Item name="Focus areas"><Thread term="Influence" status="closed" opened={2025} closed={2026} reopened={null} /><Thread term="Delegation" status="open" opened={2025} closed={null} reopened={null} /><Thread term="Coaching" status="reopened" opened={2023} closed={2024} reopened={2026} /></Item>
        <Item name="Timeline"><Flow items={[{ key: 'a', when: 'January 2024', what: 'Promoted to Vice President', detail: 'Client Onboarding' }, { key: 'b', when: 'July 2017', what: 'Joined the firm', detail: 'Analyst, New York' }]} /></Item>
        <Item name="Who will read this"><SeenBy>Amanda and her manager will read this.</SeenBy></Item>
        <Item name="Compare"><CompareHead names={['Kofi Mensah', 'Stephen Cole']} exit="Back to the slate" onExit={() => {}} /></Item>
        <Item name="Sign-off chain"><Chain steps={[{ key: '1', name: 'David Okafor', detail: 'Leader', state: 'done' }, { key: '2', name: 'Priya Raman', detail: 'Leader above', state: 'open' }, { key: '3', name: 'Operating committee', detail: 'Managing Director numbers', state: 'waiting' }]} /></Item>
        <Item name="Buttons and pop-up"><div className="row" style={{ gap: 14 }}><button type="button" className="btn solid" onClick={() => setPop(true)}>Submit review</button><button type="button" className="btn">Go to approvals</button><button type="button" className="btn" aria-disabled="true">Not yet</button><button type="button" className="link">Not now</button></div><Foot>Solid commits something. Outlined goes somewhere.</Foot><Popup open={pop} onClose={() => setPop(false)} title="Submit this review"><p>It goes to the leader above you. You can change it until HR locks the year.</p><div className="row" style={{ gap: 16 }}><button type="button" className="btn solid" onClick={() => setPop(false)}>Submit</button><button type="button" className="link" onClick={() => setPop(false)}>Not now</button></div></Popup></Item>
        <Item name="Season colors"><div className="stack" style={{ gap: 12 }}>{([['Goals', '#8A5A00'], ['Feedback', '#7A3E8E'], ['Promote', '#1F4FA3'], ['Year end', '#0E6B63']] as const).map(([n, c]) => <div key={n} className="tabs" style={accent(c)}><button type="button" aria-pressed="true">{n}</button></div>)}</div></Item>
        <Item name="Loading"><Loading lines={3} /></Item>
        <Item name="Empty"><Empty title="Nobody matches">Try a shorter name, or clear the filters.</Empty></Item>
        <Item name="Not available"><Trouble problem={new Problem(404, '')} again={() => {}} /></Item>
        <Item name="Did not load"><Trouble problem={new Problem(500, 'The server did not answer. Try again in a moment.')} again={() => {}} /></Item>
      </div>
    </div>
  );
}
