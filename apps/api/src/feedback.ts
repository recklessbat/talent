import type { FastifyInstance } from 'fastify';
import type { Sql } from '@talent/db';
import { FROM, ID, Missing, ROW, Says, TEXT, body, like, pickScope, scopesOf, type Ctx } from './ctx.ts';
import type { AskAbout, FeedbackAbout, FeedbackAsk, FeedbackItem, MyFeedback, RosterRow, TeamFeedback, Term, UpwardPage, UpwardYear } from './contract.ts';

const ITEM = `select f.id, f.given_on::text as on, f.text, g.name as from, s.name as about, f.relationship, f.visibility,
    (select coalesce(json_agg(l.label order by l.label), '[]') from feedback_term t join list_term l on l.id = t.term_id where t.feedback_id = f.id and t.kind = 'strength') as strengths,
    (select coalesce(json_agg(l.label order by l.label), '[]') from feedback_term t join list_term l on l.id = t.term_id where t.feedback_id = f.id and t.kind = 'development') as development, f.other_strength, f.other_development
  from feedback f join person g on g.id = f.giver_id join person s on s.id = f.subject_id`;
type Raw = FeedbackItem & { other_strength: string | null; other_development: string | null };
const tidy = ({ other_strength, other_development, ...f }: Raw): FeedbackItem => ({ ...f, strengths: [...f.strengths, ...(other_strength ? [other_strength] : [])], development: [...f.development, ...(other_development ? [other_development] : [])] });
export const feedbackOn = async (sql: Sql, person: number, year: number) => (await sql<Raw>(`${ITEM} where f.subject_id = $1 and extract(year from f.given_on) = $2 order by f.given_on desc, f.id desc`, [person, year])).map(tidy);

/** A manager's scores by year, from the one function that may read them. */
export async function upwardFor(sql: Sql, manager: number): Promise<UpwardYear[]> {
  const scores = await sql<{ year: number; shown: boolean; area: string; average: number | null; answered: number | null; asked: number | null }>('select * from app.upward($1)', [manager]);
  const themes = await sql<{ year: number; kind: string; label: string }>('select * from app.upward_themes($1)', [manager]);
  return [...new Set(scores.map((s) => s.year))].map((year) => {
    const mine = scores.filter((s) => s.year === year), say = (k: string) => themes.filter((t) => t.year === year && t.kind === k).map((t) => t.label);
    return { year, shown: mine[0]!.shown, answered: mine[0]!.answered, asked: mine[0]!.asked, scores: mine[0]!.shown ? mine.map(({ area, average }) => ({ area, average })) : [], strengths: say('strength'), development: say('development') };
  });
}
/** One number for a year, and only when every question behind it can be shown. */
const overall = (y: UpwardYear | undefined) => (y?.shown && y.scores.every((s) => s.average !== null) ? Math.round((y.scores.reduce((n, s) => n + s.average!, 0) / y.scores.length) * 10) / 10 : null);

