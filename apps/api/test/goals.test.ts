import { afterAll, describe, expect, it } from 'vitest';
import type { CascadePage, GoalView, MyGoals, NextYear, PersonNotes, TeamGoals } from '../src/contract.ts';
import { kit } from './kit.ts';

const { call, one, id, stop } = await kit('goals');
afterAll(stop);
const mine = async (who: Parameters<typeof call>[0]) => (await call<MyGoals>(who, '/api/goals/mine')).body.goals;

describe('goals', () => {
  it('let the person and anyone above them add a check-in, and nobody beside them', async () => {
    const g = (await mine('amanda'))[0]!;
    const add = (who: Parameters<typeof call>[0], text: string) => call<GoalView[]>(who, `/api/goals/${g.id}/check-ins`, { text, status: 'Behind' });
    expect((await add('amanda', 'Waiting on data.')).body.find((x) => x.id === g.id)).toMatchObject({ status: 'Behind', checkIns: expect.arrayContaining([expect.objectContaining({ by: 'Amanda Reyes', text: 'Waiting on data.', on: '2026-12-14' })]) });
    expect((await add('priya', 'Let us talk.')).status).toBe(200);
    for (const who of ['helen', 'mei', 'grace', 'anika'] as const) expect((await add(who, 'No')).status, who).toBe(404);
  });
  it('show leaders their people, and count what is behind', async () => {
    const t = (await call<TeamGoals>('david', '/api/goals/team?scope=directs&behind=yes')).body;
    expect(t.rows.map((r) => r.name)).toContain('Amanda Reyes');
    expect(t.rows.every((r) => r.goals.some((g) => g.status === 'Behind'))).toBe(true);
    expect((await call('amanda', '/api/goals/team')).status).toBe(404);
  });
  it('from earlier years cannot change', async () => {
    const old = await one<{ id: number }>('select id from goal where person_id = $1 and year = 2025 limit 1', [id.amanda]);
    expect((await call('amanda', `/api/goals/${old.id}`, { status: 'Met' }, 'PATCH')).status).toBe(409);
  });
  it('take pinned evidence, and only the person who pinned it can take it back', async () => {
    const g = (await mine('mei'))[0]!;
    const all = (await call<GoalView[]>('mei', `/api/goals/${g.id}/evidence`, { source: 'email', text: 'Thank you for the launch.' })).body;
    const pin = all.find((x) => x.id === g.id)!.pinned[0]!;
    expect((await call('david', `/api/evidence/${pin.id}`, undefined, 'DELETE')).status).toBe(404);
    expect((await call('mei', `/api/evidence/${pin.id}`, undefined, 'DELETE')).status).toBe(200);
  });
  it('refuse empty text and fields nobody asked for', async () => {
    const g = (await mine('mei'))[0]!;
    expect((await call('mei', `/api/goals/${g.id}/check-ins`, { text: '   ' })).status).toBe(400);
    expect((await call('mei', '/api/goals', { year: 2026, text: 'x', category: 'Technical', agreed_by: 1 })).status).toBe(400);
  });
});

describe('next year', () => {
  it('offers unfinished work, open focus areas and goals from above, each with its reason', async () => {
    const n = (await call<NextYear>('stephen', '/api/goals/next')).body;
    expect(n.ideas).toContainEqual(expect.objectContaining({ text: 'Hand two services to the team', because: 'Not finished in 2026' }));
    expect(n.ideas).toContainEqual(expect.objectContaining({ text: 'Show clear progress on delegation', because: 'A focus area that is still open' }));
    expect(n.ideas).toContainEqual(expect.objectContaining({ because: 'Set by Priya Raman for Client Technology' }));
    expect(n.ideas.filter((i) => i.because === 'A firm goal')).toHaveLength(3);
  });
  it('goes from kept, to sent, to agreed, and then holds still', async () => {
    const i = (await call<NextYear>('stephen', '/api/goals/next')).body.ideas.find((x) => x.objective)!;
    expect((await call('stephen', '/api/goals/plan', { act: 'send' })).status).toBe(409); // nothing kept
    const kept = (await call<GoalView[]>('stephen', '/api/goals', { year: 2027, text: i.text, category: i.category, objective: i.objective, source: i.source })).body;
    expect(kept[0]).toMatchObject({ status: 'Not started', setBy: expect.any(String) });
    expect((await call('david', '/api/goals/plan', { act: 'agree', person: id.stephen })).status).toBe(409); // not sent
    expect((await call('stephen', '/api/goals/plan', { act: 'send' })).status).toBe(200);
    expect((await call('stephen', '/api/goals/plan', { act: 'agree', person: id.stephen })).status).toBe(404); // not your own
    expect((await call('david', '/api/goals/team?year=2027&q=stephen')).body).toMatchObject({ rows: [{ plan: 'Sent to you' }] });
    expect((await call('david', '/api/goals/plan', { act: 'agree', person: id.stephen })).body).toMatchObject({ agreed: '2026-12-14', by: 'David Okafor' });
    expect((await call('stephen', `/api/goals/${kept[0]!.id}`, undefined, 'DELETE')).status).toBe(409);
  });
});

