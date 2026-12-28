import { afterAll, describe, expect, it } from 'vitest';
import type { AskAbout, FeedbackAbout, FeedbackItem, Home, MyFeedback, TeamFeedback, UpwardPage } from '../src/contract.ts';
import { kit } from './kit.ts';

const { call, id, owner, stop } = await kit('feedback');
afterAll(stop);
type Who = Parameters<typeof call>[0];
const mine = async (who: Who) => (await call<MyFeedback>(who, '/api/feedback/mine')).body;
const give = (who: Who, about: number, text: string, visibility: string, more = {}) => call(who, '/api/feedback', { about, text, visibility, relationship: 'colleague', strengths: [], development: [], ...more });

describe('giving', () => {
  it('reaches exactly the readers the giver chose', async () => {
    const reads = async (who: Who, text: string) => JSON.stringify([(await mine(who)).received, who === 'mei' ? [] : (await call(who, `/api/feedback/person/${id.mei}`)).body]).includes(text);
    for (const [v, employee, leader] of [['both', true, true], ['employee', true, false], ['manager', false, true]] as const) {
      expect((await give('amanda', id.mei, `Seen by ${v}.`, v)).status).toBe(200);
      expect([await reads('mei', `Seen by ${v}.`), await reads('david', `Seen by ${v}.`), await reads('priya', `Seen by ${v}.`), await reads('grace', `Seen by ${v}.`)], v).toEqual([employee, leader, leader, leader]);
    }
    expect((await call('helen', `/api/feedback/person/${id.mei}`)).status).toBe(404);
  });
  it('tells the person only about feedback they can read', async () => {
    const said = (await call<Home>('mei', '/api/home')).body.notices.filter((n) => n.says === 'Amanda Reyes gave you feedback');
    expect(said).toHaveLength(2);
  });
  it('takes up to three picks of each, and an "other" counts as one', async () => {
    const { terms } = (await call<FeedbackAbout>('amanda', `/api/feedback/about/${id.mei}`)).body;
    const [a, b, c, d] = terms.map((t) => t.id);
    expect((await give('amanda', id.mei, 'x', 'both', { strengths: [a, b, c, d] })).status).toBe(400);
    expect((await give('amanda', id.mei, 'x', 'both', { strengths: [a, b, c], otherStrength: 'Humor' })).status).toBe(409);
    expect((await give('amanda', id.mei, 'x', 'both', { strengths: [a, b], otherStrength: 'Humor' })).status).toBe(200);
    expect((await mine('mei')).received[0]!.strengths).toContain('Humor');
  });
  it('offers the people-leader terms only for someone who leads people', async () => {
    const has = async (p: number) => (await call<FeedbackAbout>('amanda', `/api/feedback/about/${p}`)).body.terms.some((t) => t.label === 'Delegation');
    expect([await has(id.helen), await has(id.mei)]).toEqual([true, false]);
  });
  it('is never about yourself', async () => expect((await give('mei', id.mei, 'Great', 'both')).status).toBe(404));
});

describe('asking', () => {
  it('goes to the right person, is answered once, and closes the loop', async () => {
    const ask = (await mine('ravi')).asks[0]!;
    expect(ask).toMatchObject({ from: 'David Okafor', about: { name: 'Arjun Iyer' }, self: false });
    expect((await give('ravi', id.arjun, 'Learns fast.', 'both', { ask: ask.id })).status).toBe(200);
    expect((await mine('ravi')).asks).toHaveLength(0);
    expect((await mine('david')).sent.find((s) => s.about === 'Arjun Iyer')?.status).toBe('answered');
  });
  it('can be declined, and only by the person asked', async () => {
    const ask = (await mine('amanda')).asks[0]!;
    expect((await call('david', `/api/feedback/ask/${ask.id}/decline`, {}, 'POST')).status).toBe(404);
    expect((await call('amanda', `/api/feedback/ask/${ask.id}/decline`, {}, 'POST')).status).toBe(200);
    expect((await mine('mei')).sent[0]!.status).toBe('declined');
  });
  it('about others is for the people who lead them, and is not shown to the person it is about', async () => {
    expect((await call('amanda', '/api/feedback/ask', { about: [id.mei], to: [id.omar] })).status).toBe(404);
    expect((await call('david', '/api/feedback/ask', { about: [id.mei, id.stephen], to: [id.kofi] })).body).toEqual({ sent: 2 });
    expect((await call('david', '/api/feedback/ask', { about: [id.mei], to: [id.kofi] })).status).toBe(409); // already asked
    expect(JSON.stringify(await mine('mei'))).not.toContain('Kofi Mensah');
  });
  it('suggests people from goals, except where that is switched off', async () => {
    expect((await call<AskAbout>('david', `/api/feedback/ask?about=${id.elena}`)).body.suggested.length).toBeGreaterThan(0);
    expect((await call<AskAbout>('david', `/api/feedback/ask?about=${id.claire}`)).body.suggested).toEqual([]); // Germany
  });
});

describe('for leaders', () => {
  it('counts only what a leader can read, and finds people with very little', async () => {
    const t = (await call<TeamFeedback>('david', '/api/feedback/team?scope=organization&thin=yes')).body;
    expect(t.total).toBe(t.thin);
    for (const r of t.rows) expect(r.colleague + r.partner + r.client).toBeLessThan(2);
    const [secret] = (await owner.query("select f.subject_id as id, count(*) filter (where visibility <> 'employee')::int as n from feedback f join hierarchy h on h.person_id = f.subject_id and h.leader_id = $1 where given_on >= '2026-01-01' group by 1 having count(*) filter (where visibility = 'employee') > 0 limit 1", [id.david])).rows;
    expect((await call<FeedbackItem[]>('david', `/api/feedback/person/${secret.id}`)).body).toHaveLength(secret.n);
  });
  it('shows upward scores for them and the leaders beneath them', async () => {
    const u = (await call<UpwardPage>('david', '/api/feedback/upward')).body;
    expect(u.leaders.map((l) => l.name)).toEqual(['Claire Beaumont', 'Helen Marsh', 'Ines Duarte', 'Omar Haddad']);
    expect((await call('amanda', '/api/feedback/upward')).status).toBe(404);
  });
});
