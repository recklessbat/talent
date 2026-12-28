import type { FastifyInstance } from 'fastify';
import { LEVELS, type Level } from '@talent/core';
import type { Sql } from '@talent/db';
import { FROM, ID, Missing, pickScope, ROW, Says, scopesOf, SHORT, body, type Ctx } from './ctx.ts';
import type { ApprovePage, CaseFull, CasePage, CaseRow, Decision, DirectorsPage, Drafted, Knows, Need, Process, PromotePage, Scope, Shape, Sponsor, SponsorPage, Term } from './contract.ts';

const LEADERS = (unit: string) => `(select string_agg(p.name, ' and ' order by p.name) from unit_leader l join person p on p.id = l.person_id where l.unit_id = ${unit} and upper_inf(l.during))`;
/** One candidate as every list shows them. Join it to anything that has a case `c` and a directory row `d`. */
const COLUMNS = `${ROW}, c.id as "case", c.radar_year as year, c.next_level as to, c.outcome, nb.name as by, coalesce(f.status, 'not started') as form, e.eligible,
  (select count(*)::int from sponsorship s where s.case_id = c.id and s.answer = 'confirmed') as confirmed, (select count(*)::int from sponsorship s where s.case_id = c.id and s.answer = 'asked') as asked, (select count(*)::int from sponsorship s where s.case_id = c.id and s.answer = 'declined') as declined,
  (select json_agg(json_build_object('year', y, 'what', r.what, 'how', r.how) order by y) from generate_series(app.this_year() - 2, app.this_year()) y left join rating r on r.person_id = d.person_id and r.round = 'final' and r.year = y) as recent,
  exists (select 1 from case_decision x where x.case_id = c.id and x.decision = 'send back' and x.signed_on is not null) as "sentBack", w.unit_id as "atUnit", w.ready, ${LEADERS('w.unit_id')} as "atLeader"`;
const JOINS = "join promotion_case c on c.person_id = d.person_id join person nb on nb.id = c.nominated_by left join promotion_form f on f.case_id = c.id left join eligibility e on e.case_id = c.id left join waits w on w.case_id = c.id";
type Raw = Omit<CaseRow, 'step' | 'decision'> & { atUnit: number | null; ready: boolean | null; atLeader: string | null; decision?: Decision | null };
const step = (r: Raw, inReview: boolean, me: string): string => {
  const by = r.by === me ? 'you' : r.by;
  if (r.outcome !== 'on the radar') return r.outcome.charAt(0).toUpperCase() + r.outcome.slice(1);
  if (r.sentBack) return `Back with ${by}`;
  if (!inReview) return r.form === 'complete' ? 'Ready' : `With ${by}`;
  if (r.form !== 'complete') return `With ${by}`;
  if (r.eligible === null) return 'HR is checking';
  if (r.atUnit) return `With ${r.atLeader === me ? 'you' : r.atLeader}`;
  return r.to === 'Managing Director' ? 'With the operating committee' : 'With HR';
};
const finish = (inReview: boolean, me: string) => (r: Raw): CaseRow => { const { atUnit: _a, ready: _b, atLeader: _c, ...row } = r; return { ...row, decision: r.decision ?? null, step: step(r, inReview, me) }; };

/** People below VP, at VP, at Executive Director and at Managing Director, before a set of moves and after. Moving up from below VP to Associate changes nothing here. */
const shape = (levels: number[], earlier: number[], moves: number[]): Shape => {
  const go = (at: number[], by: number[]) => at.map((n, i) => n + (by[i] ?? 0) - (by[i + 1] ?? 0));
  const four = (at: number[]) => [at[0]! + at[1]!, at[2]!, at[3]!, at[4]!];
  const before = go(levels, earlier);
  return { before: four(before), after: four(go(before, moves)) };
};
const spread = (rows: { level: string; n: number }[]) => LEVELS.map((l) => rows.find((r) => r.level === l)?.n ?? 0);

