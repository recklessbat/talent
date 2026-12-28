import type { FastifyInstance } from 'fastify';
import type { Sql } from '@talent/db';
import { FROM, ID, Missing, ROW, SHORT, Says, TEXT, body, like, pickScope, scopesOf, type Ctx } from './ctx.ts';
import type { CascadePage, GoalView, MyGoals, NextYear, RosterRow, TeamGoals } from './contract.ts';

const CATEGORY = { enum: ['Leadership', 'Technical', 'Stakeholder and client'] } as const;
const STATUS = { enum: ['Not started', 'On track', 'Behind', 'Met', 'Not met', 'Moved'] } as const;

/** Goals with everything behind them, for one person and year. */
export const goalsFor = (sql: Sql, person: number, year: number) => sql<GoalView>(`select g.id, g.year, g.text, g.category, g.source, g.status, o.set_by_name as "setBy",
    (select coalesce(json_agg(json_build_object('id', c.id, 'on', c.on_date, 'by', p.name, 'text', c.text) order by c.on_date desc, c.id desc), '[]') from check_in c join person p on p.id = c.author_id where c.goal_id = g.id) as "checkIns",
    (select coalesce(json_agg(coalesce(p.name, x.client) order by 1), '[]') from goal_partner x left join person p on p.id = x.person_id where x.goal_id = g.id) as partners,
    (select coalesce(json_agg(json_build_object('id', e.id, 'source', e.source, 'text', e.excerpt, 'on', e.pinned_on, 'mine', e.pinned_by = app.actor()) order by e.pinned_on desc), '[]') from evidence e where e.goal_id = g.id) as pinned
  from goal g left join lateral (select p.name as set_by_name from objective ob join person p on p.id = ob.set_by where ob.id = g.objective_id) o on true
  where g.person_id = $1 and g.year = $2 order by g.id`, [person, year]);

