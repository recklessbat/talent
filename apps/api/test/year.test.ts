import { afterAll, describe, expect, it } from 'vitest';
import type { ApprovePage, CalibratePage, EvaluateHome, Home, PromotePage, Readout, SeasonView, Shell, SignPage } from '../src/contract.ts';
import { kit } from './kit.ts';

const { call, one, id, owner, clock, stop } = await kit('year');
afterAll(stop);
type Who = Parameters<typeof call>[0];
const COUNTRIES = ['', '/DE', '/FR'];
const season = async (name: string, year: number, country = '') => (await call<SeasonView>('grace', `/api/seasons/${name}/${year}${country}`)).body;
const sign = async (name: string, year: number, gate: string, country = '') => call<SeasonView>('grace', `/api/seasons/${name}/${year}${country}`, { act: 'sign', gate, version: (await season(name, year, country)).version });
const must = async (name: string, year: number, gate: string) => { for (const c of COUNTRIES) { const s = await season(name, year, c); if (!s.id) continue; const r = await sign(name, year, gate, c); expect(r.status, `${gate}${c}: ${JSON.stringify(r.body)}`).toBe(200); } };

/** One year from open ratings to a new one, by the people who would do it. Only bulk writing by thousands of managers is filled in directly. */
describe('a whole year', () => {
  let head: number;
  it('ratings: four leaders sign from the bottom up, then HR closes them', async () => {
    head = (await one<{ id: number }>("select l.person_id as id from unit_leader l join org_unit u on u.id = l.unit_id where u.name = 'Technology'")).id;
    expect((await sign('year-end', 2026, 'ratings-closed')).status).toBe(409);
    for (const who of ['david', 'priya', head, 'ceo'] as Who[]) { const p = (await call<SignPage>(who, '/api/calibrate/sign')).body; const r = await call(who, '/api/calibrate/sign', { unit: p.unit.id }); expect(r.status, JSON.stringify(r.body)).toBe(200); }
    clock.today = '2026-12-18';
    await must('year-end', 2026, 'self-evaluations-in');
    await must('year-end', 2026, 'ratings-closed');
    expect((await call<CalibratePage>('david', '/api/calibrate?scope=organization')).body.open).toBe(false);
    expect((await call('priya', '/api/calibrate/rate', { people: [id.amanda], what: 'Achiever' })).status).not.toBe(200);
    expect(await one("select count(*)::int as n from rating where year = 2026 and round = 'final' and state <> 'closed'")).toEqual({ n: 0 });
  });
  it('promotions: three leaders, the operating committee, then HR, even when it runs past New Year', async () => {
    clock.today = '2027-01-04';
    const late = (await call<PromotePage>('david', '/api/promote?scope=organization')).body;
    expect([late.year, late.years[0]!.state, late.rows.length > 10]).toEqual([2027, 'In review', true]);
    for (const who of ['david', 'priya', head] as Who[]) { const p = (await call<ApprovePage>(who, '/api/promote/approve')).body; await call(who, '/api/promote/decide', { unit: p.unit.id, cases: p.rows.map((r) => r.case), decision: 'approve' }); expect((await call(who, '/api/promote/approve', { unit: p.unit.id })).status).toBe(200); }
    expect((await sign('year-end', 2026, 'promotions-signed')).status).toBe(409); // the committee has not signed
    expect((await call('ceo', '/api/promote/directors', { act: 'sign' })).status).toBe(200);
    await must('year-end', 2026, 'promotions-signed');
    expect(await one("select count(*)::int as n from promotion_case where radar_year = 2027 and outcome = 'on the radar'")).toEqual({ n: 0 });
    expect((await one<{ n: number }>("select count(*)::int as n from promotion_case where radar_year = 2027 and outcome = 'promoted'")).n).toBeGreaterThan(100);
  });
  it('reviews: everyone needs one before HR can lock, and nothing changes after', async () => {
    expect((await sign('year-end', 2026, 'year-locked')).status).toBe(409);
    await call('david', `/api/evaluate/review/${id.amanda}`, { what: 'Delivered.', how: 'With care.', submit: true }, 'PUT');
    await owner.query("insert into review (person_id, year, kind, author_id, what_text, how_text, submitted_on) select d.person_id, 2026, 'manager', d.manager_id, 'Delivered.', 'With care.', '2027-01-12' from directory d where d.manager_id is not null on conflict (person_id, year, kind) do update set submitted_on = '2027-01-12' where review.submitted_on is null");
    clock.today = '2027-01-14';
    await must('year-end', 2026, 'year-locked');
    expect(await one("select count(*)::int as n from rating where year = 2026 and round = 'final' and state <> 'locked'")).toEqual({ n: 0 });
    expect((await call('david', `/api/evaluate/review/${id.amanda}/rate`, { what: 'Achiever' })).status).not.toBe(200);
  });
  it('conversations: the readout opens one person at a time', async () => {
    clock.today = '2027-01-19';
    expect((await call<Shell>('david', '/api/shell')).body.lenses.find((l) => l.name === 'Evaluate')?.path).toBe('/evaluate');
    expect((await call<Home>('david', '/api/home')).body.needs.map((n) => n.detail)).toContain('8 people are waiting to talk with you.');
    expect((await call('david', `/api/evaluate/review/${id.amanda}/talked`, {}, 'POST')).status).toBe(200);
    expect((await call<Readout>('amanda', '/api/evaluate/readout')).body.year).toBe(2026);
    expect((await call<Readout>('mei', '/api/evaluate/readout')).body.year).toBe(2025);
    expect((await call<EvaluateHome>('david', '/api/evaluate?scope=directs')).body.sum.talked).toBe(1);
  });
  it('the next year: first ratings are set at mid-year, and final ratings start from them', async () => {
    clock.today = '2027-05-04';
    expect((await call<Shell>('david', '/api/shell')).body.lenses.find((l) => l.name === 'Calibrate')?.state).toBe('open');
    const p = (await call<CalibratePage>('david', '/api/calibrate?scope=directs')).body;
    expect([p.round, p.year, p.open, p.unrated]).toEqual(['mid', 2027, true, 8]);
    const all = p.rows.map((r) => r.id);
    expect((await call('david', '/api/calibrate/rate', { people: all, what: 'Achiever', how: 'Achiever' })).status).toBe(200);
    expect((await call('david', '/api/calibrate/rate', { people: [id.amanda], what: 'Standout' })).status).toBe(200);
    expect((await sign('mid-year', 2027, 'mid-closed')).status).toBe(409); // most of the firm is still unrated
    await owner.query("insert into rating (person_id, year, round, what, how, rater_id, state) select d.person_id, 2027, 'mid', 'Achiever', 'Achiever', d.manager_id, 'open' from directory d where d.manager_id is not null on conflict do nothing");
    await must('mid-year', 2027, 'mid-closed');
    expect(await one("select what, how, state from rating where person_id = $1 and year = 2027 and round = 'final'", [id.amanda])).toEqual({ what: 'Standout', how: 'Achiever', state: 'open' });
    clock.today = '2027-11-20';
    const f = (await call<CalibratePage>('david', '/api/calibrate?scope=directs')).body;
    expect([f.round, f.year, f.open, f.unrated]).toEqual(['final', 2027, true, 0]);
  });
});