export async function sponsorNeed(sql: Sql, me: number): Promise<Need | null> {
  const [a] = await sql<{ n: number; name: string; id: number }>("select count(*) over ()::int as n, p.name, s.case_id as id from sponsorship s join promotion_case c on c.id = s.case_id and c.outcome = 'on the radar' join person p on p.id = c.person_id where s.sponsor_id = $1 and s.answer = 'asked' order by s.case_id limit 1", [me]);
  return a ? { title: a.n === 1 ? 'A sponsor request' : `${a.n} sponsor requests`, detail: a.n === 1 ? `You were asked to sponsor ${a.name}.` : `You were asked to sponsor ${a.name} and ${a.n - 1} more.`, due: null, action: 'Respond', path: `/promote/sponsor/${a.id}` } : null;
}
const reviewOf = (year: Process[]) => year.find((p) => p.name === 'Promotion review')!;
/** What Home says to someone who approves a slate or signs Managing Director numbers. */
export async function approveNeed(sql: Sql, year: Process[], committee: boolean): Promise<Need[]> {
  const r = reviewOf(year), out: Need[] = [];
  if (r.status !== 'open') return out;
  const [n] = await sql<{ n: number }>('select count(*)::int as n from app.waits_at($1) w where w.ready and app.leads_unit(w.unit_id)', [r.year + 1]);
  if (n!.n) out.push({ title: 'Promotions', detail: `${n!.n === 1 ? 'One person is' : `${n!.n} people are`} waiting for your decision.`, due: r.due, action: 'Decide', path: '/promote/approve' });
  if (committee && (await sql<{ ok: boolean }>('select app.directors_ready($1) as ok', [r.year + 1]))[0]!.ok) out.push({ title: 'Managing Director numbers', detail: 'Every business has finished. The committee can sign.', due: r.due, action: 'See the numbers', path: '/promote/directors' });
  return out;
}

