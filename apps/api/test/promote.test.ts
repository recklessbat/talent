import { afterAll, describe, expect, it } from 'vitest';
import type { ApprovePage, CaseFull, CasePage, DirectorsPage, Drafted, Home, PromotePage, SeasonView, SponsorPage } from '../src/contract.ts';
import { kit } from './kit.ts';

const { call, one, id, owner, clock, stop } = await kit('promote');
afterAll(stop);
type Who = Parameters<typeof call>[0];
const slate = async (who: Who, q = '') => (await call<PromotePage>(who, `/api/promote?${q}`)).body;
const caseOf = async (person: number, year = 2027) => (await one<{ id: number }>('select id from promotion_case where person_id = $1 and radar_year = $2', [person, year])).id;
const approve = async (who: Who) => (await call<ApprovePage>(who, '/api/promote/approve')).body;
const decide = (who: Who, unit: number, cases: number[], decision: string | null) => call(who, '/api/promote/decide', { unit, cases, decision });
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const leaderOf = async (name: string) => (await one<{ id: number }>('select l.person_id as id from unit_leader l join org_unit u on u.id = l.unit_id where u.name = $1 limit 1', [name])).id;

describe('the slate', () => {
  it('moves people between levels without losing anyone', async () => {
    for (const y of [2027, 2028]) {
      const p = await slate('david', `scope=organization&year=${y}`);
      expect(sum(p.shape.after)).toBe(sum(p.shape.before));
      expect(p.shape.after[3]! - p.shape.before[3]!).toBe(p.moves[2]!.levels[4]);
    }
    const [now, next] = [await slate('david', 'scope=organization&year=2027'), await slate('david', 'scope=organization&year=2028')];
    expect(next.shape.before).toEqual(now.shape.after); // one January starts where the last one ends
  });
  it('shows HR eligibility reasons to HR alone', async () => {
    const hr = await slate('grace', 'scope=coverage'), lead = await slate('david', 'scope=organization');
    expect(hr.rows.some((r) => r.reason)).toBe(true);
    expect(JSON.stringify(lead)).not.toContain('reason');
    expect(lead.rows.some((r) => r.eligible === false)).toBe(true);
  });
  it('is never visible to the people on it', async () => {
    const k = await caseOf(id.kofi);
    for (const path of [`/api/promote/case/${k}`, `/api/promote/compare?cases=${k}`, `/api/promote/sponsor/${k}`]) expect((await call('kofi', path)).status).toBe(404);
    expect(JSON.stringify((await call<Home>('kofi', '/api/home')).body)).not.toMatch(/nominat|radar/);
  });
});

describe('the radar', () => {
  it('takes people for open years only, once each, and brings back what was there before', async () => {
    expect((await call('david', '/api/promote/nominate', { people: [id.helen], year: 2027 })).status).toBe(409);
    expect((await call('stephen', '/api/promote/nominate', { people: [id.amanda], year: 2028 })).status).toBe(404);
    expect((await slate('david', 'scope=directs&year=2028')).considered.map((c) => [c.name, c.outcome])).toEqual([['Helen Marsh', 'declined'], ['Omar Haddad', 'taken off']]);
    const r = await call<{ cases: number[] }>('david', '/api/promote/nominate', { people: [id.helen], year: 2028 });
    expect(r.status).toBe(200);
    const page = (await call<CasePage>('david', `/api/promote/case/${r.body.cases[0]}`)).body;
    expect([page.form, page.confirmed, page.asked, page.why.length > 0]).toEqual(['draft', 0, 3, true]); // asked again, nothing carried over
    expect((await call('david', '/api/promote/nominate', { people: [id.helen], year: 2029 })).body.says).toBe('Helen Marsh is already on the 2028 radar');
    expect((await call('david', '/api/promote/nominate', { people: [id.priya], year: 2028 })).status).toBe(404);
  });
  it('lets someone be taken off, put back and moved', async () => {
    const k = await caseOf(id.helen, 2028), radar = (b: object) => call<CasePage>('david', `/api/promote/case/${k}/radar`, b);
    expect((await radar({ what: 'off' })).body.outcome).toBe('taken off');
    expect((await radar({ what: 'back' })).body.outcome).toBe('on the radar');
    expect((await radar({ what: 'move', year: 2029 })).body.year).toBe(2029);
    expect((await radar({ what: 'move', year: 2027 })).status).toBe(409);
    expect((await call('david', `/api/promote/case/${await caseOf(id.kofi)}/radar`, { what: 'off' })).status).toBe(409); // that year is in review
  });
  it('drafts from evidence, says it is a sample, and names every source', async () => {
    const d = await call<Drafted>('david', `/api/promote/case/${await caseOf(id.claire, 2028)}/draft?for=why`);
    expect(d.status).toBe(200);
    expect([d.body.sample, d.body.sources.length > 0]).toEqual([true, true]);
  });
});

