import type { FastifyInstance } from 'fastify';
import { RATINGS, type RatingValue } from '@talent/core';
import type { Sql } from '@talent/db';
import { FROM, like, Missing, pickScope, Says, scopesOf, body, type Ctx } from './ctx.ts';
import { draft, factsFor, sampleWriter, type Section } from './drafts.ts';
import { feedbackOn, upwardFor } from './feedback.ts';
import { goalsFor } from './goals.ts';
import type { DraftState, Drafted, EvaluateHome, EvaluateRow, Focus, Need, Process, Readout, ReviewPage, SelfPage, Written } from './contract.ts';

const phase = (year: Process[], name: string) => year.find((p) => p.name === name)!;
const focusOn = (sql: Sql, person: number) => sql<Focus>('select l.label as term, t.status, t.opened_year as opened, t.closed_year as closed, t.reopened_year as reopened from thread t join list_term l on l.id = t.term_id where t.person_id = $1 order by t.status = \'closed\', t.opened_year desc, 1', [person]);
type Row = { what: string; how: string; whatDraft: DraftState; howDraft: DraftState; submitted: string | null; released: string | null; by: string };
const reviewOf = async (sql: Sql, person: number, year: number, kind: 'self' | 'manager') => (await sql<Row>('select r.what_text as what, r.how_text as how, r.what_draft as "whatDraft", r.how_draft as "howDraft", r.submitted_on::text as submitted, r.released_on::text as released, p.name as by from review r join person p on p.id = r.author_id where r.person_id = $1 and r.year = $2 and r.kind = $3', [person, year, kind]))[0] ?? null;
const written = (r: Row | null): Written | null => (r ? { what: r.what, how: r.how, whatDraft: r.whatDraft, howDraft: r.howDraft, submitted: r.submitted } : null);
const words = (r: Row | null) => (r ? { what: r.what, how: r.how, by: r.by } : null);

export async function evaluateNeeds(sql: Sql, me: number, year: Process[], leads: boolean): Promise<Need[]> {
  const out: Need[] = [], self = phase(year, 'Self-evaluations'), writing = phase(year, 'Review writing');
  if (self.status === 'open') {
    const [r] = await sql<{ on: string | null; has: boolean }>("select r.submitted_on::text as on, d.manager_id is not null as has from directory d left join review r on r.person_id = d.person_id and r.year = $2 and r.kind = 'self' where d.person_id = $1", [me, self.year]);
    if (r!.has && !r!.on) out.push({ title: 'Your self-evaluation', detail: 'What you did this year, and how.', due: self.due, action: 'Write it', path: '/evaluate/self' });
  }
  if (leads) {
    const [n] = await sql<{ left: number; all: number; talk: number }>(`select count(*)::int as all, count(*) filter (where r.submitted_on is null)::int as left, count(*) filter (where t.state = 'locked' and t.released_on is null)::int as talk
      from coverage v left join review r on r.person_id = v.person_id and r.year = $1 and r.kind = 'manager' left join rating t on t.person_id = v.person_id and t.year = $1 and t.round = 'final' where v.viewer_id = app.actor() and v.direct`, [writing.year]);
    if (writing.status === 'open' && n!.left) out.push({ title: 'Year-end reviews', detail: `${n!.all - n!.left} of ${n!.all} are written.`, due: writing.due, action: 'Write reviews', path: '/evaluate?scope=directs' });
    if (n!.talk) out.push({ title: 'Year-end conversations', detail: `${n!.talk === 1 ? 'One person is' : `${n!.talk} people are`} waiting to talk with you.`, due: null, action: 'See who', path: '/evaluate?scope=directs' });
  }
  return out;
}