export function promote(app: FastifyInstance, { run, policy, whoAmI, setting, processes, year, drafts }: Ctx) {
  const review = async (sql: Sql, me: number) => reviewOf(await processes(sql, me));
  const openYears = async (sql: Sql) => (await sql<{ y: number }>('select y::int from generate_series(app.this_year() + 1, app.this_year() + 3) y where app.radar_open(y::int) order by y', [])).map((r) => r.y);
  const PEOPLE = (scope: Scope) => `select v.person_id ${FROM(scope)}`;
  /** How many people move to each level in one January: from history if it has happened, from the radar if not. */
  const moves = async (sql: Sql, scope: Scope, y: number, from: 'history' | 'radar', unit: number | null = null) => spread(await sql(from === 'history' ? 'select * from app.moves($1, $2, $3, $4)'
    : `select c.next_level as level, count(*)::int as n from promotion_case c join coverage v on v.person_id = c.person_id and v.viewer_id = app.actor() and case when $3 then v.hr when $2 then v.direct else v.leads end where c.radar_year = $1 and c.outcome in ('on the radar', 'promoted') and ($4::int is null or exists (select 1 from directory d join unit_closure k on k.unit_id = d.unit_id and k.ancestor_id = $4 where d.person_id = c.person_id)) group by 1`, [y, scope === 'directs', scope === 'coverage', unit]));
  const levelsOf = async (sql: Sql, people: string, args: unknown[] = []) => spread(await sql(`select d.level, count(*)::int as n from directory d where d.person_id in (${people}) group by 1`, args));
  const seen = (me: number, person: number, action: string, layer: 'data' | 'feature' | 'ai' = 'data') => ({ actor: me, action, subject: person, purpose: 'promote' as const, layer });
  const caseOf = async (sql: Sql, id: number) => { const [c] = await sql<{ person: number; year: number; outcome: string; by: number; name: string; to: Level }>('select c.person_id as person, c.radar_year as year, c.outcome, c.nominated_by as by, p.name, c.next_level as to from promotion_case c join person p on p.id = c.person_id where c.id = $1', [id]); if (!c) throw new Missing(); return c; };
  const inReview = (y: number, open: number[]) => !open.includes(y);

  app.get<{ Querystring: Record<string, string> }>('/api/promote', (req) => run(req, 'promote', async (sql, me): Promise<PromotePage> => {
    const who = await whoAmI(sql, me), scope = pickScope(who, req.query.scope), scopes = scopesOf(who);
    if (!policy.forGroup({ actor: me, action: 'case.read', relation: scope === 'coverage' ? 'hr' : 'leads', purpose: 'promote', layer: 'data' })) throw new Missing();
    const r = await review(sql, me), open = await openYears(sql), next = r.status === 'open' ? r.year + 1 : year() + 1; // a review can run past New Year
    const y = Number(req.query.year) >= next && Number(req.query.year) <= next + 2 ? Number(req.query.year) : next;
    const people = PEOPLE(scope), levels = await levelsOf(sql, people);
    let earlier = LEVELS.map(() => 0);
    for (let k = next; k < y; k++) { const m = await moves(sql, scope, k, 'radar'); earlier = earlier.map((n, i) => n + m[i]!); }
    const bars = []; for (const k of [y - 2, y - 1, y]) bars.push({ year: k, levels: await moves(sql, scope, k, k < next ? 'history' : 'radar') });
    const size = 50, page = Math.max(1, Number(req.query.page) || 1);
    const from = `from directory d ${JOINS} where c.radar_year = $1 and d.person_id in (${people}) and c.outcome in ('on the radar', 'promoted', 'not promoted', 'not eligible', 'declined')`;
    const rows = await sql<Raw>(`with waits as materialized (select * from app.waits_at($1)) select ${COLUMNS} ${from} order by (c.outcome = 'on the radar') desc, d.rank desc, d.name limit ${size} offset ${(page - 1) * size}`, [y]);
    const [n] = await sql<{ n: number }>(`with waits as (select null::int as case_id) select count(*)::int as n ${from}`, [y]);
    const hr = scope === 'coverage' && policy.forGroup({ actor: me, action: 'eligibility_reason.read', relation: 'hr', purpose: 'promote', layer: 'data' });
    const reasons = hr ? new Map((await sql<{ id: number; reason: string }>('select case_id as id, reason from eligibility_reason where case_id = any ($1)', [rows.map((x) => x.case)])).map((x) => [x.id, x.reason])) : null;
    const considered = open.includes(y) && scope !== 'coverage' ? await sql<PromotePage['considered'][number]>(`select d.person_id as id, d.name, d.no, d.directs, d.total, d.level, ($2::text[])[d.rank] as to, d.unit, x.radar_year as year, x.outcome, (select count(*)::int from sponsorship s where s.case_id = x.id) as sponsors
      from (select distinct on (c.person_id) c.* from promotion_case c where c.radar_year < $1 order by c.person_id, c.radar_year desc) x join directory d on d.person_id = x.person_id and x.outcome in ('taken off', 'declined', 'not eligible', 'not promoted')
      where d.person_id in (${people}) and d.level <> 'Managing Director' and not exists (select 1 from promotion_case c where c.person_id = d.person_id and c.radar_year > app.this_year() and c.outcome = 'on the radar') order by d.rank desc, d.name limit 50`, [y, LEVELS.slice(1)]) : [];
    const asks = await sql<PromotePage['asks'][number]>("select c.id as case, p.name, c.next_level as to, c.radar_year as year, b.name as by from sponsorship s join promotion_case c on c.id = s.case_id and c.outcome = 'on the radar' join person p on p.id = c.person_id join person b on b.id = c.nominated_by where s.sponsor_id = $1 and s.answer = 'asked' order by c.id", [me]);
    const [a] = await sql<{ unit: string; ready: number }>('select u.name as unit, count(w.case_id) filter (where w.ready and w.unit_id = u.id)::int as ready from unit_leader l join org_unit u on u.id = l.unit_id left join app.waits_at($1) w on true where l.person_id = app.actor() and upper_inf(l.during) and u.kind <> \'firm\' group by u.id order by 2 desc limit 1', [next]);
    return {
      year: y, years: [next, next + 1, next + 2].map((k) => ({ year: k, state: open.includes(k) ? 'Open' : r.status === 'done' ? 'Final' : 'In review' })), due: y === next && !open.includes(y) ? r.due : null, needed: await setting<number>(sql, 'confirmedSponsorsNeeded'), scope, scopes, shape: shape(levels, earlier, bars[2]!.levels), moves: bars,
      rows: rows.map(finish(inReview(y, open), who.name)).map((x) => (reasons ? { ...x, reason: reasons.get(x.case) ?? null } : x)), total: n!.n, page, size, considered, asks, toApprove: r.status === 'open' && a ? a : null, committee: who.roles.includes('committee'),
    };
  }));

  // ---------- One case ----------
  const full = async (sql: Sql, me: number, ids: number[]): Promise<(CaseFull & { by_: number })[]> => {
    const { name } = await whoAmI(sql, me);
    const open = await openYears(sql);
    const [y] = await sql<{ y: number }>('select radar_year as y from promotion_case where id = $1', [ids[0]]);
    if (!y) throw new Missing();
    const rows = await sql<Raw & { why: string; next: string; by_: number }>(`with waits as materialized (select * from app.waits_at($2)) select ${COLUMNS}, coalesce(f.why, '') as why, coalesce(f.next_scope, '') as next, c.nominated_by as by_ from directory d ${JOINS} where c.id = any ($1) order by array_position($1, c.id)`, [ids, y.y]);
    const sponsors = await sql<Sponsor & { case: number }>(`select s.case_id as case, d.person_id as id, d.name, d.job, d.level, s.relationship as knows, s.answer, s.note, ${['strength', 'development'].map((k) => `(select coalesce(json_agg(l.label order by l.label), '[]') from sponsorship_term t join list_term l on l.id = t.term_id where t.case_id = s.case_id and t.sponsor_id = s.sponsor_id and t.kind = '${k}') as ${k === 'strength' ? 'strengths' : 'development'}`).join(', ')}
      from sponsorship s join directory d on d.person_id = s.sponsor_id where s.case_id = any ($1) order by (s.answer = 'confirmed') desc, (s.answer = 'asked') desc, d.name`, [ids]);
    return rows.map((r) => ({ ...(finish(inReview(r.year, open), name)(r) as CaseRow & { why: string; next: string; by_: number }), sponsors: sponsors.filter((s) => s.case === r.case).map(({ case: _c, ...s }) => s) }));
  };
  app.get<{ Querystring: { cases?: string } }>('/api/promote/compare', (req) => run(req, 'compare', async (sql, me): Promise<CaseFull[]> => {
    const ids = [...new Set((req.query.cases ?? '').split(',').map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 4);
    if (!ids.length) throw new Missing();
    for (const id of ids) await policy.require({ ...seen(me, (await caseOf(sql, id)).person, 'case.read'), purpose: 'compare' }, sql);
    return (await full(sql, me, ids)).map(({ by_: _b, ...c }) => c);
  }));
  const casePage = async (sql: Sql, me: number, id: number): Promise<CasePage> => {
    const at = await caseOf(sql, id);
    await policy.require(seen(me, at.person, 'case.read'), sql);
    const [c] = await full(sql, me, [id]);
    if (!c) throw new Missing();
    const { by_: _b, ...rest } = c, open = await openYears(sql);
    const may = (await policy.decide(seen(me, at.person, 'case.write', 'feature'), sql)).effect === 'allow' && c.outcome === 'on the radar';
    const suggested = may && (await policy.decide({ ...seen(me, at.person, 'network.suggest', 'feature') }, sql)).effect === 'allow' ? await sql<CasePage['suggested'][number]>(`select id, name, level, why from (select distinct on (d.person_id) d.person_id as id, d.name, d.level, d.rank, x.why, x.n from (
        select gp.person_id as id, 'Named on a goal' as why, 1 as n from goal_partner gp join goal g on g.id = gp.goal_id where g.person_id = $1 and gp.person_id is not null
        union all select f.giver_id, 'Gave feedback', 2 from feedback f where f.subject_id = $1 and extract(year from f.given_on) >= $3) x join directory d on d.person_id = x.id
      where d.person_id <> app.actor() and app.sponsor_problem($1, d.person_id, $4) is null and not exists (select 1 from sponsorship s where s.case_id = $2 and s.sponsor_id = d.person_id) order by d.person_id, x.n) y order by n, rank desc, name limit 5`, [at.person, id, year() - 1, at.by]) : [];
    return { ...rest, canEdit: may && (c.form !== 'complete' || open.includes(c.year)), needed: await setting<number>(sql, 'confirmedSponsorsNeeded'), openYears: open, suggested };
  };
  app.get<{ Params: { id: string } }>('/api/promote/case/:id', (req) => run(req, 'promote', (sql, me) => casePage(sql, me, Number(req.params.id))));
  /** Checks that this leader may change this case, does the work, and returns the page as it now stands. */
  const change = (req: Parameters<typeof run>[0], id: number, work: (sql: Sql, c: Awaited<ReturnType<typeof caseOf>>) => Promise<unknown>, action = 'case.write') => run(req, 'promote', async (sql, me) => {
    const c = await caseOf(sql, id);
    await policy.require(seen(me, c.person, action, 'feature'), sql);
    await work(sql, c);
    return casePage(sql, me, id);
  });
  const LONG = { type: 'string', maxLength: 4000 };
  const closed = () => new Says('This form is with the leaders who approve. It can change again if they send it back.');
  app.put<{ Params: { id: string }; Body: { why: string; next: string; submit?: boolean } }>('/api/promote/case/:id', body({ why: LONG, next: LONG, submit: { type: 'boolean' } }, ['why', 'next']), (req) => change(req, Number(req.params.id), async (sql) => {
    const b = req.body;
    if (b.submit && (!b.why.trim() || !b.next.trim())) throw new Says('Both boxes need a few words first');
    const done = await sql("update promotion_form set why = $2, next_scope = $3, status = case when $4 then 'complete' when $2 || $3 = '' then 'not started' else 'draft' end where case_id = $1 returning case_id", [Number(req.params.id), b.why.trim(), b.next.trim(), Boolean(b.submit)]);
    if (!done.length) throw closed();
  }));
  app.post<{ Params: { id: string }; Body: { what: 'off' | 'back' | 'move'; year?: number } }>('/api/promote/case/:id/radar', body({ what: { enum: ['off', 'back', 'move'] }, year: { type: 'integer' } }, ['what']), (req) => change(req, Number(req.params.id), async (sql, c) => {
    const { what, year: to } = req.body;
    if (what === 'move' && !(await openYears(sql)).includes(to ?? 0)) throw new Says('That year is not open');
    if (what === 'move' && (await sql('select 1 from promotion_case where person_id = $1 and radar_year = $2', [c.person, to])).length) throw new Says(`${c.name} already has a place on the ${to} radar`);
    const done = await sql(what === 'move' ? 'update promotion_case set radar_year = $2 where id = $1 returning id' : 'update promotion_case set outcome = $2 where id = $1 returning id', [Number(req.params.id), what === 'move' ? to : what === 'off' ? 'taken off' : 'on the radar']);
    if (!done.length) throw new Says(`Nominations for January ${c.year} are closed`);
  }, 'case.nominate'));
  const KNOWS = { enum: ['client', 'partner', 'advisor or mentor', 'colleague', 'other'] };
  app.post<{ Params: { id: string }; Body: { person: number; knows: Knows } }>('/api/promote/case/:id/sponsors', body({ person: ID, knows: KNOWS }), (req) => change(req, Number(req.params.id), async (sql, c) => {
    const [w] = await sql<{ why: string | null }>('select app.sponsor_problem($1, $2, $3) as why', [c.person, req.body.person, c.by]);
    if (w!.why) throw new Says(w!.why);
    if (!(await sql('insert into sponsorship (case_id, sponsor_id, relationship) values ($1, $2, $3) on conflict do nothing returning case_id', [Number(req.params.id), req.body.person, req.body.knows])).length) throw new Says('They have already been asked');
  }));
  app.put<{ Params: { id: string; person: string }; Body: { knows: Knows } }>('/api/promote/case/:id/sponsors/:person', body({ knows: KNOWS }), (req) => change(req, Number(req.params.id), async (sql) => {
    if (!(await sql("update sponsorship set relationship = $3 where case_id = $1 and sponsor_id = $2 and answer = 'asked' returning case_id", [Number(req.params.id), Number(req.params.person), req.body.knows])).length) throw new Says('The sponsor has already answered');
  }));
  app.delete<{ Params: { id: string; person: string } }>('/api/promote/case/:id/sponsors/:person', (req) => change(req, Number(req.params.id), (sql) => sql('delete from sponsorship where case_id = $1 and sponsor_id = $2', [Number(req.params.id), Number(req.params.person)])));
  app.get<{ Params: { id: string }; Querystring: { for?: string } }>('/api/promote/case/:id/draft', async (req): Promise<Drafted> => {
    const section = req.query.for === 'next' ? 'next' : 'why';
    const d = (await drafts(req, [section], async (sql, me) => {
      const c = await caseOf(sql, Number(req.params.id));
      await policy.require(seen(me, c.person, 'case.write', 'feature'), sql);
      await policy.require({ ...seen(me, c.person, 'case.draft', 'ai'), purpose: 'review_draft' }, sql);
      return { person: c.person, year: year(), who: { name: c.name, first: c.name.split(' ')[0]!, to: c.to } };
    }))[section];
    if (!d) throw new Says('There is not enough evidence to draft from yet');
    return d;
  });
  app.post<{ Body: { people: number[]; year: number } }>('/api/promote/nominate', body({ people: { type: 'array', minItems: 1, maxItems: 50, uniqueItems: true, items: ID }, year: { type: 'integer' } }), (req) => run(req, 'promote', async (sql, me) => {
    const { people, year: y } = req.body;
    if (!(await openYears(sql)).includes(y)) throw new Says(`Nominations for January ${y} are not open`);
    const cases: number[] = [];
    for (const p of people) {
      await policy.require(seen(me, p, 'case.nominate', 'feature'), sql);
      const [d] = await sql<{ name: string; level: Level; on: number | null }>("select d.name, d.level, (select c.radar_year from promotion_case c where c.person_id = d.person_id and c.outcome = 'on the radar' and c.radar_year > app.this_year() limit 1) as on from directory d where d.person_id = $1", [p]);
      if (d!.level === 'Managing Director') throw new Says(`${d!.name} is already at the top level`);
      if (d!.on) throw new Says(`${d!.name} is already on the ${d!.on} radar`);
      const [n] = await sql<{ id: number | null }>('select app.nominate($1, $2) as id', [p, y]);
      if (!n!.id) throw new Says(`${d!.name} already has a place on the ${y} radar`);
      cases.push(n!.id);
    }
    return { cases };
  }));

  // ---------- Sponsors ----------
  const mineAsSponsor = async (sql: Sql, me: number, id: number) => {
    await policy.require({ actor: me, action: 'sponsorship.answer', subject: null, purpose: 'promote', layer: 'feature', facts: { sponsor: true } }, sql);
    const [s] = await sql<Omit<SponsorPage, 'terms' | 'picks' | 'strengths' | 'development'> & { business: string; leads: boolean }>(`select c.id as case, json_build_object('id', d.person_id, 'name', d.name, 'job', d.job) as person, c.next_level as to, c.radar_year as year, b.name as by, s.relationship as knows, s.answer, coalesce(s.note, '') as note, c.outcome <> 'on the radar' as final, d.directs > 0 as leads,
      (select u.name from unit_closure k join org_unit u on u.id = k.ancestor_id where k.unit_id = d.unit_id and u.kind = 'business') as business from sponsorship s join promotion_case c on c.id = s.case_id join directory d on d.person_id = c.person_id join person b on b.id = c.nominated_by where s.case_id = $1 and s.sponsor_id = $2`, [id, me]);
    if (!s) throw new Missing();
    return s;
  };
  app.get<{ Params: { id: string } }>('/api/promote/sponsor/:id', (req) => run(req, 'promote', async (sql, me): Promise<SponsorPage> => {
    const { business, leads, ...s } = await mineAsSponsor(sql, me, Number(req.params.id));
    const terms = await sql<Term>(`select id, label, meaning, section from list_term where list = 'strengths-and-development' and status = 'active' and valid_from <= app.today() and (valid_to is null or valid_to >= app.today()) and (scope->>'business' is null or scope->>'business' = $1) and (scope->>'audience' = 'everyone' or $2) order by section, scope->>'business' nulls first, label`, [business, leads]);
    const picked = await sql<{ id: number; kind: string }>('select term_id as id, kind from sponsorship_term where case_id = $1 and sponsor_id = $2', [s.case, me]);
    return { ...s, terms, picks: await setting<number>(sql, 'maximumPicks'), strengths: picked.filter((p) => p.kind === 'strength').map((p) => p.id), development: picked.filter((p) => p.kind === 'development').map((p) => p.id) };
  }));
  const PICKS = { type: 'array', maxItems: 3, uniqueItems: true, items: ID };
  app.post<{ Params: { id: string }; Body: { answer: 'confirmed' | 'declined'; knows: Knows; strengths: number[]; development: number[]; note?: string } }>('/api/promote/sponsor/:id', body({ answer: { enum: ['confirmed', 'declined'] }, knows: KNOWS, strengths: PICKS, development: PICKS, note: { type: 'string', maxLength: 1000 } }, ['answer', 'knows', 'strengths', 'development']), (req) => run(req, 'promote', async (sql, me) => {
    const b = req.body, s = await mineAsSponsor(sql, me, Number(req.params.id));
    if (s.final) throw new Says('This nomination is settled');
    const c = await caseOf(sql, s.case), [w] = await sql<{ why: string | null }>('select app.sponsor_problem($1, $2, $3) as why', [c.person, me, c.by]);
    if (w!.why) throw new Says(w!.why); // they may have become the manager since they were asked
    await sql('update sponsorship set answer = $3, relationship = $4, note = $5 where case_id = $1 and sponsor_id = $2', [s.case, me, b.answer, b.knows, b.note?.trim() || null]);
    await sql('delete from sponsorship_term where case_id = $1 and sponsor_id = $2', [s.case, me]);
    if (b.answer === 'confirmed') for (const [kind, ids] of [['strength', b.strengths], ['development', b.development]] as const) for (const t of ids) await sql('insert into sponsorship_term values ($1, $2, $3, $4)', [s.case, me, t, kind]);
    return {};
  }));

  // ---------- HR ----------
  app.put<{ Params: { id: string }; Body: { eligible: boolean; reason?: string } }>('/api/promote/case/:id/eligible', body({ eligible: { type: 'boolean' }, reason: { ...SHORT, minLength: 0, pattern: '' } }, ['eligible']), (req) => run(req, 'promote', async (sql, me) => {
    const c = await caseOf(sql, Number(req.params.id)), b = req.body, id = Number(req.params.id);
    await policy.require(seen(me, c.person, 'eligibility.set', 'feature'), sql);
    if (!['on the radar', 'not eligible'].includes(c.outcome)) throw new Says('This nomination is settled');
    await sql('insert into eligibility (case_id, eligible, set_by) values ($1, $2, app.actor()) on conflict (case_id) do update set eligible = excluded.eligible, set_by = excluded.set_by', [id, b.eligible]);
    await sql('delete from eligibility_reason where case_id = $1', [id]);
    if (!b.eligible && b.reason?.trim()) await sql('insert into eligibility_reason values ($1, $2)', [id, b.reason.trim()]);
    return {};
  }));

  // ---------- Approving a slate ----------
  app.get<{ Querystring: { unit?: string } }>('/api/promote/approve', (req) => run(req, 'promote', async (sql, me): Promise<ApprovePage> => {
    await policy.require({ actor: me, action: 'case.approve', subject: null, purpose: 'promote', layer: 'feature' }, sql);
    const r = await review(sql, me), y = r.year + 1;
    const mine = await sql<{ id: number; name: string; ready: number }>("select u.id, u.name, (select count(*)::int from app.waits_at($1) w where w.unit_id = u.id and w.ready) as ready from unit_leader l join org_unit u on u.id = l.unit_id where l.person_id = app.actor() and upper_inf(l.during) and u.kind <> 'firm' order by (select count(*) from unit_closure c where c.unit_id = u.id), u.id", [y]);
    const u = mine.find((x) => x.id === Number(req.query.unit)) ?? mine.find((x) => x.ready) ?? mine[0];
    if (!u) throw new Missing();
    const people = 'select v.person_id from coverage v join directory d on d.person_id = v.person_id join unit_closure k on k.unit_id = d.unit_id and k.ancestor_id = $1 where v.viewer_id = app.actor() and v.leads';
    const rows = await sql<Raw>(`with waits as materialized (select * from app.waits_at($2)) select ${COLUMNS}, x.decision from directory d ${JOINS} left join case_decision x on x.case_id = c.id and x.unit_id = $1 where w.unit_id = $1 and w.ready order by d.rank desc, d.name`, [u.id, y]);
    const below = await sql<{ unit: string; leader: string; n: number }>(`select u.name as unit, ${LEADERS('u.id')} as leader, count(*)::int as n from app.waits_at($2) w join unit_closure k on k.unit_id = w.unit_id and k.ancestor_id = $1 join org_unit u on u.id = w.unit_id where w.unit_id <> $1 and w.ready group by u.id order by u.name`, [u.id, y]);
    const [late] = await sql<{ managers: number; hr: number }>(`select count(*) filter (where f.status is distinct from 'complete')::int as managers, count(*) filter (where f.status = 'complete' and e.eligible is null)::int as hr from promotion_case c left join promotion_form f on f.case_id = c.id left join eligibility e on e.case_id = c.id where c.radar_year = $2 and c.outcome = 'on the radar' and c.person_id in (${people})`, [u.id, y]);
    const signed = await sql<{ decision: Decision; n: number; on: string }>('select x.decision, count(*)::int as n, max(x.signed_on)::text as on from case_decision x join promotion_case c on c.id = x.case_id where x.unit_id = $1 and c.radar_year = $2 and x.signed_on is not null group by 1', [u.id, y]);
    const above = await sql<{ id: number; name: string; leader: string; left: number }>(`select u.id, u.name, ${LEADERS('u.id')} as leader, (select count(*)::int from app.waits_at($2) w join unit_closure b on b.unit_id = w.unit_id and b.ancestor_id = u.id where w.ready) as left from unit_closure k join org_unit u on u.id = k.ancestor_id and u.kind <> 'firm' where k.unit_id = $1 and u.id <> $1 and exists (select 1 from unit_leader l where l.unit_id = u.id) order by (select count(*) from unit_closure c where c.unit_id = u.id) desc`, [u.id, y]);
    const levels = await levelsOf(sql, people, [u.id]), all = await moves(sql, 'organization', y, 'radar', u.id);
    const coming = rows.map((x) => x.to).concat((await sql<{ to: Level }>('select c.next_level as to from promotion_case c join case_decision x on x.case_id = c.id and x.unit_id = $1 where c.radar_year = $2 and c.outcome = \'on the radar\' and x.decision = \'approve\' and x.signed_on is not null', [u.id, y])).map((x) => x.to));
    const [committee] = await sql<{ on: string | null }>('select max(on_date)::text as on from committee_signoff where radar_year = $1', [y]);
    const n = (d: Decision) => signed.find((x) => x.decision === d)?.n ?? 0, directors = all[4]!;
    const mineDone = rows.length === 0 && signed.length > 0;
    return {
      unit: { id: u.id, name: u.name }, mine: mine.map(({ id, name }) => ({ id, name })), year: y, due: r.due, needed: await setting<number>(sql, 'confirmedSponsorsNeeded'), people: levels.reduce((a, b) => a + b, 0), shape: shape(levels, LEVELS.map(() => 0), LEVELS.map((l) => coming.filter((t) => t === l).length)),
      rows: rows.map(finish(true, (await whoAmI(sql, me)).name)), lastYear: (await moves(sql, 'organization', y - 1, 'history', u.id)).reduce((a, b) => a + b, 0), below, withManagers: late!.managers, withHr: late!.hr,
      chain: [{ key: 'hr1', name: 'HR', detail: late!.hr ? `Still checking ${late!.hr}` : 'Checked everyone', state: late!.hr ? 'open' : 'done' }, { key: 'me', name: 'You', detail: u.name, state: mineDone ? 'done' : 'open' }, ...above.map((x, i) => ({ key: String(x.id), name: x.leader, detail: x.name, state: mineDone && !x.left ? ('done' as const) : mineDone && i === 0 ? ('open' as const) : ('waiting' as const) })),
        ...(directors ? [{ key: 'oc', name: 'Operating committee', detail: `${directors} Managing Director ${directors === 1 ? 'move' : 'moves'}`, state: committee!.on ? ('done' as const) : ('waiting' as const) }] : []), { key: 'hr2', name: 'HR', detail: 'Signs off. Managers then tell people', state: r.status === 'done' ? 'done' : 'waiting' }],
      done: signed.length ? { approve: n('approve'), 'send back': n('send back'), decline: n('decline'), on: signed.map((x) => x.on).sort().at(-1)! } : null,
    };
  }));
  const mustLead = async (sql: Sql, me: number, unit: number) => {
    await policy.require({ actor: me, action: 'case.approve', subject: null, purpose: 'promote', layer: 'feature' }, sql);
    if (!(await sql<{ ok: boolean }>('select app.leads_unit($1) as ok', [unit]))[0]!.ok) throw new Missing();
    const r = await review(sql, me);
    if (r.status !== 'open') throw new Says(r.status === 'done' ? 'HR has signed off promotions' : 'Promotion review has not opened yet');
    return r.year + 1;
  };
  app.post<{ Body: { unit: number; cases: number[]; decision: Decision | null } }>('/api/promote/decide', body({ unit: ID, cases: { type: 'array', minItems: 1, maxItems: 5000, uniqueItems: true, items: ID }, decision: { enum: ['approve', 'send back', 'decline', null] } }), (req) => run(req, 'promote', async (sql, me) => {
    const { unit, cases, decision } = req.body, y = await mustLead(sql, me, unit);
    for (const p of await sql<{ id: number }>('select distinct person_id as id from promotion_case where id = any ($1)', [cases])) await policy.require(seen(me, p.id, 'case.decide', 'feature'), sql);
    const [n] = await sql<{ n: number }>('select app.decide($1, $2, $3, $4) as n', [unit, y, cases, decision]);
    if (decision && n!.n !== cases.length) throw new Says('Some of these have moved on. Reload to see where they are.');
    return { decided: n!.n };
  }));
  app.post<{ Body: { unit: number } }>('/api/promote/approve', body({ unit: ID }), (req) => run(req, 'promote', async (sql, me) => {
    const y = await mustLead(sql, me, req.body.unit);
    const [done] = await sql<{ why: string | null }>('select app.approve_slate($1, $2) as why', [req.body.unit, y]);
    if (done!.why) throw new Says(done!.why);
    return {};
  }));

  // ---------- The operating committee ----------
  const committeePage = async (sql: Sql, me: number): Promise<DirectorsPage> => {
    await policy.require({ actor: me, action: 'directors.read', subject: null, purpose: 'promote', layer: 'data' }, sql);
    const r = await review(sql, me), y = r.year + 1;
    const rows = await sql<DirectorsPage['rows'][number]>('select unit_id as id, business, leader, people, today, last_january as last, moving, waiting from app.director_numbers($1)', [y]);
    const [s] = await sql<{ by: string; on: string }>('select p.name as by, s.on_date::text as on from committee_signoff s join person p on p.id = s.signed_by where s.radar_year = $1', [y]);
    return { year: y, due: r.due, rows, signed: s ?? null, canSign: r.status === 'open' && (await policy.decide({ actor: me, action: 'directors.sign', subject: null, purpose: 'promote', layer: 'feature' }, sql)).effect === 'allow' };
  };
  app.get('/api/promote/directors', (req) => run(req, 'promote', committeePage));
  app.post<{ Body: { act: 'sign' | 'send back'; unit?: number } }>('/api/promote/directors', body({ act: { enum: ['sign', 'send back'] }, unit: ID }, ['act']), (req) => run(req, 'promote', async (sql, me) => {
    await policy.require({ actor: me, action: 'directors.sign', subject: null, purpose: 'promote', layer: 'feature' }, sql);
    const r = await review(sql, me), y = r.year + 1;
    if (r.status !== 'open') throw new Says('Promotion review is not open');
    const [done] = req.body.act === 'sign' ? await sql<{ why: string | null }>('select app.sign_directors($1) as why', [y]) : await sql<{ why: string | null }>('select app.send_back_directors($1, $2) as why', [req.body.unit ?? 0, y]);
    if (done!.why) throw new Says(done!.why);
    return committeePage(sql, me);
  }));
}
