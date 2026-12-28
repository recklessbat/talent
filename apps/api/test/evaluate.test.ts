import { afterAll, describe, expect, it } from 'vitest';
import type { Drafted, EvaluateHome, Home, Readout, ReviewPage, SelfPage } from '../src/contract.ts';
import { kit } from './kit.ts';

const { call, one, id, owner, clock, stop } = await kit('evaluate');
afterAll(stop);
type Who = Parameters<typeof call>[0];
const page = async (who: Who, person: number) => (await call<ReviewPage>(who, `/api/evaluate/review/${person}`)).body;
const save = (who: Who, person: number, b: object) => call<ReviewPage>(who, `/api/evaluate/review/${person}`, { what: 'Delivered well.', how: 'Worked well with others.', ...b }, 'PUT');
const drafts = async (who: Who, person: number) => (await call<{ what: Drafted; how: Drafted }>(who, `/api/evaluate/review/${person}/drafts`)).body;

describe('self-evaluation', () => {
  it('shows evidence and never a rating, from any year', async () => {
    const r = await call<SelfPage>('amanda', '/api/evaluate/self');
    expect(r.status).toBe(200);
    expect(r.body.goals.length).toBeGreaterThan(0);
    expect(r.body.last?.manager).toBeTruthy();
    expect(JSON.stringify(r.body)).not.toMatch(/Standout|Achiever|Needs Improvement|"rating/);
  });
  it('shows only feedback shared with them, with no hint of the rest', async () => {
    const hidden = (await owner.query("select text from feedback where subject_id = $1 and visibility = 'manager' and given_on >= '2026-01-01'", [id.stephen])).rows.map((r) => r.text as string);
    expect(hidden.length).toBeGreaterThan(0);
    const said = JSON.stringify((await call('stephen', '/api/evaluate/self')).body);
    for (const h of hidden) expect(said).not.toContain(h);
  });
  it('stays private until it is sent', async () => {
    expect((await call('amanda', '/api/evaluate/self', { what: 'My first thoughts.', how: '' }, 'PUT')).status).toBe(200);
    expect((await page('david', id.amanda)).self).toBeNull();
    expect((await call('amanda', '/api/evaluate/self', { what: 'My first thoughts.', how: '', submit: true }, 'PUT')).status).toBe(409);
    expect((await call('amanda', '/api/evaluate/self', { what: 'What I did.', how: 'How I did it.', submit: true }, 'PUT')).status).toBe(200);
    expect((await page('david', id.amanda)).self?.what).toBe('What I did.');
    expect((await call<Home>('amanda', '/api/home')).body.needs.map((n) => n.title)).not.toContain('Your self-evaluation');
  });
});

describe('writing a review', () => {
  it('has the evidence, without pay, leave, eligibility or succession', async () => {
    const r = await page('david', id.ines);
    expect(r.goals.length).toBeGreaterThan(0);
    expect(r.upward!.length).toBeGreaterThan(0);
    expect(r.last!.earlier.length).toBeGreaterThan(0);
    expect(JSON.stringify(r)).not.toMatch(/eligib|bonus|salary|"base"|successor|radar|leave_/i);
    expect((await page('david', id.amanda)).upward).toBeNull(); // leads nobody
  });
  it('drafts from what the employee may read, naming nobody and quoting no note', async () => {
    for (const p of [id.stephen, id.ines, id.amanda, id.mei, id.helen]) {
      const d = await drafts('david', p), text = `${d.what?.text ?? ''} ${d.how?.text ?? ''}`;
      expect([d.what?.sample ?? true, d.what?.sources.length ?? 1]).not.toContain(0);
      const givers = (await owner.query('select distinct p.name from feedback f join person p on p.id = f.giver_id where f.subject_id = $1', [p])).rows.map((r) => r.name as string);
      const notes = (await owner.query('select text from note where subject_id = $1 and text is not null', [p])).rows.map((r) => r.text as string);
      const quiet = (await owner.query("select distinct p.name || ', ' || lower(l.label) as s from feedback f join person p on p.id = f.giver_id join feedback_term t on t.feedback_id = f.id join list_term l on l.id = t.term_id where f.subject_id = $1 and f.visibility = 'manager' and f.given_on >= '2026-01-01'", [p])).rows.map((r) => r.s as string);
      for (const x of [...givers, ...notes]) expect(text).not.toContain(x);
      for (const s of [...(d.what?.sources ?? []), ...(d.how?.sources ?? [])]) expect(quiet).not.toContain(s);
    }
  });
  it('is for the direct manager. Leaders above and HR read it once it is submitted', async () => {
    expect((await save('priya', id.amanda, {})).status).toBe(404);
    expect((await drafts('priya', id.amanda) as object)).toEqual({ says: 'This is not available.' });
    expect((await save('david', id.amanda, { whatDraft: 'AI draft', howDraft: 'edited' })).status).toBe(200);
    expect((await page('david', id.amanda)).review?.what).toBe('Delivered well.');
    for (const who of ['priya', 'grace'] as const) expect((await page(who, id.amanda)).review).toBeNull();
    expect((await call('amanda', `/api/evaluate/review/${id.amanda}`)).status).toBe(404);
  });
  it('cannot be submitted until each draft is kept or edited, and records which it was', async () => {
    expect((await save('david', id.amanda, { whatDraft: 'AI draft', howDraft: 'edited', submit: true })).body).toEqual({ says: 'Keep each draft or edit it first' });
    expect((await save('david', id.amanda, { whatDraft: 'kept', howDraft: 'edited', submit: true })).status).toBe(200);
    expect((await page('priya', id.amanda)).review?.submitted).toBe('2026-12-14');
    const e = await one<{ after: Record<string, string> }>("select after from audit_event where action = 'review.update' and subject_id = $1 order by id desc limit 1", [id.amanda]);
    expect(e.after).toMatchObject({ what_draft: 'kept', how_draft: 'edited', submitted_on: '2026-12-14' });
    expect((await call<Home>('david', '/api/home')).body.needs.find((n) => n.title === 'Year-end reviews')?.detail).toBe('4 of 8 are written.');
  });
  it('can change a rating, and after HR closes ratings the leader above and HR hear', async () => {
    expect((await call<ReviewPage>('david', `/api/evaluate/review/${id.stephen}/rate`, { what: 'Needs Improvement' })).body.what).toBe('Needs Improvement');
    await owner.query("update rating set state = 'closed' where person_id = $1 and year = 2026 and round = 'final'", [id.stephen]);
    expect((await call('priya', `/api/evaluate/review/${id.stephen}/rate`, { what: 'Achiever' })).status).toBe(404);
    expect((await call<ReviewPage>('david', `/api/evaluate/review/${id.stephen}/rate`, { what: 'Achiever' })).status).toBe(200);
    expect((await call<Home>('priya', '/api/home')).body.notices.map((n) => n.says)).toContain('A rating changed while a review was being written');
    const seen = (await call<EvaluateHome>('grace', '/api/evaluate')).body.changes;
    expect(seen).toEqual([expect.objectContaining({ name: 'Stephen Cole', by: 'David Okafor', whatWas: 'Needs Improvement', what: 'Achiever' })]);
  });
});

describe('the conversation, then the readout', () => {
  it('opens to the employee only after HR locks the year and the manager has talked with them', async () => {
    const amandas = async () => (await call<Readout>('amanda', '/api/evaluate/readout')).body;
    expect((await amandas()).year).toBe(2025);
    expect((await call('david', `/api/evaluate/review/${id.amanda}/talked`, {}, 'POST')).body.says).toBe('HR has not locked the year yet');
    await owner.query("update rating set state = 'locked' where year = 2026 and round = 'final' and person_id in ($1, $2)", [id.amanda, id.mei]);
    clock.today = '2027-01-20';
    expect((await amandas()).year).toBe(2025); // locked is not enough
    expect((await call('priya', `/api/evaluate/review/${id.amanda}/talked`, {}, 'POST')).status).toBe(404);
    expect((await call('david', `/api/evaluate/review/${id.mei}/talked`, {}, 'POST')).body.says).toBe('There is no finished review to share');
    expect((await call('david', `/api/evaluate/review/${id.amanda}/talked`, {}, 'POST')).status).toBe(200);
    const r = await amandas();
    expect([r.year, r.what, r.review.what, r.on]).toEqual([2026, 'Standout', 'Delivered well.', '2027-01-20']);
    expect((await call<Home>('amanda', '/api/home')).body.notices.map((n) => n.says)).toContain('Your 2026 readout is ready');
    expect((await save('david', id.amanda, {})).status).not.toBe(200); // locked for good
  });
});