export function evaluate(app: FastifyInstance, { run, policy, whoAmI, processes, today }: Ctx) {
  const now = async (sql: Sql, me: number) => { const p = await processes(sql, me); return { self: phase(p, 'Self-evaluations'), writing: phase(p, 'Review writing') }; };

  app.get<{ Querystring: Record<string, string> }>('/api/evaluate', (req) => run(req, 'browse', async (sql, me): Promise<EvaluateHome> => {
    const who = await whoAmI(sql, me), at = await now(sql, me), year = at.writing.year, scopes = scopesOf(who), scope = scopes.length ? pickScope(who, req.query.scope) : null;
    const [mine] = await sql<{ has: boolean; submitted: string | null; started: boolean }>("select d.manager_id is not null as has, r.submitted_on::text as submitted, r.id is not null as started from directory d left join review r on r.person_id = d.person_id and r.year = $2 and r.kind = 'self' where d.person_id = $1", [me, at.self.year]);
    const size = 25, page = Math.max(1, Number(req.query.page) || 1), q = like(req.query.q), left = req.query.left === 'yes';
    let rows: EvaluateRow[] = [], total = 0, sum = { all: 0, submitted: 0, self: 0, talked: 0 }, changes: EvaluateHome['changes'] = [], locked = false;
    if (scope) {
      const JOIN = "left join review r on r.person_id = d.person_id and r.year = $1 and r.kind = 'manager' left join review s on s.person_id = d.person_id and s.year = $1 and s.kind = 'self' left join rating t on t.person_id = d.person_id and t.year = $1 and t.round = 'final'";
      const from = `${FROM(scope, JOIN)} and d.manager_id is not null`;
      const match = `and ($2::text is null or d.name ilike '%' || $2 || '%') and (not $3::boolean or r.submitted_on is null)`;
      // Someone else's unfinished review shows as not started, because nobody else can see it.
      const page_ = `order by d.name, d.person_id limit ${size} offset ${(page - 1) * size}`;
      // Pick the page first, then look up reviews for those people only. The filter has to look at everyone.
      const who_ = left ? `select d.*, v.direct ${from} ${match} ${page_}` : `select d.*, v.direct ${FROM(scope)} and d.manager_id is not null and ($2::text is null or d.name ilike '%' || $2 || '%') and $3::boolean is not null ${page_}`;
      rows = await sql(`select d.person_id as id, d.name, d.no, d.directs, d.total, d.job, d.unit, d.manager, s.submitted_on::text as self, case when r.submitted_on is not null then 'submitted' when r.id is not null then 'draft' else 'not started' end as review, t.released_on::text as talked, d.direct as mine from (${who_}) d ${JOIN} order by d.name, d.person_id`, [year, q, left]);
      const [n] = await sql<EvaluateHome['sum'] & { locked: boolean }>('select * from app.review_counts($1, $2, $3)', [year, scope === 'directs', scope === 'coverage']);
      ({ locked, ...sum } = n!);
      total = q || left ? (await sql<{ n: number }>(`select count(*)::int as n ${from} ${match}`, [year, q, left]))[0]!.n : sum.all;
      if (scope !== 'directs') changes = await sql(`select p.id, p.name, b.name as by, c.on_date::text as on, c.what_was as "whatWas", c.what, c.how_was as "howWas", c.how from rating_change c join person p on p.id = c.person_id join person b on b.id = c.by_id where c.year = $1 and c.in_review and c.person_id in (select v.person_id ${FROM(scope)}) order by c.id desc limit 50`, [year]);
    }
    return {
      year, self: mine!.has ? { status: at.self.status, due: at.self.due, submitted: mine!.submitted, started: mine!.started } : null, readouts: await sql("select r.year, r.released_on::text as on from review r where r.person_id = $1 and r.kind = 'manager' and r.released_on is not null order by r.year desc", [me]),
      writing: { status: at.writing.status, due: at.writing.due, opens: at.writing.opens }, locked, scope, scopes, rows, total, page, size, sum, changes,
    };
  }));

  // ---------- Self-evaluation. The purpose keeps every rating, from any year, off this page. ----------
  const selfPage = async (sql: Sql, me: number): Promise<SelfPage> => {
    const who = await whoAmI(sql, me), { self } = await now(sql, me), y = self.year;
    const [d] = await sql<{ manager: string | null }>('select manager from directory where person_id = $1', [me]);
    if (!d?.manager) throw new Missing();
    const mine = await reviewOf(sql, me, y, 'self'), before = await reviewOf(sql, me, y - 1, 'self'), said = await reviewOf(sql, me, y - 1, 'manager');
    return { year: y, due: self.due, open: self.status === 'open', manager: d.manager, review: written(mine) ?? { what: '', how: '', whatDraft: 'written', howDraft: 'written', submitted: null }, goals: await goalsFor(sql, who.id, y), feedback: await feedbackOn(sql, me, y), focus: await focusOn(sql, me), last: before || said ? { year: y - 1, self: words(before), manager: words(said) } : null };
  };
  const LONG = { type: 'string', maxLength: 8000 }, STATE = { enum: ['written', 'AI draft', 'kept', 'edited'] };
  type Save = { what: string; how: string; whatDraft?: DraftState; howDraft?: DraftState; submit?: boolean };
  const FORM = body({ what: LONG, how: LONG, whatDraft: STATE, howDraft: STATE, submit: { type: 'boolean' } }, ['what', 'how']);
  const save = async (sql: Sql, person: number, year: number, kind: 'self' | 'manager', b: Save) => {
    if (b.submit && (!b.what.trim() || !b.how.trim())) throw new Says('What and How both need a few words first');
    if (b.submit && (b.whatDraft === 'AI draft' || b.howDraft === 'AI draft')) throw new Says('Keep each draft or edit it first');
    const v = [person, year, kind, b.what.trim(), b.how.trim(), b.whatDraft ?? 'written', b.howDraft ?? 'written', b.submit ? today() : null];
    const done = await sql(`insert into review (person_id, year, kind, author_id, what_text, how_text, what_draft, how_draft, submitted_on) values ($1, $2, $3, app.actor(), $4, $5, $6, $7, $8)
      on conflict (person_id, year, kind) do update set what_text = $4, how_text = $5, what_draft = $6, how_draft = $7, submitted_on = $8 returning id`, v);
    if (!done.length) throw new Missing();
  };
  app.get('/api/evaluate/self', (req) => run(req, 'self_evaluation', selfPage));
  app.put<{ Body: Save }>('/api/evaluate/self', FORM, (req) => run(req, 'self_evaluation', async (sql, me) => {
    await policy.require({ actor: me, action: 'self_review.write', subject: me, purpose: 'self_evaluation', layer: 'feature' }, sql);
    const { self } = await now(sql, me);
    if (self.status !== 'open') throw new Says(self.status === 'done' ? 'Self-evaluations have closed' : 'Self-evaluations have not opened yet');
    await save(sql, me, self.year, 'self', { ...req.body, whatDraft: 'written', howDraft: 'written' });
    return selfPage(sql, me);
  }));

  // ---------- One review at a time ----------
  const reviewPage = async (sql: Sql, me: number, id: number): Promise<ReviewPage> => {
    const { writing } = await now(sql, me), y = writing.year;
    const st = await policy.standing(sql, id), may = (action: string, layer: 'data' | 'feature' = 'data', facts = {}) => policy.answer({ actor: me, action, subject: id, purpose: 'review', layer, facts }, st).effect === 'allow';
    if (!may('review.read', 'data', { submitted: true })) throw new Missing();
    const [person] = await sql<ReviewPage['person']>('select person_id as id, name, job, unit, level, directs from directory where person_id = $1 and manager_id is not null', [id]);
    if (!person) throw new Missing();
    const [t] = await sql<{ what: RatingValue | null; how: RatingValue | null; state: 'open' | 'closed' | 'locked'; free: boolean }>("select what, how, state, app.rating_free(person_id, year, 'final') as free from rating where person_id = $1 and year = $2 and round = 'final'", [id, y]);
    const canWrite = may('review.write', 'feature') && writing.status === 'open';
    const mine = await reviewOf(sql, id, y, 'manager'), self = await reviewOf(sql, id, y, 'self'), was = await reviewOf(sql, id, y - 1, 'manager'), wasSelf = await reviewOf(sql, id, y - 1, 'self');
    const past = await sql<{ year: number; what: RatingValue; how: RatingValue }>("select year, what, how from rating where person_id = $1 and round = 'final' and state = 'locked' and year < $2 order by year desc limit 5", [id, y]);
    const last = past[0]?.year === y - 1 ? past[0] : null;
    return {
      person, year: y, due: writing.due, open: writing.status === 'open', canWrite, what: t?.what ?? null, how: t?.how ?? null, canRate: Boolean(t && canWrite && (t.state === 'closed' || t.free) && may('rating.set', 'feature', { ratingState: t.state })),
      team: st.relations.includes('direct_manager') ? await sql("select d.person_id as id, d.name, r.submitted_on is not null as done from coverage v join directory d on d.person_id = v.person_id left join review r on r.person_id = d.person_id and r.year = $1 and r.kind = 'manager' where v.viewer_id = app.actor() and v.direct order by d.name", [y]) : [],
      review: written(mine), goals: await goalsFor(sql, id, y), feedback: await feedbackOn(sql, id, y), self: self?.submitted ? { what: self.what, how: self.how, on: self.submitted } : null, focus: await focusOn(sql, id),
      upward: person.directs && may('upward.read', 'data', { campaignClosed: true, enoughResponses: true }) ? await upwardFor(sql, id) : null, last: last ? { ...last, earlier: past.slice(1), manager: words(was), self: words(wasSelf) } : null,
    };
  };
  app.get<{ Params: { id: string } }>('/api/evaluate/review/:id', (req) => run(req, 'review', (sql, me) => reviewPage(sql, me, Number(req.params.id))));
  const mayWrite = async (sql: Sql, me: number, id: number) => {
    await policy.require({ actor: me, action: 'review.write', subject: id, purpose: 'review', layer: 'feature' }, sql);
    const { writing } = await now(sql, me);
    if (writing.status !== 'open') throw new Says(writing.status === 'done' ? 'HR has locked the year' : 'Review writing has not opened yet');
    return writing.year;
  };
  app.put<{ Params: { id: string }; Body: Save }>('/api/evaluate/review/:id', FORM, (req) => run(req, 'review', async (sql, me) => {
    const id = Number(req.params.id), y = await mayWrite(sql, me, id);
    if (req.body.submit) { const [t] = await sql<{ ok: boolean }>("select what is not null and how is not null as ok from rating where person_id = $1 and year = $2 and round = 'final'", [id, y]); if (!t?.ok) throw new Says('Pick a What and a How first'); }
    await save(sql, id, y, 'manager', req.body);
    return reviewPage(sql, me, id);
  }));
  const PICK = { enum: [...RATINGS] };
  app.post<{ Params: { id: string }; Body: { what?: RatingValue; how?: RatingValue } }>('/api/evaluate/review/:id/rate', body({ what: PICK, how: PICK }, []), (req) => run(req, 'review', async (sql, me) => {
    const id = Number(req.params.id), y = await mayWrite(sql, me, id);
    const [t] = await sql<{ state: 'open' | 'closed' | 'locked' }>("select state from rating where person_id = $1 and year = $2 and round = 'final'", [id, y]);
    if (!t) throw new Missing();
    await policy.require({ actor: me, action: 'rating.set', subject: id, purpose: 'review', layer: 'feature', facts: { ratingState: t.state } }, sql);
    if (!(await sql("update rating set what = coalesce($3, what), how = coalesce($4, how), rater_id = app.actor() where person_id = $1 and year = $2 and round = 'final' returning person_id", [id, y, req.body.what ?? null, req.body.how ?? null])).length) throw new Says('These ratings are signed off for now');
    return reviewPage(sql, me, id);
  }));
  /** Drafts run in their own transaction and for their own purpose, so the database itself leaves out what a draft may not use. */
  app.get<{ Params: { id: string }; Querystring: { for?: string } }>('/api/evaluate/review/:id/drafts', (req) => run(req, 'review_draft', async (sql, me): Promise<{ what?: Drafted | null; how?: Drafted | null; talk?: Drafted | null }> => {
    const id = Number(req.params.id), { writing } = await now(sql, me);
    await policy.require({ actor: me, action: 'review.draft', subject: id, purpose: 'review_draft', layer: 'ai' }, sql);
    const [p] = await sql<{ name: string }>('select name from person where id = $1', [id]), facts = await factsFor(sql, id, writing.year), who = { name: p!.name, first: p!.name.split(' ')[0]! };
    const go = (s: Section) => draft(sampleWriter, s, who, facts);
    return req.query.for === 'talk' ? { talk: await go('talk') } : { what: await go('what'), how: await go('how') };
  }));
  app.post<{ Params: { id: string } }>('/api/evaluate/review/:id/talked', (req) => run(req, 'browse', async (sql, me) => {
    const id = Number(req.params.id);
    await policy.require({ actor: me, action: 'review.release', subject: id, purpose: 'browse', layer: 'feature' }, sql);
    const { writing } = await now(sql, me);
    const [done] = await sql<{ why: string | null }>('select app.we_talked($1, $2) as why', [id, writing.year]);
    if (done!.why) throw new Says(done!.why);
    return {};
  }));

  // ---------- The readout ----------
  app.get<{ Querystring: { year?: string } }>('/api/evaluate/readout', (req) => run(req, 'browse', async (sql, me): Promise<Readout> => {
    const years = (await sql<{ y: number }>("select year as y from review where person_id = $1 and kind = 'manager' and released_on is not null order by year desc", [me])).map((r) => r.y), y = years.includes(Number(req.query.year)) ? Number(req.query.year) : years[0];
    if (!y) throw new Missing();
    await policy.require({ actor: me, action: 'review.read', subject: me, purpose: 'browse', layer: 'data', facts: { released: true } }, sql);
    const [t] = await sql<{ what: RatingValue; how: RatingValue; on: string }>("select what, how, released_on::text as on from rating where person_id = $1 and year = $2 and round = 'final'", [me, y]), r = await reviewOf(sql, me, y, 'manager');
    if (!t || !r) throw new Missing();
    return {
      year: y, years, ...t, review: words(r)!, strengths: await sql("select l.label as term, count(*)::int as n from feedback f join feedback_term x on x.feedback_id = f.id and x.kind = 'strength' join list_term l on l.id = x.term_id where f.subject_id = $1 and extract(year from f.given_on) = $2 group by 1 order by 2 desc, 1 limit 4", [me, y]),
      focus: (await focusOn(sql, me)).filter((f) => f.opened <= y && (!f.closed || f.closed >= y)), met: (await sql<{ text: string }>("select text from goal where person_id = $1 and year = $2 and status = 'Met' order by id", [me, y])).map((g) => g.text),
    };
  }));
}
