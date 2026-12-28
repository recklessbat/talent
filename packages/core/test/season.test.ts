import { describe, expect, it } from 'vitest';
import seasons from '../../../config/seasons.json' with { type: 'json' };
import { advance, blockers, checkSeason, close, dueOn, forCountry, sendBack, sign, start, type SeasonConfig } from '../src/season.ts';

const all = seasons.seasons as SeasonConfig[];
const yearEnd = all.find((s) => s.id === 'year-end')!;
const yes = { 'Everyone has a What and a How': true, 'Every leader has signed off': true, 'Every candidate has a decision': true, 'The operating committee has signed Managing Director numbers': true, 'Every review is submitted': true };
const hr = (gate: string, at: string, facts = yes) => ({ gate, by: 1, roles: ['hr' as const], at, facts });
const upTo = (n: number) => {
  let s = advance(yearEnd, start(yearEnd), 2026, '2026-12-20');
  for (const g of ['upward-closed', 'self-evaluations-in', 'ratings-closed', 'promotions-signed', 'year-locked'].slice(0, n)) s = sign(yearEnd, s, 2026, hr(g, '2026-12-20T10:00:00Z'));
  return s;
};

describe('configuration', () => {
  it('has no mistakes in any season', () => expect(all.flatMap(checkSeason)).toEqual([]));
  it('covers all nine processes, with feedback and check-ins as 2a and 2b', () => {
    expect(seasons.processes).toHaveLength(10);
    for (const p of seasons.processes) expect(all.find((s) => s.id === p.season)?.phases.some((x) => x.id === p.phase), p.name).toBe(true);
  });
  it('catches a mistake before it loads', () => {
    expect(checkSeason({ ...yearEnd, variants: { DE: { off: ['final-ratings'] } } })).toHaveLength(1);
    expect(checkSeason({ ...yearEnd, variants: { DE: { phases: { nope: { due: '01-01' } } } } })).toHaveLength(1);
    const german = (due: string) => checkSeason({ ...yearEnd, variants: { DE: { phases: { 'self-evaluation': { due } } } } });
    expect(german('10-01')).toEqual(['Self-evaluation in DE is due before it opens']);
    for (const wrong of ['13-01', '02-30', '5-1', 'soon']) expect(german(wrong), wrong).toEqual(['Self-evaluation in DE needs a real month and day, such as 03-15']);
  });
});

describe('gates', () => {
  it('walks year end from first gate to last', () => {
    const s = upTo(5);
    expect(s.signed).toHaveLength(5);
    expect(s.phases['conversation']).toBe('waiting');
    expect(advance(yearEnd, s, 2026, '2027-01-16').phases['conversation']).toBe('open');
  });
  it('says what is missing and refuses to sign', () => {
    const s = upTo(2);
    expect(blockers(yearEnd, s, 'ratings-closed', {})).toEqual(['Everyone has a What and a How', 'Every leader has signed off']);
    expect(() => sign(yearEnd, s, 2026, hr('ratings-closed', '2026-12-20T10:00:00Z', {} as typeof yes))).toThrow('Everyone has a What and a How');
  });
  it('refuses the wrong role, a second signature and a gate out of order', () => {
    const s = upTo(2);
    expect(() => sign(yearEnd, s, 2026, { ...hr('ratings-closed', '2026-12-20T10:00:00Z'), roles: ['manager'] })).toThrow('signed by hr');
    expect(() => sign(yearEnd, s, 2026, hr('upward-closed', '2026-12-20T10:00:00Z'))).toThrow('Already signed');
    expect(() => sign(yearEnd, s, 2026, hr('year-locked', '2026-12-20T10:00:00Z'))).toThrow('Final ratings has not finished');
  });
  it('lets work overlap without letting a later gate jump the queue', () => {
    const s = advance(yearEnd, start(yearEnd), 2026, '2026-11-20');
    expect(s.phases['self-evaluation']).toBe('waiting'); // its gate before is unsigned, and it may not overlap
    expect(s.phases['final-ratings']).toBe('open');
    expect(blockers(yearEnd, s, 'ratings-closed', yes)).toContain('Self-evaluation has not finished');
  });
});

describe('send back', () => {
  it('takes one step to any finished phase and voids what came after', () => {
    const s = sendBack(yearEnd, upTo(4), { to: 'final-ratings', by: 9, at: '2026-12-21T09:00:00Z' });
    expect(s.phases['final-ratings']).toBe('open');
    expect(s.phases['promotion-review']).toBe('waiting');
    expect(s.signed.map((x) => x.gate)).toEqual(['upward-closed', 'self-evaluations-in']);
    expect(s.sentBack).toHaveLength(1);
    expect(sign(yearEnd, s, 2026, hr('ratings-closed', '2026-12-22T09:00:00Z')).phases['promotion-review']).toBe('open');
  });
  it('holds everything after it, even phases that may overlap and are past their date', () => {
    const s = advance(yearEnd, sendBack(yearEnd, upTo(4), { to: 'final-ratings', by: 9, at: '2026-12-21T09:00:00Z' }), 2026, '2026-12-28');
    expect([s.phases['final-ratings'], s.phases['promotion-review'], s.phases['review-writing']]).toEqual(['open', 'waiting', 'waiting']);
    const again = sign(yearEnd, s, 2026, hr('ratings-closed', '2026-12-28T09:00:00Z'));
    expect([again.phases['promotion-review'], again.phases['review-writing']]).toEqual(['open', 'open']);
  });
  it('will not reopen something that never finished', () => expect(() => sendBack(yearEnd, upTo(1), { to: 'review-writing', by: 9, at: '2026-12-21' })).toThrow());
});

describe('closing', () => {
  const done = () => advance(yearEnd, upTo(5), 2026, '2027-02-20');
  it('needs every phase finished and an exact yes', () => {
    expect(() => close(yearEnd, upTo(4), 'year-end')).toThrow('Still to finish');
    expect(() => close(yearEnd, advance(yearEnd, done(), 2026, '2027-02-20'), 'yes')).toThrow('not confirmed');
  });
  it('locks, releases and hands over, once', () => {
    const opened = advance(yearEnd, upTo(5), 2026, '2027-01-20');
    const r = close(yearEnd, advance(yearEnd, opened, 2026, '2027-02-20'), 'year-end');
    expect(r.effects).toEqual(['lock-ratings-and-reviews', 'release-readouts', 'send-to-compensation']);
    expect(() => close(yearEnd, r.state, 'year-end')).toThrow('already closed');
    expect(advance(yearEnd, r.state, 2026, '2027-06-01')).toEqual(r.state);
  });
});

describe('countries and campaigns', () => {
  it('uses the local date where there is one, and the usual one elsewhere', () => {
    const due = (c: string | null) => dueOn(forCountry(yearEnd, c).phases.find((p) => p.id === 'review-writing')!, 2026);
    expect([due('DE'), due('US'), due(null)]).toEqual(['2027-01-31', '2027-01-15', '2027-01-15']);
  });
  it('keeps feedback open all year with nothing to sign', () => {
    const f = all.find((s) => s.id === 'feedback')!;
    expect(advance(f, start(f), 2026, '2026-07-04').phases['feedback']).toBe('open');
  });
});