export function feedback(app: FastifyInstance, { run, policy, today, year, whoAmI, setting }: Ctx) {
  const asks = (sql: Sql, id?: number) => sql<FeedbackAsk>(`select r.id, a.name as from, json_build_object('id', b.id, 'name', b.name) as about, r.prompt, g.text as goal, r.on_date::text as on, r.asked_by = r.about_id as self
    from feedback_request r join person a on a.id = r.asked_by join person b on b.id = r.about_id left join goal g on g.id = r.goal_id where r.to_id = app.actor() and r.status = 'asked' and ($1::int is null or r.id = $1) order by r.on_date desc, r.id desc`, [id ?? null]);

  app.get('/api/feedback/mine', (req) => run(req, 'browse', async (sql, me): Promise<MyFeedback> => {
    const who = await whoAmI(sql, me);
    return {
      year: year(), received: (await sql<Raw>(`${ITEM} where f.subject_id = $1 order by f.given_on desc, f.id desc limit 60`, [me])).map(tidy), given: (await sql<Raw>(`${ITEM} where f.giver_id = $1 order by f.given_on desc, f.id desc limit 30`, [me])).map(tidy), asks: await asks(sql),
      sent: await sql(`select r.id, t.name as to, b.name as about, r.status, r.on_date::text as on from feedback_request r join person t on t.id = r.to_id join person b on b.id = r.about_id where r.asked_by = $1 order by r.on_date desc, r.id desc limit 20`, [me]),
      scopes: scopesOf(who), leads: who.directs > 0,
    };
  }));

  app.get<{ Params: { id: string }; Querystring: { ask?: string } }>('/api/feedback/about/:id', (req) => run(req, 'browse', async (sql, me): Promise<FeedbackAbout> => {
    const id = Number(req.params.id);
    await policy.require({ actor: me, action: 'feedback.give', subject: id, purpose: 'browse', layer: 'data' }, sql);
    const [p] = await sql<FeedbackAbout['person'] & { leads: boolean; business: string }>(`select d.person_id as id, d.name, d.job, d.unit, d.directs > 0 as leads, (select u.name from unit_closure c join org_unit u on u.id = c.ancestor_id where c.unit_id = d.unit_id and u.kind = 'business') as business from directory d where d.person_id = $1`, [id]);
    if (!p) throw new Missing();
    const { leads, business, ...person } = p;
    const terms = await sql<Term>(`select id, label, meaning, section from list_term where list = 'strengths-and-development' and status = 'active' and valid_from <= app.today() and (valid_to is null or valid_to >= app.today())
      and (scope->>'business' is null or scope->>'business' = $1) and (scope->>'audience' = 'everyone' or $2) order by section, scope->>'business' nulls first, label`, [business, leads]);
    return { person, terms, picks: await setting<number>(sql, 'maximumPicks'), ask: req.query.ask ? ((await asks(sql, Number(req.query.ask)))[0] ?? null) : null };
  }));

  const PICKS = { type: 'array', maxItems: 3, uniqueItems: true, items: ID }, OTHER = { type: 'string', maxLength: 60 };
  app.post<{ Body: { about: number; text: string; relationship: string; visibility: string; strengths: number[]; development: number[]; otherStrength?: string; otherDevelopment?: string; ask?: number } }>('/api/feedback', body({ about: ID, text: TEXT, relationship: { enum: ['colleague', 'partner', 'client team'] }, visibility: { enum: ['employee', 'manager', 'both'] }, strengths: PICKS, development: PICKS, otherStrength: OTHER, otherDevelopment: OTHER, ask: ID }, ['about', 'text', 'relationship', 'visibility', 'strengths', 'development']), (req) => run(req, 'browse', async (sql, me) => {
    const b = req.body;
    await policy.require({ actor: me, action: 'feedback.give', subject: b.about, purpose: 'browse', layer: 'data' }, sql);
    if (b.strengths.length + (b.otherStrength?.trim() ? 1 : 0) > 3 || b.development.length + (b.otherDevelopment?.trim() ? 1 : 0) > 3) throw new Says('Pick up to three of each');
    const ask = b.ask ? (await sql<{ by: number }>("select asked_by as by from feedback_request where id = $1 and to_id = app.actor() and about_id = $2 and status = 'asked'", [b.ask, b.about]))[0] : undefined;
    const [f] = await sql<{ id: number }>('insert into feedback (giver_id, subject_id, relationship, given_on, text, visibility, requested_by, other_strength, other_development) values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning id', [me, b.about, b.relationship, today(), b.text.trim(), b.visibility, ask?.by ?? null, b.otherStrength?.trim() || null, b.otherDevelopment?.trim() || null]);
    for (const [kind, ids] of [['strength', b.strengths], ['development', b.development]] as const) for (const t of ids) await sql('insert into feedback_term (feedback_id, term_id, kind) values ($1, $2, $3)', [f!.id, t, kind]);
    if (ask) await sql("update feedback_request set status = 'answered' where id = $1", [b.ask]);
    return { id: f!.id };
  }));

  // ---------- Asking ----------
  app.get<{ Querystring: { about?: string } }>('/api/feedback/ask', (req) => run(req, 'browse', async (sql, me): Promise<AskAbout> => {
    const about = [...new Set((req.query.about ?? '').split(',').map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 20);
    const ids = about.length ? about : [me];
    for (const p of ids) await policy.require({ actor: me, action: 'feedback.request', subject: p, purpose: 'browse', layer: 'feature' }, sql);
    const suggest: number[] = [];
    for (const p of ids) if ((await policy.decide({ actor: me, action: 'network.suggest', subject: p, purpose: 'browse', layer: 'feature' }, sql)).effect === 'allow') suggest.push(p);
    // People already named on goals, then people who have given feedback before. Nobody is guessed from mail or calendars.
    const suggested = suggest.length ? await sql<AskAbout['suggested'][number]>(`select id, name, why from (
        select distinct on (p.id) p.id, p.name, x.why, x.rank from (
          select gp.person_id as id, 'Named on a goal' as why, 1 as rank from goal_partner gp join goal g on g.id = gp.goal_id where g.person_id = any ($1) and g.year = $2 and gp.person_id is not null
          union all select f.giver_id, 'Gave feedback before', 2 from feedback f where f.subject_id = any ($1) and extract(year from f.given_on) >= $2 - 1) x join person p on p.id = x.id
        where p.id <> all ($1) and p.id <> app.actor() and p.left_on is null and not exists (select 1 from feedback_request r where r.asked_by = app.actor() and r.to_id = p.id and r.about_id = any ($1) and r.status = 'asked') order by p.id, x.rank) y order by rank, name limit 8`, [suggest, year()]) : [];
    return { people: await sql('select person_id as id, name from directory where person_id = any ($1) order by name', [ids]), suggested, goals: ids.length === 1 ? await sql('select id, text from goal where person_id = $1 and year = $2 order by id', [ids[0], year()]) : [], self: ids.length === 1 && ids[0] === me };
  }));
  app.post<{ Body: { about: number[]; to: number[]; prompt?: string; goal?: number } }>('/api/feedback/ask', body({ about: { type: 'array', minItems: 1, maxItems: 20, items: ID }, to: { type: 'array', minItems: 1, maxItems: 20, items: ID }, prompt: { type: 'string', maxLength: 1000 }, goal: ID }, ['about', 'to']), (req) => run(req, 'browse', async (sql, me) => {
    const b = req.body;
    let n = 0;
    for (const p of new Set(b.about)) {
      await policy.require({ actor: me, action: 'feedback.request', subject: p, purpose: 'browse', layer: 'feature' }, sql);
      for (const t of new Set(b.to)) if (t !== p && t !== me) n += (await sql("insert into feedback_request (asked_by, about_id, to_id, prompt, goal_id, on_date) values ($1, $2, $3, $4, (select id from goal where id = $5 and person_id = $2), $6) on conflict (asked_by, about_id, to_id) where status = 'asked' do nothing returning id", [me, p, t, b.prompt?.trim() ?? '', b.goal ?? null, today()])).length;
    }
    if (!n) throw new Says('They have already been asked');
    return { sent: n };
  }));
  app.post<{ Params: { id: string } }>('/api/feedback/ask/:id/decline', (req) => run(req, 'browse', async (sql) => {
    if (!(await sql("update feedback_request set status = 'declined' where id = $1 and to_id = app.actor() and status = 'asked' returning id", [req.params.id])).length) throw new Missing();
    return {};
  }));

  // ---------- For leaders and HR ----------
  app.get<{ Querystring: { scope?: string; q?: string; thin?: string; page?: string } }>('/api/feedback/team', (req) => run(req, 'browse', async (sql, me): Promise<TeamFeedback> => {
    const who = await whoAmI(sql, me);
    const scope = pickScope(who, req.query.scope);
    const size = 25, page = Math.max(1, Number(req.query.page) || 1);
    const counts = `with got as (select f.subject_id, count(*) filter (where f.relationship = 'colleague')::int as colleague, count(*) filter (where f.relationship = 'partner')::int as partner, count(*) filter (where f.relationship = 'client team')::int as client, count(*)::int as n, max(f.given_on)::text as last
        from feedback f where f.given_on >= make_date($2, 1, 1) and f.given_on < make_date($2 + 1, 1, 1) and f.subject_id in (select d.person_id ${FROM(scope)}) group by 1),
      people as (select d.*, coalesce(got.colleague, 0) as colleague, coalesce(got.partner, 0) as partner, coalesce(got.client, 0) as client, coalesce(got.n, 0) as n, got.last from (select d.* ${FROM(scope)}) d left join got on got.subject_id = d.person_id where ($1::text is null or d.name ilike '%' || $1 || '%'))`;
    const args = [like(req.query.q), year()];
    const thin = req.query.thin === 'yes' ? 'where d.n < 2' : '';
    const rows = await sql<RosterRow & TeamFeedback['rows'][number]>(`${counts} select ${ROW}, d.colleague, d.partner, d.client, d.last from people d ${thin} order by d.name, d.person_id limit ${size} offset ${(page - 1) * size}`, args);
    const [n] = await sql<{ n: number; thin: number }>(`${counts} select count(*)::int as n, count(*) filter (where d.n < 2)::int as thin from people d`, args);
    return { year: year(), rows, total: thin ? n!.thin : n!.n, page, size, thin: n!.thin, scopes: scopesOf(who), scope };
  }));
  app.get<{ Params: { id: string } }>('/api/feedback/person/:id', (req) => run(req, 'browse', async (sql, me) => {
    const id = Number(req.params.id);
    await policy.require({ actor: me, action: 'feedback.read', subject: id, purpose: 'browse', layer: 'data', facts: { visibility: 'both' } }, sql);
    return feedbackOn(sql, id, year());
  }));
  app.get('/api/feedback/upward', (req) => run(req, 'browse', async (sql, me): Promise<UpwardPage> => {
    const who = await whoAmI(sql, me);
    if (!who.directs) throw new Missing();
    const leaders = await sql<{ id: number; name: string; job: string }>('select d.person_id as id, d.name, d.job from coverage v join directory d on d.person_id = v.person_id where v.viewer_id = app.actor() and v.direct and d.directs > 0 order by d.name');
    const out: UpwardPage['leaders'] = [];
    for (const l of leaders) { const y = await upwardFor(sql, l.id); out.push({ ...l, now: overall(y.find((x) => x.year === year())), before: overall(y.find((x) => x.year === year() - 1)) }); }
    return { mine: await upwardFor(sql, me), leaders: out, year: year(), scopes: scopesOf(who) };
  }));
}