export function goals(app: FastifyInstance, { run, policy, today, year, whoAmI, setting }: Ctx) {
  const nextOpen = async (sql: Sql) => today().slice(5) >= (await setting<string>(sql, 'nextYearGoalsFrom'));
  const plan = async (sql: Sql, person: number, y: number) => (await sql<{ sent: string; agreed: string | null; by: string | null }>('select sent_on::text as sent, agreed_on::text as agreed, p.name as by from goal_plan g left join person p on p.id = g.agreed_by where g.person_id = $1 and g.year = $2', [person, y]))[0] ?? null;

  app.get('/api/goals/mine', (req) => run(req, 'browse', async (sql, me): Promise<MyGoals> => {
    const who = await whoAmI(sql, me);
    const [boss] = await sql<{ name: string | null }>('select manager as name from directory where person_id = $1', [me]);
    return { year: year(), goals: await goalsFor(sql, me, year()), manager: boss?.name ?? null, nextOpen: await nextOpen(sql), scopes: scopesOf(who).filter((s) => s !== 'coverage'), leads: who.directs > 0 };
  }));

  app.get<{ Querystring: { scope?: string; q?: string; behind?: string; page?: string; year?: string } }>('/api/goals/team', (req) => run(req, 'browse', async (sql, me): Promise<TeamGoals> => {
    const who = await whoAmI(sql, me);
    const scope = pickScope(who, req.query.scope);
    const y = Number(req.query.year) === year() + 1 ? year() + 1 : year();
    const size = 25, page = Math.max(1, Number(req.query.page) || 1);
    const args = [like(req.query.q), y, req.query.behind === 'yes'];
    const from = `${FROM(scope)} and ($1::text is null or d.name ilike '%' || $1 || '%') and ($2::int is not null) and (not $3::boolean or exists (select 1 from goal g where g.person_id = d.person_id and g.year = $2 and g.status = 'Behind'))`;
    const rows = await sql<RosterRow & TeamGoals['rows'][number]>(`select ${ROW}, (select coalesce(json_agg(json_build_object('id', g.id, 'text', g.text, 'status', g.status, 'source', g.source) order by g.id), '[]') from goal g where g.person_id = d.person_id and g.year = $2) as goals,
        (select json_build_object('on', c.on_date, 'by', p.name, 'text', c.text) from check_in c join goal g on g.id = c.goal_id join person p on p.id = c.author_id where g.person_id = d.person_id and g.year = $2 order by c.on_date desc, c.id desc limit 1) as latest,
        (select case when g.agreed_on is not null then 'Agreed' else 'Sent to you' end from goal_plan g where g.person_id = d.person_id and g.year = $2) as plan
      from (select d.* ${from} order by d.name, d.person_id limit ${size} offset ${(page - 1) * size}) d order by d.name, d.person_id`, args);
    const [n] = await sql<{ n: number }>(`select count(*)::int as n ${from}`, args);
    const [sum] = await sql<{ all: number; behind: number; met: number }>(`select count(*)::int as all, count(*) filter (where g.status = 'Behind')::int as behind, count(*) filter (where g.status = 'Met')::int as met from goal g where g.year = $1 and g.person_id in (select d.person_id ${FROM(scope)})`, [y]);
    return { year: y, thisYear: year(), nextOpen: await nextOpen(sql), rows, total: n!.n, page, size, sum: sum!, scopes: scopesOf(who), scope };
  }));

  app.get<{ Params: { id: string }; Querystring: { year?: string } }>('/api/goals/person/:id', (req) => run(req, 'browse', async (sql, me) => {
    const id = Number(req.params.id);
    await policy.require({ actor: me, action: 'goal.read', subject: id, purpose: 'browse', layer: 'data' }, sql);
    return goalsFor(sql, id, Number(req.query.year) || year());
  }));

  const about = async (sql: Sql, id: number) => { const [g] = await sql<{ person: number; year: number }>('select person_id as person, year from goal where id = $1', [id]); if (!g) throw new Missing(); return g; };
  app.post<{ Body: { person?: number; year: number; text: string; category: string; partners?: number[]; objective?: number; source?: 'firm' | 'organization' } }>('/api/goals', body({ person: ID, year: { type: 'integer' }, text: SHORT, category: CATEGORY, partners: { type: 'array', maxItems: 5, items: ID }, objective: ID, source: { enum: ['firm', 'organization'] } }, ['year', 'text', 'category']), (req) => run(req, 'browse', async (sql, me) => {
    const b = req.body, person = b.person ?? me;
    if (b.year !== year() && !(b.year === year() + 1 && (await nextOpen(sql)))) throw new Says(`Goals for ${b.year} are not open yet`);
    await policy.require({ actor: me, action: 'goal.write', subject: person, purpose: 'browse', layer: 'data' }, sql);
    const [g] = await sql<{ id: number }>('insert into goal (person_id, year, text, category, source, objective_id, status) values ($1, $2, $3, $4, $5, (select id from objective where id = $6 and year = $2), $7) returning id', [person, b.year, b.text.trim(), b.category, b.objective && b.source ? b.source : person === me ? 'self' : 'manager', b.objective ?? null, b.year === year() ? 'On track' : 'Not started']);
    for (const p of new Set(b.partners ?? [])) if (p !== person) await sql('insert into goal_partner (goal_id, person_id) values ($1, $2)', [g!.id, p]);
    return goalsFor(sql, person, b.year);
  }));
  app.patch<{ Params: { id: string }; Body: { text?: string; category?: string; status?: string } }>('/api/goals/:id', body({ text: SHORT, category: CATEGORY, status: STATUS }, []), (req) => run(req, 'browse', async (sql, me) => {
    const g = await about(sql, Number(req.params.id));
    await policy.require({ actor: me, action: 'goal.write', subject: g.person, purpose: 'browse', layer: 'data' }, sql);
    if (!(await sql('update goal set text = coalesce($2, text), category = coalesce($3, category), status = coalesce($4, status) where id = $1 returning id', [req.params.id, req.body.text?.trim() ?? null, req.body.category ?? null, req.body.status ?? null])).length) throw new Says('Goals from earlier years cannot change');
    return goalsFor(sql, g.person, g.year);
  }));
  app.delete<{ Params: { id: string } }>('/api/goals/:id', (req) => run(req, 'browse', async (sql, me) => {
    const g = await about(sql, Number(req.params.id));
    await policy.require({ actor: me, action: 'goal.write', subject: g.person, purpose: 'browse', layer: 'data' }, sql);
    if (!(await sql('delete from goal where id = $1 returning id', [req.params.id])).length) throw new Says('Only a goal for next year that is not agreed yet can be taken out');
    return goalsFor(sql, g.person, g.year);
  }));
  app.post<{ Params: { id: string }; Body: { text: string; status?: string } }>('/api/goals/:id/check-ins', body({ text: TEXT, status: STATUS }, ['text']), (req) => run(req, 'browse', async (sql, me) => {
    const g = await about(sql, Number(req.params.id));
    await policy.require({ actor: me, action: 'checkin.write', subject: g.person, purpose: 'browse', layer: 'data' }, sql);
    await sql('insert into check_in (goal_id, author_id, on_date, text) values ($1, $2, $3, $4)', [req.params.id, me, today(), req.body.text.trim()]);
    if (req.body.status) await sql('update goal set status = $2 where id = $1 and status <> $2', [req.params.id, req.body.status]);
    return goalsFor(sql, g.person, g.year);
  }));
  app.post<{ Params: { id: string }; Body: { source: string; text: string } }>('/api/goals/:id/evidence', body({ source: { enum: ['email', 'message', 'document'] }, text: TEXT }), (req) => run(req, 'browse', async (sql, me) => {
    const g = await about(sql, Number(req.params.id));
    await policy.require({ actor: me, action: 'evidence.pin', subject: g.person, purpose: 'browse', layer: 'data' }, sql);
    await sql("insert into evidence (person_id, pinned_by, pinned_on, source, source_ref, excerpt, goal_id) values ($1, $2, $3, $4, 'pasted by hand', $5, $6)", [g.person, me, today(), req.body.source, req.body.text.trim(), req.params.id]);
    return goalsFor(sql, g.person, g.year);
  }));
  app.delete<{ Params: { id: string } }>('/api/evidence/:id', (req) => run(req, 'browse', async (sql) => {
    const [e] = await sql<{ person: number; year: number }>('select e.person_id as person, g.year from evidence e join goal g on g.id = e.goal_id where e.id = $1', [req.params.id]);
    if (!e || !(await sql('delete from evidence where id = $1 returning id', [req.params.id])).length) throw new Missing();
    return goalsFor(sql, e.person, e.year);
  }));

  // ---------- Next year ----------
  const next = async (sql: Sql, me: number): Promise<NextYear> => {
    const y = year() + 1;
    if (!(await nextOpen(sql))) throw new Says(`Goals for ${y} open in December`);
    const kept = await goalsFor(sql, me, y);
    const has = new Set(kept.map((g) => g.text));
    // Plain rules, not AI: goals set above, work that moved, and focus areas still open. Each one says where it came from.
    const above = await sql<{ id: number; text: string; category: string; by: string; unit: string; kind: string }>(`select o.id, o.text, o.category, p.name as by, u.name as unit, u.kind from objective o join org_unit u on u.id = o.unit_id join person p on p.id = o.set_by
      where o.year = $1 and o.set_by <> app.actor() and o.unit_id in (select c.ancestor_id from unit_closure c join directory d on d.unit_id = c.unit_id where d.person_id = app.actor()) order by u.kind = 'firm', o.id desc limit 6`, [y]);
    const left = await sql<{ id: number; text: string; category: string; status: string }>("select id, text, category, status from goal where person_id = app.actor() and year = $1 and status in ('Moved', 'Behind', 'Not met') order by id", [y - 1]);
    const open = await sql<{ id: number; term: string }>("select t.id, l.label as term from thread t join list_term l on l.id = t.term_id where t.person_id = app.actor() and t.status <> 'closed'");
    const ideas: NextYear['ideas'] = [
      ...left.map((g) => ({ key: `goal-${g.id}`, text: g.text, category: g.category, because: g.status === 'Moved' ? `Moved from ${y - 1}` : `Not finished in ${y - 1}` })),
      ...open.map((t) => ({ key: `focus-${t.id}`, text: `Show clear progress on ${t.term.toLowerCase()}`, category: 'Leadership', because: 'A focus area that is still open' })),
      ...above.map((o) => ({ key: `objective-${o.id}`, text: o.text, category: o.category, because: o.kind === 'firm' ? 'A firm goal' : `Set by ${o.by} for ${o.unit}`, objective: o.id, source: (o.kind === 'firm' ? 'firm' : 'organization') as 'firm' | 'organization' })),
    ].filter((x) => !has.has(x.text));
    const [boss] = await sql<{ name: string | null }>('select manager as name from directory where person_id = $1', [me]);
    return { year: y, kept, ideas, plan: await plan(sql, me, y), manager: boss?.name ?? null };
  };
  app.get('/api/goals/next', (req) => run(req, 'browse', next));
  app.post<{ Body: { act: 'send' | 'agree'; person?: number } }>('/api/goals/plan', body({ act: { enum: ['send', 'agree'] }, person: ID }, ['act']), (req) => run(req, 'browse', async (sql, me) => {
    const y = year() + 1, who = req.body.person ?? me;
    if (!(await nextOpen(sql))) throw new Says(`Goals for ${y} open in December`);
    await policy.require({ actor: me, action: `goal_plan.${req.body.act}`, subject: who, purpose: 'browse', layer: 'feature' }, sql);
    const [n] = await sql<{ n: number }>('select count(*)::int as n from goal where person_id = $1 and year = $2', [who, y]);
    if (!n!.n) throw new Says('Keep at least one goal first');
    if (req.body.act === 'send') await sql('insert into goal_plan (person_id, year, sent_on) values ($1, $2, $3) on conflict (person_id, year) do update set sent_on = excluded.sent_on where goal_plan.agreed_on is null', [me, y, today()]);
    else if (!(await sql('update goal_plan set agreed_on = $3, agreed_by = $4 where person_id = $1 and year = $2 and agreed_on is null returning year', [who, y, today(), me])).length) throw new Says('These goals have not been sent yet, or they are already agreed');
    return plan(sql, who, y);
  }));

  // ---------- Setting goals for an organization ----------
  const cascade = async (sql: Sql, me: number): Promise<CascadePage> => {
    const who = await whoAmI(sql, me);
    if (!who.directs) throw new Missing();
    const y = (await nextOpen(sql)) ? year() + 1 : year();
    const start = await sql<CascadePage['start'][number]>(`select o.id, o.text, o.category, case when u.kind = 'firm' then 'The firm' else p.name end as from from objective o join org_unit u on u.id = o.unit_id join person p on p.id = o.set_by
      where o.year = $1 and o.set_by <> $2 and (u.kind = 'firm' or o.set_by in (select leader_id from hierarchy where person_id = $2)) order by u.kind <> 'firm', o.id`, [y, me]);
    const teams = await sql<CascadePage['teams'][number]>('select d.person_id as id, d.name, d.unit, d.total from coverage v join directory d on d.person_id = v.person_id where v.viewer_id = app.actor() and v.direct order by d.total desc, d.name');
    const sent = await sql<CascadePage['sent'][number]>(`select o.id, o.text, o.category, (select count(*)::int from goal g where g.objective_id = o.id) as people, (select coalesce(json_agg(d.name order by d.name), '[]') from goal g join directory d on d.person_id = g.person_id where g.objective_id = o.id and d.manager_id = $2) as teams from objective o where o.year = $1 and o.set_by = $2 order by o.id desc`, [y, me]);
    return { year: y, start, teams, sent, unit: who.name };
  };
  app.get('/api/goals/cascade', (req) => run(req, 'browse', cascade));
  app.post<{ Body: { text: string; category: string; parent?: number; teams: { leader: number; how: 'adapt' | 'as written' }[] } }>('/api/goals/cascade', body({ text: SHORT, category: CATEGORY, parent: ID, teams: { type: 'array', minItems: 1, maxItems: 40, items: { type: 'object', additionalProperties: false, required: ['leader', 'how'], properties: { leader: ID, how: { enum: ['adapt', 'as written'] } } } } }, ['text', 'category', 'teams']), (req) => run(req, 'browse', async (sql, me) => {
    const b = req.body, y = (await nextOpen(sql)) ? year() + 1 : year();
    for (const t of b.teams) await policy.require({ actor: me, action: 'goal.cascade', subject: t.leader, purpose: 'browse', layer: 'feature' }, sql);
    await sql('select * from app.cascade($1, $2, $3, (select id from objective where id = $4 and year = $1), $5::jsonb)', [y, b.text.trim(), b.category, b.parent ?? null, JSON.stringify([...new Map(b.teams.map((t) => [t.leader, t])).values()])]);
    return cascade(sql, me);
  }));
}