describe('sponsors', () => {
  it('are senior enough, do not work for the nominee, and answer for themselves', async () => {
    const k = await caseOf(id.claire, 2028), add = (person: number) => call<CasePage>('david', `/api/promote/case/${k}/sponsors`, { person, knows: 'partner' });
    expect((await add(id.amanda)).body).toEqual({ says: 'A sponsor cannot be more junior than the nominee' });
    expect((await add(id.david)).body).toEqual({ says: 'Whoever nominates someone cannot also sponsor them' });
    expect((await add(id.ines)).body.sponsors.map((s) => [s.name, s.answer])).toEqual([['Ines Duarte', 'asked']]);
    expect((await call<Home>('ines', '/api/home')).body.needs.map((n) => n.detail)).toContain('You were asked to sponsor Claire Beaumont.');
    const page = (await call<SponsorPage>('ines', `/api/promote/sponsor/${k}`)).body;
    expect(JSON.stringify(page)).not.toContain('"why"'); // the form is for leaders and HR
    expect((await call('david', `/api/promote/sponsor/${k}`, { answer: 'confirmed', knows: 'partner', strengths: [], development: [] })).status).toBe(404);
    expect((await call('ines', `/api/promote/sponsor/${k}`, { answer: 'confirmed', knows: 'colleague', strengths: [page.terms[0]!.id], development: [] })).status).toBe(200);
    const s = (await call<CasePage>('david', `/api/promote/case/${k}`)).body.sponsors[0]!;
    expect([s.answer, s.knows, s.strengths]).toEqual(['confirmed', 'colleague', [page.terms[0]!.label]]);
    expect((await call<Home>('david', '/api/home')).body.notices.map((n) => n.says)).toContain('Ines Duarte confirmed as a sponsor');
  });
});

describe('comparing', () => {
  it('puts up to four side by side, without pay', async () => {
    const rows = (await slate('david', 'scope=organization')).rows.slice(0, 5), c = (await call<CaseFull[]>('david', `/api/promote/compare?cases=${rows.map((r) => r.case).join(',')}`)).body;
    expect(c).toHaveLength(4);
    expect(c[0]!.sponsors.length).toBeGreaterThan(0);
    expect(JSON.stringify(c)).not.toMatch(/bonus|salary|"base"/);
  });
});

