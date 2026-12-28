import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import type pg from 'pg';
import { advance, blockers, checkSeason, close, dueOn, forCountry, LEVELS, opensOn, SeasonError, sendBack, sign, type Purpose, type Role, type SeasonConfig, type SeasonState } from '@talent/core';
import { as, NotAllowed, Policy, STORY, type Sql } from '@talent/db';
import { readFileSync } from 'node:fs';
import { calibrate, signNeed } from './calibrate.ts';
import { PROMPT } from './claude.ts';
import { FROM, like, Missing, pickScope, ROW, Says, scopesOf, type Ctx } from './ctx.ts';
import { draftsFor, sampleWriter, type Drafting, type DraftWriter } from './drafts.ts';
import { evaluate, evaluateNeeds } from './evaluate.ts';
import { feedback, upwardFor } from './feedback.ts';
import { goals } from './goals.ts';
import { notes, notesOn } from './notes.ts';
import { approveNeed, promote, sponsorNeed } from './promote.ts';
import { SORTS, type Home, type LensLink, type Me, type Need, type Persona, type Process, type Profile, type Roster, type RosterRow, type SeasonAdmin, type SeasonView, type Shell } from './contract.ts';

const processes = (JSON.parse(readFileSync(new URL('../../../config/seasons.json', import.meta.url), 'utf8')) as { processes: { number: string; name: string; season: string; phase: string; lens: string }[] }).processes;

/** Lenses that open. The rest show where they will be. */
const BUILT = new Set(['Goals', 'Feedback', 'Calibrate', 'Promote', 'Evaluate']);

export interface Options {
  pool: pg.Pool;
  /** Turns a request into a person. The firm's single sign-on goes here. */
  identify: (req: FastifyRequest) => Promise<string | null> | string | null;
  today: () => string;
  /** Lists people to switch between. Development only. */
  personas?: boolean;
  /** Writes drafts. Left out, every draft is a labeled sample. */
  writer?: DraftWriter;
}

