import { afterAll, describe, expect, it } from 'vitest';
import type { CalibratePage, Counts, Home, SignPage } from '../src/contract.ts';
import { kit } from './kit.ts';

const { call, one, id, owner, stop } = await kit('calibrate');
afterAll(stop);
type Who = Parameters<typeof call>[0];
const page = async (who: Who, q = '') => (await call<CalibratePage>(who, `/api/calibrate?${q}`)).body;
const sign = async (who: Who, q = '') => (await call<SignPage>(who, `/api/calibrate/sign?${q}`)).body;
const rate = (who: Who, people: number[], more: object) => call(who, '/api/calibrate/rate', { people, ...more });
const sum = (c: Counts) => c.Standout + c.Achiever + c['Needs Improvement'];
const row = async (who: Who, q: string) => (await page(who, `scope=organization&q=${q}`)).rows[0]!;

describe('the spread', () => {
  it('always adds up to the people in it, however it is cut', async () => {
    for (const [who, scope] of [['david', 'directs'], ['david', 'organization'], ['priya', 'organization'], ['ceo', 'organization'], ['grace', 'coverage']] as const) for (const by of ['level', 'city', 'country']) {
      const p = await page(who, `scope=${scope}&by=${by}`);
      expect([sum(p.what) + (p.unrated ? p.unrated : 0), p.groups.reduce((n, g) => n + sum(g.what), 0), p.groups.reduce((n, g) => n + sum(g.how), 0)], `${who} ${scope} ${by}`).toEqual([p.total, sum(p.what), sum(p.how)]);
    }
  });
  it('shows the target for larger groups only', async () => {
    expect((await page('david', 'scope=directs')).target).toBeNull();
    expect((await page('david', 'scope=organization')).target).toEqual({ Standout: 15, Achiever: 80, 'Needs Improvement': 5 });
  });
  it('is not for people who lead nobody', async () => expect((await call('amanda', '/api/calibrate')).status).toBe(404));
});

describe('changing a rating', () => {
  it('saves at once, moves the spread and shows where it was', async () => {
    const before = await page('david', 'scope=organization');
    const amanda = await row('david', 'Amanda Reyes');
    expect((await rate('david', [id.amanda], { what: 'Needs Improvement', was: { what: amanda.what, how: amanda.how } })).status).toBe(200);
    const after = await page('david', 'scope=organization');
    expect(after.what['Needs Improvement']).toBe(before.what['Needs Improvement'] + 1);
    expect(after.changed).toBe(before.changed + 1);
    expect((await row('david', 'Amanda Reyes')).was).toEqual({ what: amanda.what, how: amanda.how });
    expect(await one("select count(*)::int as n from audit_event where action = 'rating.update' and actor_id = $1 and subject_id = $2", [id.david, id.amanda])).toEqual({ n: 1 });
  });
  it('tells the second of two people that the first got there', async () => {
    const m = await row('david', 'Mei Tanaka'), was = { what: m.what, how: m.how };
    expect((await rate('priya', [id.mei], { how: m.how === 'Standout' ? 'Achiever' : 'Standout', was })).status).toBe(200);
    const late = await rate('david', [id.mei], { how: 'Needs Improvement', was });
    expect([late.status, late.body.says]).toEqual([409, 'Someone else just changed Mei Tanaka. This is the latest.']);
  });
  it('changes many at once, and all or none', async () => {
    const two = (await page('david', 'scope=directs')).rows.map((r) => r.id);
    expect((await rate('david', [...two, id.priya], { how: 'Needs Improvement' })).status).toBe(404);
    expect((await rate('david', two, { how: 'Needs Improvement' })).status).toBe(200);
    expect((await page('david', 'scope=directs')).how['Needs Improvement']).toBe(two.length);
  });
  it('can be put back, without undoing anyone else', async () => {
    const mei = await row('david', 'Mei Tanaka');
    expect((await call('priya', '/api/calibrate/undo', {}, 'POST')).body).toEqual({ back: 0 }); // David changed Mei after her
    await call('david', '/api/calibrate/undo', {}, 'POST');
    const now = await page('david', 'scope=organization&only=changed');
    expect(now.rows.map((r) => r.name)).not.toContain('Amanda Reyes');
    expect((await row('david', 'Mei Tanaka')).how).not.toBe(mei.how); // back to what Priya set
  });
  it('is for people who lead them. HR reads, and AI and everyone else cannot', async () => {
    expect((await rate('grace', [id.amanda], { what: 'Standout' })).status).toBe(404);
    expect((await rate('david', [id.david], { what: 'Standout' })).status).toBe(404);
    expect((await rate('stephen', [id.amanda], { what: 'Standout' })).status).toBe(404);
    expect((await page('grace', 'scope=coverage')).rows.every((r) => !r.can)).toBe(true);
  });
});