describe('setting goals for teams', () => {
  it('reaches a whole team as written, and only the leader when they adapt it', async () => {
    const p = (await call<CascadePage>('david', '/api/goals/cascade', { text: 'Answer every client in a day', category: 'Stakeholder and client', teams: [{ leader: id.omar, how: 'as written' }, { leader: id.helen, how: 'adapt' }] })).body;
    expect(p.sent[0]).toMatchObject({ text: 'Answer every client in a day', people: 54 + 1 + 1, teams: ['Helen Marsh', 'Omar Haddad'] });
    expect((await call<NextYear>('helen', '/api/goals/next')).body.kept[0]).toMatchObject({ source: 'organization', setBy: 'David Okafor' });
  });
  it('goes only to your own direct reports', async () => {
    expect((await call('david', '/api/goals/cascade', { text: 'x', category: 'Technical', teams: [{ leader: id.ravi, how: 'adapt' }] })).status).toBe(404);
    expect((await call('amanda', '/api/goals/cascade')).status).toBe(404);
  });
});

describe('notes beside goals', () => {
  it('are listed with their goal, and never reach the employee in any form', async () => {
    const g = (await mine('amanda'))[0]!;
    const n = (await call<PersonNotes>('david', '/api/notes', { person: id.amanda, text: 'Private thought about the data.', goal: g.id, workflow: 'Goals', share: [id.priya, id.helen] })).body.notes[0]!;
    expect(n).toMatchObject({ goal: g.text, shared: ['Priya Raman'], canChange: true }); // Helen does not lead Amanda, so she is left out
    expect(JSON.stringify([await mine('amanda'), (await call('amanda', '/api/home')).body, (await call('amanda', '/api/goals/next')).body])).not.toContain('Private thought');
    expect((await call('amanda', `/api/notes/${id.amanda}`)).status).toBe(404);
  });
  it('can be removed and brought back by the same person, the same day', async () => {
    const list = async () => (await call<PersonNotes>('david', `/api/notes/${id.stephen}`)).body.notes;
    const n = (await list()).find((x) => x.mine)!;
    expect((await call<PersonNotes>('david', `/api/notes/${n.id}`, undefined, 'DELETE')).body.notes.find((x) => x.id === n.id)).toMatchObject({ text: null, removed: { by: 'David Okafor' } });
    expect((await call('grace', `/api/notes/${n.id}/undo`, {})).status).toBe(404);
    expect((await call('david', `/api/notes/${n.id}/undo`, {}, 'POST')).status).toBe(200);
    expect((await list()).find((x) => x.id === n.id)).toMatchObject({ text: n.text, removed: null });
  });
  it('show HR the earlier wording, and the author only that HR changed it', async () => {
    const n = (await call<PersonNotes>('david', `/api/notes/${id.ines}`)).body.notes.find((x) => x.mine)!;
    const hr = (await call<PersonNotes>('grace', `/api/notes/${n.id}`, { text: 'Asked about coaching time.' }, 'PATCH')).body.notes.find((x) => x.id === n.id)!;
    expect(hr.earlier).toEqual([{ text: n.text, by: 'Grace Lin' }]);
    expect((await call<PersonNotes>('david', `/api/notes/${id.ines}`)).body.notes.find((x) => x.id === n.id)).toMatchObject({ text: 'Asked about coaching time.', edited: { by: 'Grace Lin', on: '2026-12-14' }, earlier: [] });
  });
});
