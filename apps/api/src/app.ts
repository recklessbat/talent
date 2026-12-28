import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import type pg from 'pg';
import { advance, blockers, checkSeason, close, dueOn, forCountry, LEVELS, opensOn, SeasonError, sendBack, sign, type Purpose, type Relation, type Role, type SeasonConfig, type SeasonState } from '@talent/core';
import { as, NotAllowed, Policy, STORY, type Sql } from '@talent/db';
import { readFileSync } from 'node:fs';
import { SORTS, type Home, type LensLink, type Me, type Need, type Persona, type Process, type Profile, type Roster, type RosterRow, type Scope, type SeasonAdmin, type SeasonView, type Shell, type UpwardYear } from './contract.ts';

const processes = (JSON.parse(readFileSync(new URL('../../../config/seasons.json', import.meta.url), 'utf8')) as { processes: { number: string; name: string; season: string; phase: string; lens: string }[] }).processes;

export interface Options {
  pool: pg.Pool;
  /** Turns a request into a person. The firm's single sign-on goes here. */
  identify: (req: FastifyRequest) => Promise<string | null> | string | null;
  today: () => string;
  /** Lists people to switch between. Development only. */
  personas?: boolean;
}

class Missing extends Error {}

export async function buildApp({ pool, identify, today, personas = false }: Options): Promise<FastifyInstance> {
  const app = Fastify({ logger: false, bodyLimit: 256 * 1024 });
  const policy = new Policy(pool);
  await policy.load();

  // The same short answer whether something is hidden or does not exist, so an error never gives anything away.
  app.setErrorHandler((e: Error & { statusCode?: number }, _req, reply) => {
    if (e instanceof NotAllowed || e instanceof Missing) return reply.code(404).send({ says: 'This is not available.' });
    if (e instanceof SeasonError) return reply.code(409).send({ says: e.message });
    if (e.statusCode === 401) return reply.code(401).send({ says: 'Please sign in.' });
    if (e.statusCode && e.statusCode < 500) return reply.code(e.statusCode).send({ says: 'That request was not understood.' });
    console.error(e);
    return reply.code(500).send({ says: 'Something went wrong. Nothing was changed.' });
  });

  const actor = async (req: FastifyRequest): Promise<number> => {
    const no = await identify(req);
    const { rows } = no ? await pool.query<{ id: number }>('select id from person where employee_no = $1 and left_on is null', [no]) : { rows: [] };
    if (!rows[0]) throw Object.assign(new Error('Not signed in'), { statusCode: 401 });
    return rows[0].id;
  };
  const run = async <T>(req: FastifyRequest, purpose: Purpose, work: (sql: Sql, me: number) => Promise<T>) => {
    const me = await actor(req);
    return as(pool, { actor: me, purpose, shown: { path: req.url } }, (sql) => work(sql, me));
  };

  const whoAmI = async (sql: Sql, me: number): Promise<Me> => {
    const [p] = await sql<Omit<Me, 'roles'>>(`select p.id, p.employee_no as no, p.name, a.job, a.level, a.city, count(*) filter (where h.depth = 1)::int as directs, count(h.person_id)::int as total
      from person p join assignment a on a.person_id = p.id and upper_inf(a.during) left join hierarchy h on h.leader_id = p.id where p.id = $1 group by p.id, a.id`, [me]);
    if (!p) throw new Missing();
    return { ...p, roles: (await policy.standing(sql, null)).roles };
  };

  // ---------- Seasons ----------
  interface Row { id: string; year: number; country: string | null; state: SeasonState; version: number; config: SeasonConfig }
  const seasonRows = (sql: Sql, id?: string, year?: number) => sql<Row>(`select s.id, s.year, s.country, s.state, s.version, (select c.config from season_config c where c.id = s.id order by c.version desc limit 1) as config
    from season s where ($1::text is null or s.id = $1) and ($2::int is null or s.year = $2) order by s.year, s.id, s.country nulls first`, [id ?? null, year ?? null]);
  const live = (s: Row) => { const config = forCountry(s.config, s.country); return { config, state: advance(config, s.state, s.year, today()) }; };

  const yearFor = async (sql: Sql, me: number): Promise<Process[]> => {
    const [at] = await sql<{ country: string }>('select country from assignment where person_id = $1 and upper_inf(during)', [me]);
    const all = await seasonRows(sql);
    return processes.map((p) => {
      const mine = [...new Set(all.map((s) => s.year))].map((y) => all.find((s) => s.id === p.season && s.year === y && s.country === at!.country) ?? all.find((s) => s.id === p.season && s.year === y && s.country === null)!)
        .filter(Boolean).map((s) => {
          const { config, state } = live(s);
          const phase = config.phases.find((x) => x.id === p.phase)!;
          const st = state.phases[p.phase];
          return { number: p.number, name: p.name, lens: p.lens, year: s.year, opens: opensOn(phase, s.year), due: dueOn(phase, s.year), status: st === 'open' ? 'open' : st === 'done' ? 'done' : 'later' } as Process;
        });
      return mine.find((x) => x.status === 'open') ?? mine.find((x) => x.status === 'later' && x.opens >= today()) ?? mine.at(-1)!;
    });
  };

  app.get('/api/shell', (req) => run(req, 'browse', async (sql, me): Promise<Shell> => {
    const who = await whoAmI(sql, me);
    const year = await yearFor(sql, me);
    const leads = who.total > 0, hr = who.roles.includes('hr');
    const month = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' });
    const cycle = (name: string): LensLink => {
      const mine = year.filter((y) => y.lens === name);
      if (mine.some((y) => y.status === 'open')) return { name, path: null, state: 'open' };
      const next = mine.filter((y) => y.status === 'later').sort((a, b) => a.opens.localeCompare(b.opens))[0];
      return { name, path: null, state: 'later', ...(next ? { opens: month(next.opens) } : {}) };
    };
    // A lens links only once it is built. Until then it shows where it will be.
    const lenses: LensLink[] = [{ name: 'Home', path: '/', state: 'always' }];
    if (leads || hr) lenses.push({ name: 'Explore', path: '/explore', state: 'always' });
    lenses.push(cycle('Goals'), cycle('Feedback'));
    if (leads || hr) lenses.push(cycle('Calibrate'), cycle('Promote'));
    lenses.push(cycle('Evaluate'));
    if (hr || who.roles.includes('admin')) lenses.push({ name: 'Seasons', path: '/seasons', state: 'always' });
    return { me: who, lenses, year, today: today() };
  }));

  app.get('/api/home', (req) => run(req, 'browse', async (sql, me): Promise<Home> => {
    const who = await whoAmI(sql, me);
    const needs: Need[] = [];
    const year = await yearFor(sql, me);
    const writing = year.find((y) => y.name === 'Review writing');
    if (who.directs && writing?.status === 'open') {
      const [r] = await sql<{ left: number; all: number }>("select count(*)::int as all, count(*) filter (where not exists (select 1 from review r where r.person_id = d and r.year = $1 and r.kind = 'manager' and r.submitted_on is not null))::int as left from app.directs() d", [writing.year]);
      if (r!.left) needs.push({ title: 'Year-end reviews', detail: `${r!.all - r!.left} of ${r!.all} are written.`, due: writing.due, action: 'See your team', path: '/explore?scope=directs' });
    }
    const [asked] = await sql<{ n: number; name: string }>("select count(*)::int as n, min(p.name) as name from sponsorship s join promotion_case c on c.id = s.case_id join person p on p.id = c.person_id where s.sponsor_id = $1 and s.answer = 'asked'", [me]);
    if (asked?.n) needs.push({ title: asked.n === 1 ? 'A sponsor request' : `${asked.n} sponsor requests`, detail: asked.n === 1 ? `You were asked to sponsor ${asked.name}.` : `You were asked to sponsor ${asked.name} and ${asked.n - 1} more.`, due: null, action: 'Coming with Promote', path: '' });
    if (who.roles.includes('hr')) {
      for (const s of await seasonRows(sql)) {
        const { config, state } = live(s);
        const next = config.phases.find((p) => state.phases[p.id] === 'open' && p.gate?.signedBy === 'hr');
        if (next?.gate) needs.push({ title: `${next.name}${s.country ? `, ${s.country}` : ''}`, detail: `${next.gate.says}.`, due: dueOn(next, s.year), action: 'Open the season', path: `/seasons/${s.id}/${s.year}${s.country ? `/${s.country}` : ''}` });
      }
    }
    const notices = await sql<Home['notices'][number]>('select n.id, n.says, p.name as about, n.at::text from notice n left join person p on p.id = n.about_id where n.person_id = $1 and n.read_at is null order by n.at desc limit 5', [me]);
    const count = needs.length;
    return { headline: count === 0 ? 'Nothing needs you today' : count === 1 ? 'One thing needs you' : `${['', '', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'][count] ?? count} things need you`, needs, notices };
  }));

  // ---------- The roster ----------
  const PEOPLE = `select p.id, p.employee_no as no, p.name, a.job, a.level, a.city, a.country::text, p.hired_on::text as hired, u.name as unit, up.name as parent, m.name as manager, a.manager_id as "managerId",
      app.level_rank(a.level) as rank, a.unit_id
    from person p join assignment a on a.person_id = p.id and upper_inf(a.during) join org_unit u on u.id = a.unit_id left join org_unit up on up.id = u.parent_id left join person m on m.id = a.manager_id`;
  const DETAIL = (withRatings: boolean, from: string) => `select x.*, coalesce(s.on_::text, x.hired) as since, coalesce(s.event, 'hire') as "sinceWhy",
      (select count(*)::int from hierarchy h where h.leader_id = x.id and h.depth = 1) as directs, (select count(*)::int from hierarchy h where h.leader_id = x.id) as total
      ${withRatings ? ", (select coalesce(json_agg(json_build_object('year', r.year, 'what', r.what, 'how', r.how) order by r.year desc), '[]') from (select * from rating r where r.person_id = x.id and r.round = 'final' and r.state = 'locked' order by r.year desc limit 2) r) as ratings" : ''}
    from ${from} x left join lateral (select lower(a.during) as on_, a.event from assignment a where a.person_id = x.id and a.event in ('promotion', 'hire') order by lower(a.during) desc limit 1) s on true`;
  const SETS: Record<Scope, { set: string; relation: Relation }> = { directs: { set: 'app.directs()', relation: 'leads' }, organization: { set: 'app.led()', relation: 'leads' }, coverage: { set: 'app.hr()', relation: 'hr' } };

  app.get<{ Querystring: Record<string, string> }>('/api/roster', { schema: { querystring: { type: 'object', additionalProperties: false, properties: { scope: { enum: Object.keys(SETS) }, q: { type: 'string', maxLength: 80 }, level: { enum: [...LEVELS, ''] }, country: { type: 'string', maxLength: 2 }, sort: { enum: SORTS }, dir: { enum: ['asc', 'desc'] }, page: { type: 'integer', minimum: 1 } } } } },
    (req) => run(req, 'browse', async (sql, me): Promise<Roster> => {
      const who = await whoAmI(sql, me);
      const scopes: Scope[] = [...(who.directs ? (['directs'] as const) : []), ...(who.total > who.directs || who.roles.includes('leader') ? (['organization'] as const) : []), ...(who.roles.includes('hr') ? (['coverage'] as const) : [])];
      const scope = (scopes.includes(req.query.scope as Scope) ? req.query.scope : scopes[0]) as Scope | undefined;
      if (!scope) throw new Missing();
      const { set, relation } = SETS[scope];
      const showRatings = policy.forGroup({ actor: me, action: 'rating.read', relation, purpose: 'browse', layer: 'data' });
      const size = 25, page = Number(req.query.page ?? 1);
      const order = { name: 'x.name', level: 'x.rank', unit: 'x.unit', manager: 'x.manager', city: 'x.city', hired: 'x.hired' }[req.query.sort as 'name'] ?? 'x.name';
      const dir = req.query.dir === 'desc' ? 'desc' : 'asc';
      const args = [req.query.q?.trim() || null, req.query.level || null, req.query.country || null];
      const base = `(${PEOPLE} where p.id in (select ${set}))`;
      const match = '($1::text is null or x.name ilike \'%\' || $1 || \'%\' or x.no ilike $1 || \'%\') and ($2::text is null or x.level = $2) and ($3::text is null or x.country = $3)';
      const rows = await sql<RosterRow & { rank?: number; unit_id?: number }>(DETAIL(showRatings, `(select x.* from ${base} x where ${match} order by ${order} ${dir}, x.name, x.id limit ${size} offset ${(page - 1) * size})`) + ` order by ${order} ${dir}, x.name, x.id`, args);
      const [sum] = await sql<{ total: number }>(`select count(*)::int as total from ${base} x where ${match}`, args);
      const levels = await sql<{ level: Roster['levels'][number]['level']; n: number }>(`select x.level, count(*)::int as n from ${base} x where ${match} group by x.level, x.rank order by x.rank`, args);
      const countries = await sql<{ country: string }>(`select distinct x.country from ${base} x order by 1`);
      return { rows: rows.map(({ rank, unit_id, ...r }) => r), total: sum!.total, page, size, levels, countries: countries.map((c) => c.country), scopes };
    }));

  // ---------- One person ----------
  app.get<{ Params: { id: string } }>('/api/people/:id', { schema: { params: { type: 'object', properties: { id: { type: 'integer' } } } } }, (req) => run(req, 'e360', async (sql, me): Promise<Profile> => {
    const id = Number(req.params.id);
    const [person] = await sql<RosterRow>(DETAIL(false, `(${PEOPLE} where p.id = $1)`), [id]);
    if (!person) throw new Missing();
    const { rank, unit_id, ...clean } = person as RosterRow & { rank?: number; unit_id?: number };
    const at = await policy.standing(sql, id);
    // The E360 is for people who lead or cover someone. Everyone has their own Career view instead.
    if (!at.relations.some((r) => r === 'leads' || r === 'hr')) throw new Missing();
    const may = (action: string, facts = {}) => policy.answer({ actor: me, action, subject: id, purpose: 'e360', layer: 'data', facts }, at).effect === 'allow';
    const out: Profile = { person: clean };
    if (may('history.read')) {
      const jobs = await sql<{ on: string; event: string; level: string; unit: string; city: string; manager: string | null }>('select lower(a.during)::text as on, a.event, a.level, u.name as unit, a.city, m.name as manager from assignment a join org_unit u on u.id = a.unit_id left join person m on m.id = a.manager_id where a.person_id = $1 order by lower(a.during) desc', [id]);
      out.timeline = jobs.map((j) => ({ on: j.on, what: { hire: 'Joined the firm', promotion: `Promoted to ${j.level}`, transfer: `Moved to ${j.unit}`, 'new manager': `Started reporting to ${j.manager}`, move: `Moved to ${j.city}` }[j.event]!, detail: j.event === 'hire' ? `${j.level}, ${j.city}` : j.unit }));
      if (may('leave.read')) for (const l of await sql<{ from: string; to: string }>('select lower(during)::text as from, upper(during)::text as to from leave_period where person_id = $1', [id])) out.timeline.push({ on: l.from, what: 'Leave', detail: `Until ${l.to}` });
      out.timeline.sort((a, b) => b.on.localeCompare(a.on));
    }
    if (may('rating.read')) out.ratings = await sql("select year, what, how from rating where person_id = $1 and round = 'final' and state = 'locked' order by year desc limit 5", [id]);
    if (may('goal.read')) out.goals = await sql('select g.id, g.year, g.text, g.source, g.status, (select c.text from check_in c where c.goal_id = g.id order by c.on_date desc limit 1) as latest from goal g where g.person_id = $1 and g.year = (select max(year) from goal where person_id = $1) order by g.id', [id]);
    if (may('feedback.read', { visibility: 'both' })) out.themes = await sql('select l.label as term, t.kind, count(*)::int as n from feedback f join feedback_term t on t.feedback_id = f.id join list_term l on l.id = t.term_id where f.subject_id = $1 group by 1, 2 order by 3 desc, 1 limit 8', [id]);
    if (may('goal.read')) out.threads = await sql('select l.label as term, t.status, t.opened_year as opened, t.closed_year as closed, t.reopened_year as reopened from thread t join list_term l on l.id = t.term_id where t.person_id = $1 order by t.opened_year desc, 1', [id]);
    if (may('pay.read')) out.pay = await sql('select year, base, bonus, currency from pay where person_id = $1 order by year desc limit 5', [id]);
    if (person.directs && may('upward.read', { campaignClosed: true, enoughResponses: true })) {
      const scores = await sql<{ year: number; shown: boolean; area: string; average: number | null; answered: number | null; asked: number | null }>('select * from app.upward($1)', [id]);
      const themes = await sql<{ year: number; kind: string; label: string }>('select * from app.upward_themes($1)', [id]);
      out.upward = [...new Set(scores.map((s) => s.year))].map((year): UpwardYear => {
        const mine = scores.filter((s) => s.year === year), say = (k: string) => themes.filter((t) => t.year === year && t.kind === k).map((t) => t.label);
        return { year, shown: mine[0]!.shown, answered: mine[0]!.answered, asked: mine[0]!.asked, scores: mine[0]!.shown ? mine.map(({ area, average }) => ({ area, average })) : [], strengths: say('strength'), development: say('development') };
      });
    }
    // Notes are already limited to the ones this person wrote, was shared, or covers for HR.
    const notes = await sql<{ id: number; text: string | null; author: string; role: string; on: string; editor: string | null; edited_on: string | null; removed_on: string | null; mine: boolean }>(`select n.id, n.text, a.name as author, n.author_role as role, n.written_on::text as on, e.name as editor, n.edited_on::text, n.removed_on::text, n.author_id = app.actor() as mine
      from note n join person a on a.id = n.author_id left join person e on e.id = n.edited_by where n.subject_id = $1 order by n.written_on desc, n.id desc limit 40`, [id]);
    out.notes = notes.filter((n) => n.removed_on === null || n.mine || at.relations.includes('hr')).map((n) => ({ id: n.id, text: n.text, author: n.author, role: n.role, on: n.on, edited: n.editor ? { by: n.editor, on: n.edited_on! } : null, removed: n.removed_on !== null }));
    return out;
  }));

  // ---------- Seasons, for the people who run them ----------
  const names = async (sql: Sql, ids: number[]) => new Map((await sql<{ id: number; name: string }>('select id, name from person where id = any($1)', [ids])).map((p) => [p.id, p.name]));
  const view = async (sql: Sql, s: Row, roles: Role[]): Promise<SeasonView> => {
    const { config, state } = live(s);
    const [f] = await sql<{ facts: Record<string, number> }>('select app.season_facts($1, $2, $3) as facts', [s.id, s.year, s.country]);
    const known = Object.fromEntries(Object.entries(f!.facts).map(([k, n]) => [k, n === 0]));
    const who = await names(sql, [...state.signed, ...state.sentBack].map((x) => x.by));
    const runs = roles.includes('hr') || roles.includes('admin');
    return {
      id: s.id, name: config.name, accent: config.accent, kind: config.kind, owner: config.owner, year: s.year, country: s.country, version: s.version, status: state.status, sentBack: state.sentBack.map((x) => ({ to: config.phases.find((p) => p.id === x.to)?.name ?? x.to, by: who.get(x.by) ?? '', at: x.at })),
      canSendBack: roles.includes('hr') && state.status === 'open', canClose: runs && config.kind === 'season' && state.status !== 'closed' && config.phases.every((p) => state.phases[p.id] === 'done'),
      phases: config.phases.map((p) => {
        const done = p.gate && state.signed.find((x) => x.gate === p.gate!.id);
        const left = p.gate && !done ? blockers(config, state, p.gate.id, known).map((b) => (f!.facts[b] ? `${b}: ${f!.facts[b]!.toLocaleString('en-US')} to go` : b)) : [];
        return { id: p.id, name: p.name, opens: opensOn(p, s.year), due: dueOn(p, s.year), status: state.phases[p.id]!, lens: p.lens, ...(p.gate ? { gate: { id: p.gate.id, says: p.gate.says, signedBy: p.gate.signedBy, signed: done ? { by: who.get(done.by) ?? '', at: done.at } : null, left, mine: roles.includes(p.gate.signedBy) } } : {}) };
      }),
    };
  };
  const mustRun = async (sql: Sql) => { const { roles } = await policy.standing(sql, null); if (!roles.some((r) => r === 'hr' || r === 'admin')) throw new Missing(); return roles; };
  type SeasonParams = { Params: { id: string; year: string; country?: string } };
  const find = async (sql: Sql, p: SeasonParams['Params']) => { const s = (await seasonRows(sql, p.id, Number(p.year))).find((x) => (x.country ?? undefined) === (p.country || undefined)); if (!s) throw new Missing(); return s; };

  app.get('/api/seasons', (req) => run(req, 'browse', async (sql) => { const roles = await mustRun(sql); return Promise.all((await seasonRows(sql)).map((s) => view(sql, s, roles))); }));
  for (const tail of ['', '/:country']) {
    app.get<SeasonParams>(`/api/seasons/:id/:year${tail}`, (req) => run(req, 'browse', async (sql) => { const roles = await mustRun(sql); return view(sql, await find(sql, req.params), roles); }));
    app.post<SeasonParams & { Body: { act: 'sign' | 'send back' | 'close'; gate?: string; to?: string; confirm?: string; version: number } }>(`/api/seasons/:id/:year${tail}`,
      { schema: { body: { type: 'object', required: ['act', 'version'], additionalProperties: false, properties: { act: { enum: ['sign', 'send back', 'close'] }, gate: { type: 'string' }, to: { type: 'string' }, confirm: { type: 'string' }, version: { type: 'integer' } } } } },
      (req) => run(req, 'browse', async (sql, me) => {
        const roles = await mustRun(sql);
        await policy.require({ actor: me, action: 'gate.sign', subject: null, purpose: 'browse', layer: 'feature' }, sql);
        const s = await find(sql, req.params);
        const { config, state } = live(s);
        const at = `${today()}T${new Date().toISOString().slice(11)}`;
        const [f] = await sql<{ facts: Record<string, number> }>('select app.season_facts($1, $2, $3) as facts', [s.id, s.year, s.country]);
        const facts = Object.fromEntries(Object.entries(f!.facts).map(([k, n]) => [k, n === 0]));
        const next = req.body.act === 'sign' ? sign(config, state, s.year, { gate: req.body.gate ?? '', by: me, roles, at, facts }) : req.body.act === 'send back' ? sendBack(config, state, { to: req.body.to ?? '', by: me, at }) : close(config, state, req.body.confirm ?? '').state;
        const [moved] = await sql<{ ok: boolean }>('select app.move_season($1, $2, $3, $4, $5) as ok', [s.id, s.year, s.country, req.body.version, next]);
        if (!moved!.ok) throw new SeasonError('Someone else changed this season. Reload to see where it stands.');
        return view(sql, await find(sql, req.params), roles);
      }));
  }
  app.get<{ Params: { id: string } }>('/api/season-config/:id', (req) => run(req, 'browse', async (sql, me): Promise<SeasonAdmin> => {
    await policy.require({ actor: me, action: 'season.edit', subject: null, purpose: 'browse', layer: 'feature' }, sql);
    const [c] = await sql<SeasonAdmin>('select config, version from season_config where id = $1 order by version desc limit 1', [req.params.id]);
    if (!c) throw new Missing();
    return c;
  }));
  app.put<{ Params: { id: string }; Body: SeasonAdmin }>('/api/season-config/:id', (req) => run(req, 'browse', async (sql, me) => {
    await policy.require({ actor: me, action: 'season.edit', subject: null, purpose: 'browse', layer: 'feature' }, sql);
    const [was] = await sql<SeasonAdmin>('select config, version from season_config where id = $1 order by version desc limit 1', [req.params.id]);
    if (!was || req.body.config?.id !== req.params.id) throw new Missing();
    const before = was.config.phases.map((p) => `${p.id}/${p.gate?.id}`).join(), after = req.body.config.phases.map((p) => `${p.id}/${p.gate?.id}`).join();
    if (before !== after) throw new SeasonError('Phases and gates cannot change while a season is running');
    const wrong = checkSeason(req.body.config);
    if (wrong.length) throw new SeasonError(wrong.join('; '));
    const [saved] = await sql<{ ok: boolean }>('select app.save_season_config($1, $2, $3) as ok', [req.params.id, req.body.config, req.body.version]);
    if (!saved!.ok) throw new SeasonError('Someone else changed this season. Reload to see the latest.');
    return { config: req.body.config, version: req.body.version + 1 };
  }));

  if (personas) {
    const list: Persona[] = [
      { no: STORY.david, name: 'David Okafor', says: 'Leads 240 people' }, { no: STORY.priya, name: 'Priya Raman', says: 'David’s manager' }, { no: STORY.kofi, name: 'Kofi Mensah', says: 'Manager of five' }, { no: STORY.amanda, name: 'Amanda Reyes', says: 'Employee' },
      { no: STORY.grace, name: 'Grace Lin', says: 'HR partner, Wealth Technology' }, { no: STORY.anika, name: 'Anika Rao', says: 'HR partner, Technology in India' }, { no: STORY.ceo, name: 'Eleanor Whitfield', says: 'Chief executive' }, { no: STORY.admin, name: 'Jonah Weiss', says: 'Administrator' },
    ];
    app.get('/api/personas', () => list);
  }
  return app;
}