describe('from the leader to HR', () => {
  let sentBack: { case: number; name: string; id: number }, declined: { case: number; id: number };
  it('starts with nobody decided, and waits until everyone is', async () => {
    const p = await approve('david');
    expect(p.rows.length).toBeGreaterThan(8);
    expect(p.rows.every((r) => r.decision === null)).toBe(true);
    expect((await call('david', '/api/promote/approve', { unit: p.unit.id })).body.says).toBe('Everyone needs a decision first');
    expect((await call('priya', '/api/promote/approve', { unit: (await approve('priya')).unit.id })).body.says).toBe('A unit below has not finished yet');
    expect((await decide('priya', p.unit.id, [p.rows[0]!.case], 'approve')).status).toBe(404); // not her unit
    expect((await decide('david', p.unit.id, p.rows.map((r) => r.case), 'approve')).status).toBe(200);
    const plain = p.rows.filter((r) => r.confirmed === 3 && r.by !== 'David Okafor' && r.to !== 'Managing Director');
    sentBack = plain[0]!; declined = plain[1]!;
    await decide('david', p.unit.id, [sentBack.case], 'send back');
    await decide('david', p.unit.id, [declined.case], 'decline');
    expect((await call('david', '/api/promote/approve', { unit: p.unit.id })).status).toBe(200);
    const after = await approve('david');
    expect([after.rows.length, after.done]).toEqual([0, { approve: p.rows.length - 2, 'send back': 1, decline: 1, on: '2026-12-14' }]);
    expect(after.withManagers).toBe(1);
  });
  it('sends one case back to its manager, and only that one returns', async () => {
    const by = (await one<{ id: number }>('select nominated_by as id from promotion_case where id = $1', [sentBack.case])).id;
    expect((await call<Home>(by, '/api/home')).body.notices.some((n) => n.about === sentBack.name && n.says === 'David Okafor sent a promotion form back to you')).toBe(true);
    const c = (await call<CasePage>(by, `/api/promote/case/${sentBack.case}`)).body;
    expect([c.canEdit, c.sentBack]).toEqual([true, true]);
    expect((await call(by, `/api/promote/case/${sentBack.case}`, { why: 'A clearer case.', next: 'A wider role.', submit: true }, 'PUT')).status).toBe(200);
    const back = await approve('david');
    expect(back.rows.map((r) => [r.case, r.decision])).toEqual([[sentBack.case, null]]);
    await decide('david', back.unit.id, [sentBack.case], 'approve');
    expect((await call('david', '/api/promote/approve', { unit: back.unit.id })).status).toBe(200);
  });
  it('keeps the committee waiting until every business has finished, and shows counts without names', async () => {
    const d = (await call<DirectorsPage>('ceo', '/api/promote/directors')).body;
    expect(d.rows.find((r) => r.business === 'Technology')!.waiting).toBeGreaterThan(0);
    expect(JSON.stringify(d)).not.toContain('Ines Duarte');
    expect((await call('ceo', '/api/promote/directors', { act: 'sign' })).body.says).toBe('A business has not finished yet');
    expect((await call('david', '/api/promote/directors')).status).toBe(404);
    for (const who of ['priya', await leaderOf('Technology')] as Who[]) { const p = await approve(who); await decide(who, p.unit.id, p.rows.map((r) => r.case), 'approve'); expect((await call(who, '/api/promote/approve', { unit: p.unit.id })).status).toBe(200); }
    const tech = (await call<DirectorsPage>('ceo', '/api/promote/directors')).body.rows.find((r) => r.business === 'Technology')!;
    expect(tech.waiting).toBe(0);
    // One business goes back. Only its Managing Director moves are decided again.
    expect((await call('ceo', '/api/promote/directors', { act: 'send back', unit: tech.id })).status).toBe(200);
    const head = await leaderOf('Technology'), again = await approve(head);
    expect(new Set(again.rows.map((r) => r.to))).toEqual(new Set(['Managing Director']));
    await decide(head, again.unit.id, again.rows.map((r) => r.case), 'approve');
    await call(head, '/api/promote/approve', { unit: again.unit.id });
    expect((await call('ceo', '/api/promote/directors', { act: 'sign' })).status).toBe(200);
  });
  it('promotes only people who are approved, cleared and have three sponsors, and tells managers only', async () => {
    clock.today = '2026-12-21';
    const sign = async (gate: string) => { const s = (await call<SeasonView>('grace', '/api/seasons/year-end/2026')).body; return call<SeasonView>('grace', '/api/seasons/year-end/2026', { act: 'sign', gate, version: s.version }); };
    // Earlier gates first: ratings close once every leader has signed.
    await owner.query("insert into rating_signoff select u.id, 2026, 'final', l.person_id, '2026-12-18' from org_unit u join lateral (select person_id from unit_leader where unit_id = u.id limit 1) l on true on conflict do nothing");
    await owner.query("insert into rating (person_id, year, round, what, how, rater_id, state) select d.person_id, 2026, 'final', 'Achiever', 'Achiever', d.manager_id, 'open' from directory d where d.manager_id is not null on conflict do nothing");
    for (const g of ['self-evaluations-in', 'ratings-closed', 'promotions-signed']) { const r = await sign(g); expect(r.status, `${g}: ${JSON.stringify(r.body)}`).toBe(200); }
    const outcome = async (k: number) => (await one<{ outcome: string }>('select outcome from promotion_case where id = $1', [k])).outcome;
    expect(await outcome(await caseOf(id.ines))).toBe('promoted');
    expect(await outcome(sentBack.case)).toBe('promoted');
    expect(await outcome(declined.case)).toBe('declined');
    expect(await outcome(await caseOf(id.kofi))).toBe('not promoted'); // two of three sponsors
    expect((await call<Home>('david', '/api/home')).body.notices.some((n) => n.says.startsWith('A promotion'))).toBe(true);
    expect(JSON.stringify((await call<Home>('amanda', '/api/home')).body.notices)).not.toMatch(/promot/i);
  });
});
