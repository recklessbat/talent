import type { FastifyInstance } from 'fastify';
import { LEVELS, RATINGS, type RatingValue } from '@talent/core';
import type { Sql } from '@talent/db';
import { FROM, ID, like, Missing, pickScope, ROW, Says, scopesOf, body, type Ctx } from './ctx.ts';
import type { CalibratePage, CalibrateRow, Counts, Look, Need, Process, Scope, SignPage, SignUnit } from './contract.ts';

type Round = { round: 'mid' | 'final'; year: number; open: boolean; due: string };
/** The round being worked on: whichever is open, or else the last one that was. */
export function roundOf(year: Process[]): Round {
  const mid = year.find((p) => p.name === 'Mid-year ratings')!, final = year.find((p) => p.name === 'Final ratings')!;
  const at = final.status !== 'open' && mid.status === 'open' ? mid : final;
  return { round: at === mid ? 'mid' : 'final', year: at.year, open: at.status === 'open', due: at.due };
}
const none = (): Counts => ({ Standout: 0, Achiever: 0, 'Needs Improvement': 0 });
const RATED = 'join rating t on t.person_id = d.person_id and t.year = $1 and t.round = $2';
const LEADS = '(select l.person_id from unit_leader l where l.unit_id = u.id and upper_inf(l.during))';
const UNIT = `select u.id, u.name, (select string_agg(p.name, ' and ' order by p.name) from person p where p.id in ${LEADS}) as leader, s.on_date::text as on, (select p.name from person p where p.id = s.signed_by) as by from org_unit u left join rating_signoff s on s.unit_id = u.id and s.year = $1 and s.round = $2`;
type UnitRow = { id: number; name: string; leader: string; on: string | null; by: string | null };
const unit = (u: UnitRow, canSendBack: boolean): SignUnit => ({ id: u.id, name: u.name, leader: u.leader, signed: u.on ? { by: u.by!, on: u.on } : null, canSendBack: canSendBack && Boolean(u.on) });
/** The units this person signs for, highest first. */
const mine = (sql: Sql, r: Round) => sql<UnitRow & { waiting: number }>(`${UNIT.replace('select u.id,', 'select (select count(*)::int from app.unsigned_below(u.id, $1, $2)) as waiting, u.id,')} where app.actor() in ${LEADS} order by (select count(*) from unit_closure c where c.unit_id = u.id), u.id`, [r.year, r.round]);

/** What Home says about signing off. */
export async function signNeed(sql: Sql, year: Process[]): Promise<Need | null> {
  const r = roundOf(year);
  if (!r.open) return null;
  const todo = (await mine(sql, r)).find((u) => !u.on);
  if (!todo) return null;
  return { title: `${r.round === 'mid' ? 'Mid-year' : 'Final'} ratings`, detail: todo.waiting ? `${todo.name} is waiting for ${todo.waiting === 1 ? 'one leader' : `${todo.waiting} leaders`} below you.` : `${todo.name} is ready for you to sign off.`, due: r.due, action: 'Open Calibrate', path: '/calibrate' };
}

/** People whose goals or shared feedback point one way and whose rating points the other. Plain rules over records the leader can already read; it never suggests a rating. */
async function looks(sql: Sql, r: Round, scope: Scope, countries: string[]): Promise<Look[]> {
  if (!countries.length) return [];
  return sql<Look>(`with who as materialized (select d.person_id, d.name, t.what, t.how ${FROM(scope, RATED)} and d.country = any ($3) and app.rating_free(d.person_id, $1, $2)),
      goals as (select g.person_id, count(*)::int as n, count(*) filter (where g.status = 'Met')::int as met, count(*) filter (where g.status in ('Behind', 'Not met'))::int as behind,
        json_agg(g.text || ': ' || lower(g.status) order by g.id) as all_of, json_agg(g.text || ': ' || lower(g.status) order by g.id) filter (where g.status in ('Behind', 'Not met')) as late from goal g join who using (person_id) where g.year = $1 group by 1),
      said as (select f.subject_id as person_id, count(distinct f.id) filter (where t.kind = 'strength')::int as good, count(distinct f.id) filter (where t.kind = 'development')::int as grow,
        json_agg(distinct p.name || ' picked ' || l.label) filter (where t.kind = 'strength') as good_of, json_agg(distinct p.name || ' picked ' || l.label) filter (where t.kind = 'development') as grow_of
        from feedback f join who on who.person_id = f.subject_id join feedback_term t on t.feedback_id = f.id join list_term l on l.id = t.term_id and l.section = 'How' join person p on p.id = f.giver_id
        where f.visibility = 'both' and f.given_on >= make_date($1, 1, 1) and f.given_on < make_date($1 + 1, 1, 1) group by 1)
    select x.person, x.name, x.aspect, x.way, x.says, x.sources from (
      select person_id as person, name, 'What' as aspect, 'low' as way, 'All ' || n || ' goals are met' as says, all_of as sources from who join goals using (person_id) where what <> 'Standout' and n >= 4 and met = n
      union all select person_id, name, 'What', 'high', behind || ' of ' || n || ' goals are behind', late from who join goals using (person_id) where what = 'Standout' and behind >= 2
      union all select person_id, name, 'How', 'low', good || ' people named a How strength, and nobody named an area to develop', good_of from who join said using (person_id) where how <> 'Standout' and good >= 3 and grow = 0
      union all select person_id, name, 'How', 'high', grow || ' people named a How area to develop', grow_of from who join said using (person_id) where how = 'Standout' and grow >= 2 and grow > good) x
    where not exists (select 1 from rating_kept k where k.person_id = x.person and k.year = $1 and k.round = $2 and k.aspect = x.aspect) order by x.name, x.aspect desc`, [r.year, r.round, countries]);
}