export async function buildApp({ pool, identify, today, personas = false, writer = sampleWriter }: Options): Promise<FastifyInstance> {
  const app = Fastify({ logger: false, bodyLimit: 256 * 1024, ajv: { customOptions: { removeAdditional: false } } });
  const policy = new Policy(pool);
  await policy.load();

  // The same short answer whether something is hidden or does not exist, so an error never gives anything away.
  app.setErrorHandler((e: Error & { statusCode?: number }, _req, reply) => {
    if (e instanceof NotAllowed || e instanceof Missing) return reply.code(404).send({ says: 'This is not available.' });
    if (e instanceof SeasonError || e instanceof Says) return reply.code(409).send({ says: e.message });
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
    return as(pool, { actor: me, purpose, today: today(), shown: { path: req.url } }, (sql) => work(sql, me));
  };

  const whoAmI = async (sql: Sql, me: number): Promise<Me> => {
    const [p] = await sql<Omit<Me, 'roles'>>('select person_id as id, no, name, job, level, city, directs, total from directory where person_id = $1', [me]);
    if (!p) throw new Missing();
    return { ...p, roles: (await policy.standing(sql, null)).roles };
  };

  const setting = async <T,>(sql: Sql, key: string) => (await sql<{ value: T }>('select value from setting where key = $1 and valid_from <= app.today() order by valid_from desc limit 1', [key]))[0]!.value;
  const ctx: Ctx = {
    drafts: (req, sections, gather) => draftsFor((work) => run(req, 'review_draft', work), writer, PROMPT, sections, async (sql, me) => ({ ...(await gather(sql, me)), with_: await setting<Drafting>(sql, 'drafting') }), today()),
    processes: (sql, me) => yearFor(sql, me),
    policy, today, run, whoAmI, year: () => Number(today().slice(0, 4)),
    setting,
  };
  calibrate(app, ctx);
  notes(app, ctx);
  promote(app, ctx);
  goals(app, ctx);
  feedback(app, ctx);
  evaluate(app, ctx);

  // ---------- Seasons ----------
  interface Row { id: string; year: number; country: string | null; state: SeasonState; version: number; config: SeasonConfig }
  const seasonRows = (sql: Sql, id?: string, year?: number) => sql<Row>(`select s.id, s.year, s.country, s.state, s.version, (select c.config from season_config c where c.id = s.id order by c.version desc limit 1) as config
    from season s where ($1::text is null or s.id = $1) and ($2::int is null or s.year = $2) order by s.year, s.id, s.country nulls first`, [id ?? null, year ?? null]);
  const live = (s: Row) => { const config = forCountry(s.config, s.country); return { config, state: advance(config, s.state, s.year, today()) }; };

  const yearFor = async (sql: Sql, me: number): Promise<Process[]> => {
    const [at] = await sql<{ country: string }>('select country from directory where person_id = $1', [me]);
    const all = await seasonRows(sql);
    return processes.map((p) => {
      const mine = [...new Set(all.map((s) => s.year))].map((y) => all.find((s) => s.id === p.season && s.year === y && s.country === at!.country) ?? all.find((s) => s.id === p.season && s.year === y && s.country === null)!)
        .filter(Boolean).map((s) => {
          const { config, state } = live(s);
          const phase = config.phases.find((x) => x.id === p.phase)!;
          const st = state.phases[p.phase];
          return { number: p.number, name: p.name, lens: p.lens, year: s.year, opens: opensOn(phase, s.year), due: dueOn(phase, s.year), status: st === 'open' ? 'open' : st === 'done' ? 'done' : 'later' } as Process;
        });
      const next = mine.find((x) => x.status === 'later' && x.opens >= today());
      const done = mine.filter((x) => x.status === 'done').at(-1);
      // Early in a new year, the one that just finished is still the one people mean: there are conversations to have about it.
      const recent = done && (done.year === Number(today().slice(0, 4)) || Date.parse(today()) - Date.parse(done.due) < 60 * 864e5);
      return mine.find((x) => x.status === 'open') ?? (done && recent ? { ...done, ...(next ? { next: next.opens } : {}) } : next ?? done ?? mine.at(-1)!);
    });
  };

  app.get('/api/shell', (req) => run(req, 'browse', async (sql, me): Promise<Shell> => {
    const who = await whoAmI(sql, me);
    const year = await yearFor(sql, me);
    const leads = who.total > 0, hr = who.roles.includes('hr');
    const month = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' });
    const cycle = (name: string): LensLink => {
      const mine = year.filter((y) => y.lens === name);
      if (mine.some((y) => y.status === 'open')) return { name, path: BUILT.has(name) ? `/${name.toLowerCase()}` : null, state: 'open' };
      const next = mine.map((y) => (y.status === 'later' ? y.opens : y.next)).filter((x) => x !== undefined).sort()[0];
      // Evaluate keeps its link all year, because readouts and conversations live there.
      return { name, path: name === 'Evaluate' ? '/evaluate' : null, state: 'later', ...(next ? { opens: month(next) } : {}) };
    };
    // A lens links only once it is built. Until then it shows where it will be.
    const lenses: LensLink[] = [{ name: 'Home', path: '/', state: 'always' }];
    if (leads || hr) lenses.push({ name: 'Explore', path: '/explore', state: 'always' });
    lenses.push(cycle('Goals'), cycle('Feedback'));
    if (leads || hr) lenses.push(cycle('Calibrate'), cycle('Promote'));
    lenses.push(cycle('Evaluate'));
    if (hr) lenses.push({ name: 'Notes', path: '/notes', state: 'always' });
    if (hr || who.roles.includes('admin')) lenses.push({ name: 'Seasons', path: '/seasons', state: 'always' });
    return { me: who, lenses, year, today: today() };
  }));

  app.get('/api/home', (req) => run(req, 'browse', async (sql, me): Promise<Home> => {
    const who = await whoAmI(sql, me);
    const needs: Need[] = [];
    const year = await yearFor(sql, me);
    const sign = await signNeed(sql, year);
    if (sign) needs.push(sign);
    needs.push(...(await evaluateNeeds(sql, me, year, who.directs > 0)));
    const [ask] = await sql<{ n: number; id: number; about: number; name: string; by: string; self: boolean }>("select count(*) over ()::int as n, r.id, r.about_id as about, b.name, a.name as by, r.asked_by = r.about_id as self from feedback_request r join person a on a.id = r.asked_by join person b on b.id = r.about_id where r.to_id = $1 and r.status = 'asked' order by r.on_date, r.id limit 1", [me]);
    if (ask) needs.push({ title: ask.n === 1 ? 'A request for feedback' : `${ask.n} requests for feedback`, detail: `${ask.by} asked for your view of ${ask.self ? 'their work' : ask.name}${ask.n > 1 ? `, and ${ask.n - 1} more` : ''}.`, due: null, action: ask.n === 1 ? 'Give feedback' : 'See requests', path: ask.n === 1 ? `/feedback/give?about=${ask.about}&ask=${ask.id}` : '/feedback' });
    const sponsor = await sponsorNeed(sql, me);
    if (sponsor) needs.push(sponsor);
    needs.push(...(await approveNeed(sql, year, who.roles.includes('committee'))));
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

  /** Clears what changed, once it has been read. */
  app.post('/api/home/read', (req) => run(req, 'browse', async (sql, me) => { await sql('update notice set read_at = now() where person_id = $1 and read_at is null', [me]); return {}; }));

  // ---------- The roster ----------
  const RATED = `, (select coalesce(json_agg(json_build_object('year', r.year, 'what', r.what, 'how', r.how) order by r.year desc), '[]') from (select * from rating r where r.person_id = d.person_id and r.round = 'final' and r.state = 'locked' order by r.year desc limit 2) r) as ratings`;

  app.get<{ Querystring: Record<string, string> }>('/api/roster', { schema: { querystring: { type: 'object', additionalProperties: false, properties: { scope: { enum: ['directs', 'organization', 'coverage'] }, q: { type: 'string', maxLength: 80 }, level: { enum: [...LEVELS, ''] }, country: { type: 'string', maxLength: 2 }, sort: { enum: SORTS }, dir: { enum: ['asc', 'desc'] }, page: { type: 'integer', minimum: 1 } } } } },
    (req) => run(req, 'browse', async (sql, me): Promise<Roster> => {
      const who = await whoAmI(sql, me);
      const scopes = scopesOf(who), scope = pickScope(who, req.query.scope);
      const showRatings = policy.forGroup({ actor: me, action: 'rating.read', relation: scope === 'coverage' ? 'hr' : 'leads', purpose: 'browse', layer: 'data' });
      const size = 25, page = Number(req.query.page ?? 1);
      const order = { name: 'd.name', level: 'd.rank', unit: 'd.unit', manager: 'd.manager', city: 'd.city', hired: 'd.hired' }[req.query.sort as 'name'] ?? 'd.name';
      const dir = req.query.dir === 'desc' ? 'desc' : 'asc';
      const from = FROM(scope);
      const match = "and ($1::text is null or d.name ilike '%' || $1 || '%' or d.no ilike $1 || '%') and ($2::text is null or d.level = $2) and ($3::text is null or d.country = $3)";
      const args = [like(req.query.q), req.query.level || null, req.query.country || null];
      // Pick the page first, then look up ratings for those 25 people only.
      const rows = await sql<RosterRow>(`select ${ROW} ${showRatings ? RATED : ''} from (select d.* ${from} ${match} order by ${order} ${dir}, d.name, d.person_id limit ${size} offset ${(page - 1) * size}) d order by ${order} ${dir}, d.name, d.person_id`, args);
      const levels = await sql<{ level: Roster['levels'][number]['level']; n: number }>(`select d.level, count(*)::int as n ${from} ${match} group by d.level, d.rank order by d.rank`, args);
      const countries = await sql<{ country: string }>(`select distinct d.country::text ${from} order by 1`);
      return { rows, total: levels.reduce((n, l) => n + l.n, 0), page, size, levels, countries: countries.map((c) => c.country), scopes };
    }));

  // ---------- One person ----------
  app.get<{ Params: { id: string } }>('/api/people/:id', { schema: { params: { type: 'object', properties: { id: { type: 'integer' } } } } }, (req) => run(req, 'e360', async (sql, me): Promise<Profile> => {
    const id = Number(req.params.id);
    const [person] = await sql<RosterRow>(`select ${ROW} from directory d where d.person_id = $1`, [id]);
    if (!person) throw new Missing();
    const at = await policy.standing(sql, id);
    // The E360 is for people who lead or cover someone. Everyone has their own Career view instead.
    if (!at.relations.some((r) => r === 'leads' || r === 'hr')) throw new Missing();
    const may = (action: string, facts = {}) => policy.answer({ actor: me, action, subject: id, purpose: 'e360', layer: 'data', facts }, at).effect === 'allow';
    const out: Profile = { person, leads: at.relations.includes('leads') };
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
    if (person.directs && may('upward.read', { campaignClosed: true, enoughResponses: true })) out.upward = await upwardFor(sql, id);
    out.notes = await notesOn(sql, id, at.relations.includes('hr'));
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

  app.get('/api/seasons', (req) => run(req, 'browse', async (sql) => { const roles = await mustRun(sql); const out: SeasonView[] = []; for (const s of await seasonRows(sql)) out.push(await view(sql, s, roles)); return out; }));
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