describe('evidence checks', () => {
  it('point both ways, always with the records behind them, and never in Germany', async () => {
    const p = await page('priya', 'scope=organization&only=look');
    expect(p.look!.people).toBeGreaterThan(0);
    const looks = p.rows.flatMap((r) => r.look);
    expect(looks.every((l) => l.sources.length > 0)).toBe(true);
    expect(p.rows.every((r) => r.country !== 'DE')).toBe(true);
    // Nothing shared only with a manager is used, because AI never reads it.
    const hidden = (await owner.query("select p.name || ' picked ' || l.label as s from feedback f join person p on p.id = f.giver_id join feedback_term t on t.feedback_id = f.id join list_term l on l.id = t.term_id where f.subject_id = any ($1) and f.visibility = 'manager' and f.given_on >= '2026-01-01' and not exists (select 1 from feedback g join feedback_term u on u.feedback_id = g.id where g.giver_id = f.giver_id and g.subject_id = f.subject_id and u.term_id = t.term_id and g.visibility = 'both')", [p.rows.map((r) => r.id)])).rows.map((r) => r.s);
    expect(looks.flatMap((l) => l.sources).filter((s) => hidden.includes(s))).toEqual([]);
  });
  it('go away once someone keeps the rating', async () => {
    const first = (await page('priya', 'scope=organization&only=look')).rows[0]!, { aspect } = first.look[0]!;
    expect((await call('priya', '/api/calibrate/keep', { person: first.id, aspect })).status).toBe(200);
    expect((await page('priya', `scope=organization&q=${encodeURIComponent(first.name)}`)).rows[0]!.look.map((l) => l.aspect)).not.toContain(aspect);
  });
});

describe('signing off', () => {
  it('goes from the bottom up, and holds ratings still for everyone below', async () => {
    const kofi = (await page('ines', 'scope=organization&q=Kofi')).rows[0]!;
    expect(kofi.can).toBe(false); // Ines has signed
    expect((await rate('ines', [id.kofi], { what: 'Standout' })).body.says).toBe('Ratings for Kofi Mensah are signed off');
    expect((await rate('david', [id.kofi], { what: 'Standout' })).status).toBe(200); // the leader above still can

    expect((await sign('priya')).waits).toBe('Waiting for David Okafor to sign first');
    expect((await call('priya', '/api/calibrate/sign', { unit: (await sign('priya')).unit.id })).status).toBe(409);
    const d = await sign('david');
    expect(d.waits).toBeNull();
    expect(d.changes[0]).toMatchObject({ name: 'Kofi Mensah', by: 'David Okafor' });
    expect([sum(d.before.what), sum(d.after.what)]).toEqual([d.total, d.total]);
    expect(d.chain.map((c) => c.state)).toEqual(['open', 'waiting', 'waiting', 'waiting', 'waiting']);
    expect((await call('priya', '/api/calibrate/sign', { unit: d.unit.id })).status).toBe(404); // only its own leader
    expect((await call('david', '/api/calibrate/sign', { unit: d.unit.id })).status).toBe(200);

    expect((await rate('david', [id.amanda], { what: 'Standout' })).status).toBe(409);
    expect((await row('priya', 'Amanda Reyes')).can).toBe(true);
    expect((await sign('priya')).waits).toBeNull();
    expect((await call<Home>('priya', '/api/home')).body.needs.map((n) => n.detail)).toContain('Client Technology is ready for you to sign off.');
  });
  it('can be sent back, and reopens that unit alone', async () => {
    const p = await sign('priya'), davids = p.below.find((b) => b.leader === 'David Okafor')!;
    expect(davids.canSendBack).toBe(true);
    const signed = async () => (await one<{ n: number }>("select count(*)::int as n from rating_signoff where year = 2026 and round = 'final'")).n;
    const before = await signed();
    expect((await call('helen', '/api/calibrate/reopen', { unit: davids.id })).status).toBe(404);
    expect((await call('priya', '/api/calibrate/reopen', { unit: davids.id })).status).toBe(200);
    expect(await signed()).toBe(before - 1);
    expect((await row('david', 'Amanda Reyes')).can).toBe(true);
    expect((await row('ines', 'Kofi')).can).toBe(false); // her own sign-off still stands
    expect((await call<Home>('david', '/api/home')).body.notices.map((n) => n.says)).toContain('Priya Raman sent ratings back for Wealth Technology');
  });
  it('is what HR waits for before closing ratings', async () => {
    const facts = await one<{ f: Record<string, number> }>("select app.season_facts('year-end', 2026, null) as f from (select set_config('app.actor', $1::text, false)) x", [id.grace]);
    expect(facts.f['Every leader has signed off']).toBe(4);
  });
});