export function calibrate(app: FastifyInstance, { run, policy, whoAmI, setting, processes, today }: Ctx) {
  const now = async (sql: Sql, me: number) => roundOf(await processes(sql, me));
  const targetFor = async (sql: Sql, n: number) => (n >= (await setting<number>(sql, 'targetSpreadFrom')) ? await setting<Counts>(sql, 'targetSpread') : null);
  const FIRST = (r: string) => `(select distinct on (c.person_id) c.person_id, c.what_was, c.how_was from rating_change c where c.year = $1 and c.round = $2 and not c.in_review and c.person_id in (${r}) order by c.person_id, c.id)`;

  app.get<{ Querystring: Record<string, string> }>('/api/calibrate', (req) => run(req, 'browse', async (sql, me): Promise<CalibratePage> => {
    const q = req.query, who = await whoAmI(sql, me), r = await now(sql, me);
    const scopes = scopesOf(who), scope = pickScope(who, q.scope, []);
    if (!policy.forGroup({ actor: me, action: 'rating.read', relation: scope === 'coverage' ? 'hr' : 'leads', purpose: 'browse', layer: 'data' })) throw new Missing();
    const by = q.by === 'city' || q.by === 'country' ? q.by : 'level';
    const cells = await sql<{ key: string; what: RatingValue | null; how: RatingValue | null; n: number }>(`select d.${by}::text as key, t.what, t.how, count(*)::int as n ${FROM(scope, `left ${RATED}`)} and d.manager_id is not null group by 1, 2, 3`, [r.year, r.round]);
    const what = none(), how = none(), groups = new Map<string, { key: string; what: Counts; how: Counts }>();
    let total = 0, unrated = 0;
    for (const c of cells) {
      const g = groups.get(c.key) ?? { key: c.key, what: none(), how: none() }; groups.set(c.key, g);
      total += c.n; if (!c.what || !c.how) unrated += c.n;
      if (c.what) { what[c.what] += c.n; g.what[c.what] += c.n; } if (c.how) { how[c.how] += c.n; g.how[c.how] += c.n; }
    }
    const order = (k: string) => (by === 'level' ? LEVELS.indexOf(k as never) : 0);
    const upTo = await setting<number>(sql, 'evidenceCheckUpTo');
    const countries = (await sql<{ c: string }>(`select distinct d.country::text as c ${FROM(scope)} order by 1`)).map((x) => x.c);
    const checked = scope === 'coverage' || !r.open || total > upTo ? [] : policy.countries({ actor: me, action: 'ai.nudge', relation: 'leads', purpose: 'browse', layer: 'ai' }, countries);
    const look = await looks(sql, r, scope, checked);
    const at = (t: string) => (t && RATINGS.includes(t as RatingValue) ? t : null);
    const [aspect, value] = (q.rated ?? '').split(':');
    const only = q.only === 'look' ? [...new Set(look.map((l) => l.person))] : null;
    const args = [r.year, r.round, like(q.q), q.level || null, q.country || null, aspect === 'What' ? at(value!) : null, aspect === 'How' ? at(value!) : null, only];
    const from = `${FROM(scope, `left ${RATED} left join rating m on m.person_id = d.person_id and m.year = $1 and m.round = 'mid'
        left join ${FIRST('select v.person_id from coverage v where v.viewer_id = app.actor()')} f on f.person_id = d.person_id`)} and d.manager_id is not null and ($3::text is null or d.name ilike '%' || $3 || '%' or d.no ilike $3 || '%') and ($4::text is null or d.level = $4) and ($5::text is null or d.country = $5)
        and ($6::text is null or t.what = $6) and ($7::text is null or t.how = $7) and ($8::int[] is null or d.person_id = any ($8)) ${q.only === 'changed' ? 'and f.person_id is not null and (t.what, t.how) is distinct from (f.what_was, f.how_was)' : ''}`;
    const size = 25, page = Math.max(1, Number(q.page) || 1);
    const canSet = r.open && scope !== 'coverage';
    const rows = await sql<Omit<CalibrateRow, 'look'>>(`select ${ROW}, t.what, t.how, ${r.round === 'final' ? 'm.what as "midWhat", m.how as "midHow"' : 'null as "midWhat", null as "midHow"'},
      case when f.person_id is not null and (t.what, t.how) is distinct from (f.what_was, f.how_was) then json_build_object('what', f.what_was, 'how', f.how_was) end as was, ${canSet ? `coalesce(t.state, 'open') = 'open' and app.rating_free(d.person_id, $1, $2)` : 'false'} as can ${from} order by d.name, d.person_id limit ${size} offset ${(page - 1) * size}`, args);
    const [n] = await sql<{ n: number }>(`select count(*)::int as n ${from}`, args);
    const [changed] = await sql<{ n: number }>(`select count(*)::int as n from ${FIRST(`select d.person_id ${FROM(scope)}`)} f join rating t on t.person_id = f.person_id and t.year = $1 and t.round = $2 where (t.what, t.how) is distinct from (f.what_was, f.how_was)`, [r.year, r.round]);
    const units = scope === 'coverage' ? (await sql<UnitRow>(`${UNIT} where exists (select 1 from unit_leader l where l.unit_id = u.id) and exists (select 1 ${FROM('coverage')} and d.unit_id = u.id) order by (s.on_date is null) desc, u.name`, [r.year, r.round])).map((u) => unit(u, false)) : [];
    const sign = scope === 'coverage' ? [] : await mine(sql, r), todo = sign.find((u) => !u.on);
    return {
      ...r, scope, scopes, total, unrated, what, how, target: await targetFor(sql, total), by, groups: [...groups.values()].sort((a, b) => order(a.key) - order(b.key) || a.key.localeCompare(b.key)),
      rows: rows.map((x) => ({ ...x, look: look.filter((l) => l.person === x.id) })), matched: n!.n, page, size, countries, checkedUpTo: upTo,
      look: checked.length ? { people: new Set(look.map((l) => l.person)).size, low: look.filter((l) => l.way === 'low').length, high: look.filter((l) => l.way === 'high').length } : null,
      changed: changed!.n, units, toSign: r.open && todo ? { id: todo.id, name: todo.name } : null, signed: !todo && sign[0]?.on ? sign[0].on : null,
    };
  }));

  const PICK = { enum: [...RATINGS] };
  app.post<{ Body: { people: number[]; what?: RatingValue; how?: RatingValue; was?: { what: RatingValue | null; how: RatingValue | null } } }>('/api/calibrate/rate', body({ people: { type: 'array', minItems: 1, maxItems: 200, uniqueItems: true, items: ID }, what: PICK, how: PICK, was: { type: 'object', additionalProperties: false, required: ['what', 'how'], properties: { what: { enum: [...RATINGS, null] }, how: { enum: [...RATINGS, null] } } } }, ['people']), (req) => run(req, 'calibrate', async (sql, me) => {
    const b = req.body, r = await now(sql, me);
    if (!b.what && !b.how) throw new Says('Pick a What or a How');
    if (!r.open) throw new Says('HR has closed ratings');
    for (const p of b.people) await policy.require({ actor: me, action: 'rating.set', subject: p, purpose: 'calibrate', layer: 'feature', facts: { ratingState: 'open' } }, sql);
    const had = await sql<{ id: number; name: string; what: RatingValue | null; how: RatingValue | null; rated: boolean; free: boolean }>('select d.person_id as id, d.name, t.what, t.how, t.person_id is not null as rated, app.rating_free(d.person_id, $2, $3) as free from directory d left join rating t on t.person_id = d.person_id and t.year = $2 and t.round = $3 where d.person_id = any ($1)', [b.people, r.year, r.round]);
    if (had.length !== b.people.length) throw new Missing();
    const held = had.filter((p) => !p.free);
    if (held.length) throw new Says(held.length === 1 ? `Ratings for ${held[0]!.name} are signed off` : `Ratings for ${held.length} of these people are signed off`);
    const [p] = had;
    const late = () => new Says(`Someone else just changed ${p!.name}. This is the latest.`);
    if (b.was && had.length === 1 && (p!.what !== b.was.what || p!.how !== b.was.how)) throw late();
    const old = had.filter((x) => x.rated).map((x) => x.id), fresh = had.filter((x) => !x.rated).map((x) => x.id);
    if (old.length) { const done = await sql('update rating set what = coalesce($4, what), how = coalesce($5, how), rater_id = app.actor() where person_id = any ($1) and year = $2 and round = $3 and (not $6 or (what, how) is not distinct from ($7, $8)) returning person_id', [old, r.year, r.round, b.what ?? null, b.how ?? null, Boolean(b.was) && old.length === 1, b.was?.what ?? null, b.was?.how ?? null]); if (done.length !== old.length) throw b.was ? late() : new Missing(); }
    for (const f of fresh) await sql("insert into rating (person_id, year, round, what, how, rater_id, state) values ($1, $2, $3, $4, $5, app.actor(), 'open')", [f, r.year, r.round, b.what ?? null, b.how ?? null]);
    return { changed: had.length };
  }));
  /** Puts back what I changed this round, unless someone changed it after me. */
  app.post('/api/calibrate/undo', (req) => run(req, 'calibrate', async (sql, me) => {
    const r = await now(sql, me);
    if (!r.open) throw new Says('HR has closed ratings');
    const back = await sql<{ id: number; what: RatingValue; how: RatingValue }>(`with last as (select distinct on (person_id) person_id, by_id from rating_change where year = $1 and round = $2 order by person_id, id desc),
        since as (select c.person_id, c.id, c.what_was, c.how_was, max(c.id) filter (where c.by_id <> app.actor()) over (partition by c.person_id) as other, c.by_id from rating_change c where c.year = $1 and c.round = $2)
      select distinct on (s.person_id) s.person_id as id, s.what_was as what, s.how_was as how from since s join last l using (person_id) join rating t on t.person_id = s.person_id and t.year = $1 and t.round = $2
      where l.by_id = app.actor() and s.by_id = app.actor() and s.id > coalesce(s.other, 0) and s.what_was is not null and s.how_was is not null and app.rating_free(s.person_id, $1, $2) and app.leads(s.person_id) order by s.person_id, s.id`, [r.year, r.round]);
    for (const p of back) await sql('update rating set what = $4, how = $5, rater_id = app.actor() where person_id = $1 and year = $2 and round = $3 and (what, how) is distinct from ($4, $5)', [p.id, r.year, r.round, p.what, p.how]);
    return { back: back.length };
  }));
  app.post<{ Body: { person: number; aspect: 'What' | 'How' } }>('/api/calibrate/keep', body({ person: ID, aspect: { enum: ['What', 'How'] } }), (req) => run(req, 'browse', async (sql, me) => {
    const r = await now(sql, me);
    await policy.require({ actor: me, action: 'rating.set', subject: req.body.person, purpose: 'calibrate', layer: 'feature', facts: { ratingState: 'open' } }, sql);
    await sql('insert into rating_kept values ($1, $2, $3, $4, app.actor(), $5) on conflict do nothing', [req.body.person, r.year, r.round, req.body.aspect, today()]);
    return {};
  }));

  // ---------- Signing off ----------
  app.get<{ Querystring: { unit?: string } }>('/api/calibrate/sign', (req) => run(req, 'browse', async (sql, me): Promise<SignPage> => {
    await policy.require({ actor: me, action: 'rating.sign', subject: null, purpose: 'browse', layer: 'feature' }, sql);
    const r = await now(sql, me), all = await mine(sql, r);
    const u = all.find((x) => x.id === Number(req.query.unit)) ?? all.find((x) => !x.on) ?? all[0];
    if (!u) throw new Missing();
    const IN = `select d.person_id from unit_closure c join directory d on d.unit_id = c.unit_id join coverage v on v.viewer_id = app.actor() and v.person_id = d.person_id and v.leads where c.ancestor_id = $3 and d.manager_id is not null`;
    const args = [r.year, r.round, u.id];
    const cells = await sql<{ what: RatingValue | null; how: RatingValue | null; w0: RatingValue | null; h0: RatingValue | null; n: number }>(`select t.what, t.how, case when f.person_id is null then t.what else f.what_was end as w0, case when f.person_id is null then t.how else f.how_was end as h0, count(*)::int as n
      from (${IN}) p left join rating t on t.person_id = p.person_id and t.year = $1 and t.round = $2 left join ${FIRST(IN)} f on f.person_id = p.person_id group by 1, 2, 3, 4`, args);
    const before = { what: none(), how: none() }, after = { what: none(), how: none() };
    let total = 0, missing = 0;
    for (const c of cells) { total += c.n; if (!c.what || !c.how) missing += c.n; if (c.what) after.what[c.what] += c.n; if (c.how) after.how[c.how] += c.n; if (c.w0) before.what[c.w0] += c.n; if (c.h0) before.how[c.h0] += c.n; }
    const CHANGED = `from ${FIRST(IN)} f join rating t on t.person_id = f.person_id and t.year = $1 and t.round = $2 join person p on p.id = f.person_id join person b on b.id = (select c.by_id from rating_change c where c.person_id = f.person_id and c.year = $1 and c.round = $2 order by c.id desc limit 1) where (t.what, t.how) is distinct from (f.what_was, f.how_was)`;
    const changes = await sql<SignPage['changes'][number]>(`select p.id, p.name, b.name as by, f.what_was as "whatWas", t.what, f.how_was as "howWas", t.how ${CHANGED} order by (b.id = app.actor()) desc, p.name limit 100`, args);
    const [n] = await sql<{ n: number }>(`select count(*)::int as n ${CHANGED}`, args);
    const above = await sql<UnitRow>(`${UNIT} join unit_closure up on up.ancestor_id = u.id and up.unit_id = $3 and up.unit_id <> up.ancestor_id where exists (select 1 from unit_leader l where l.unit_id = u.id) order by (select count(*) from unit_closure c where c.unit_id = u.id) desc`, args);
    const below = (await sql<UnitRow>(`${UNIT} where u.id <> $3 and exists (select 1 from unit_leader l where l.unit_id = u.id) and $3 = (select c.ancestor_id from unit_closure c where c.unit_id = u.id and c.ancestor_id <> u.id and exists (select 1 from unit_leader l where l.unit_id = c.ancestor_id)
      order by (select count(*) from unit_closure y where y.unit_id = c.ancestor_id) desc limit 1) order by u.name`, args)).map((x) => unit(x, r.open && !u.on));
    const waiting = below.filter((x) => !x.signed);
    const next = above.findIndex((x) => !x.on);
    return {
      unit: { id: u.id, name: u.name }, mine: all.map(({ id, name }) => ({ id, name })), round: r.round, year: r.year, due: r.due, total, target: await targetFor(sql, total), before, after, changes, changed: n!.n, below,
      chain: [{ key: 'me', name: u.leader, detail: u.name, state: u.on ? 'done' : 'open' }, ...above.map((x, i) => ({ key: String(x.id), name: x.leader, detail: x.name, state: x.on ? ('done' as const) : u.on && i === next ? ('open' as const) : ('waiting' as const) })), { key: 'hr', name: 'HR', detail: 'Closes ratings', state: !r.open ? 'done' : 'waiting' }],
      signed: u.on ? { by: u.by!, on: u.on } : null, canReopen: Boolean(u.on) && r.open && !above[0]?.on,
      waits: !r.open ? 'HR has closed ratings' : waiting.length ? `Waiting for ${waiting.length === 1 ? waiting[0]!.leader : `${waiting.length} leaders`} to sign first` : missing ? `${missing === 1 ? 'One person has' : `${missing} people have`} no What or How yet` : null,
    };
  }));
  for (const [act, fn] of [['sign', 'sign_ratings'], ['reopen', 'reopen_ratings']] as const)
    app.post<{ Body: { unit: number } }>(`/api/calibrate/${act}`, body({ unit: ID }), (req) => run(req, 'browse', async (sql, me) => {
      await policy.require({ actor: me, action: 'rating.sign', subject: null, purpose: 'browse', layer: 'feature' }, sql);
      const r = await now(sql, me);
      if (!r.open) throw new Says('HR has closed ratings');
      if (!(await sql('select 1 from unit_closure c join unit_leader l on l.unit_id = c.ancestor_id and upper_inf(l.during) and l.person_id = app.actor() where c.unit_id = $1 and ($2 or c.ancestor_id = $1)', [req.body.unit, act === 'reopen'])).length) throw new Missing();
      const [done] = await sql<{ why: string | null }>(`select app.${fn}($1, $2, $3) as why`, [req.body.unit, r.year, r.round]);
      if (done!.why) throw new Says(done!.why);
      return {};
    }));
}
