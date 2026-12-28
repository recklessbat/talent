import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPool, STORY } from '@talent/db';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.ts';
import type { Home, Profile, Roster, SeasonAdmin, SeasonView, Shell } from '../src/contract.ts';
import { ownDatabase } from '../../../test/own.ts';

const url = await ownDatabase('api');
const pool = createPool(url.app);
const owner = new pg.Client({ connectionString: url.owner });
let app: FastifyInstance;
let id: Record<keyof typeof STORY, number>;
const call = async <T>(who: keyof typeof STORY | null, url: string, body?: object, method: 'POST' | 'PUT' = 'POST') => {
  const r = await app.inject({ method: body ? method : 'GET', url, headers: who ? { 'x-person': STORY[who] } : {}, ...(body ? { payload: body } : {}) });
  return { status: r.statusCode, body: r.json() as T };
};
beforeAll(async () => {
  await owner.connect();
  app = await buildApp({ pool, today: () => '2026-12-28', identify: (req) => (req.headers['x-person'] as string) ?? null });
  const rows = (await owner.query('select id, employee_no from person where employee_no = any($1)', [Object.values(STORY)])).rows;
  id = Object.fromEntries(Object.entries(STORY).map(([k, no]) => [k, rows.find((r) => r.employee_no === no).id])) as typeof id;
});
afterAll(async () => { await app.close(); await pool.end(); await owner.end(); });

describe('menu and home', () => {
  it('needs someone to be signed in', async () => expect((await call(null, '/api/shell')).status).toBe(401));
  it('shows each person their own lenses', async () => {
    const names = async (who: keyof typeof STORY) => (await call<Shell>(who, '/api/shell')).body.lenses.map((l) => l.name);
    expect(await names('david')).toEqual(['Home', 'Explore', 'Goals', 'Feedback', 'Calibrate', 'Promote', 'Evaluate']);
    expect(await names('amanda')).toEqual(['Home', 'Goals', 'Feedback', 'Evaluate']);
    expect(await names('grace')).toContain('Seasons');
  });
  it('marks open cycles, and gives the month for the others', async () => {
    const { lenses, year } = (await call<Shell>('david', '/api/shell')).body;
    const of = (n: string) => lenses.find((l) => l.name === n);
    expect(of('Evaluate')?.state).toBe('open');
    expect(of('Calibrate')).toMatchObject({ state: 'later', opens: 'April' });
    expect(year.find((y) => y.name === 'Goal setting')).toMatchObject({ status: 'done', year: 2026, next: '2027-01-04' });
  });
  it('uses the local date for someone in Germany', async () => {
    const due = async (who: keyof typeof STORY) => (await call<Shell>(who, '/api/shell')).body.year.find((y) => y.name === 'Review writing')?.due;
    expect([await due('david'), await due('claire')]).toEqual(['2027-01-15', '2027-01-31']);
  });
  it('counts real work', async () => expect((await call<Home>('david', '/api/home')).body.needs[0]).toMatchObject({ title: 'Year-end reviews', due: '2027-01-15' }));
});

describe('roster', () => {
  it('counts exactly the people someone leads', async () => {
    expect((await call<Roster>('david', '/api/roster?scope=directs')).body.total).toBe(8);
    expect((await call<Roster>('david', '/api/roster?scope=organization')).body.total).toBe(240);
  });
  it('is not there for someone who leads nobody', async () => expect((await call('amanda', '/api/roster?scope=organization')).status).toBe(404));
  it('never widens when someone asks for a scope they do not have', async () => {
    const r = (await call<Roster>('david', '/api/roster?scope=coverage')).body;
    expect(r.scopes).toEqual(['directs', 'organization']);
    expect(r.total).toBe(8);
  });
  it('shows final ratings only, never this year', async () => {
    const { rows } = (await call<Roster>('david', '/api/roster?scope=directs')).body;
    expect(rows.flatMap((r) => r.ratings ?? []).map((r) => r.year)).not.toContain(2026);
    expect(rows.find((r) => r.name === 'Amanda Reyes')?.ratings?.map((r) => r.year)).toEqual([2025, 2024]);
  });
  it('searches, filters, sorts and pages on the server', async () => {
    expect((await call<Roster>('david', '/api/roster?scope=organization&q=ravi%20m')).body.rows.map((r) => r.name)).toEqual(['Ravi Menon']);
    const vp = (await call<Roster>('david', '/api/roster?scope=organization&level=Vice%20President&country=IN&sort=hired&dir=desc')).body;
    expect(vp.rows.every((r) => r.level === 'Vice President' && r.country === 'IN')).toBe(true);
    expect(vp.rows.map((r) => r.hired)).toEqual(vp.rows.map((r) => r.hired).sort().reverse());
    const p2 = (await call<Roster>('david', '/api/roster?scope=organization&page=2')).body.rows;
    expect(p2).toHaveLength(25);
  });
  it('treats a search as text, never as a command', async () => expect((await call<Roster>('david', "/api/roster?scope=organization&q=%27%3B%20drop%20table%20rating%3B--")).body.total).toBe(0));
  it('refuses a sort it does not know', async () => expect((await call('david', '/api/roster?sort=pay')).status).toBe(400));
  it('stays quick for the chief executive', async () => {
    const t = performance.now();
    await call('ceo', '/api/roster?scope=organization&sort=level&dir=desc');
    expect(performance.now() - t).toBeLessThan(1500);
  });
});

describe('one person', () => {
  it('gives the same answer for someone hidden and someone who does not exist', async () => {
    const hidden = await call('helen', `/api/people/${id.amanda}`), missing = await call('helen', '/api/people/99999999');
    expect(hidden).toEqual(missing);
    expect(hidden.status).toBe(404);
  });
  it('is not a way to look yourself up', async () => expect((await call('david', `/api/people/${id.david}`)).status).toBe(404));
  it('leaves this year’s rating out', async () => expect((await call<Profile>('david', `/api/people/${id.amanda}`)).body.ratings?.map((r) => r.year)).toEqual([2025, 2024, 2023, 2022, 2021]));
  it('gives the manager and HR different notes, and never says so', async () => {
    const mine = (await call<Profile>('david', `/api/people/${id.amanda}`)).body.notes!, hr = (await call<Profile>('grace', `/api/people/${id.amanda}`)).body.notes!;
    expect(mine.some((n) => n.role === 'hr')).toBe(false);
    expect(hr.some((n) => n.role === 'hr')).toBe(true);
    expect(mine.map((n) => n.author)).toContain('Priya Raman');
  });
  it('shows upward scores only for people who lead someone', async () => {
    expect((await call<Profile>('david', `/api/people/${id.helen}`)).body.upward?.length).toBeGreaterThan(0);
    expect((await call<Profile>('david', `/api/people/${id.amanda}`)).body.upward).toBeUndefined();
  });
});

describe('running a season', () => {
  const at = '/api/seasons/year-end/2026';
  it('is for HR and administrators', async () => { for (const who of ['david', 'ceo', 'amanda'] as const) expect((await call(who, at)).status).toBe(404); });
  it('says exactly what is left before the year can lock', async () => {
    const s = (await call<SeasonView>('grace', at)).body;
    const gate = s.phases.find((p) => p.id === 'review-writing')!.gate!;
    expect(gate.left).toHaveLength(1);
    expect(gate.left[0]).toMatch(/^Every review is submitted: [\d,]+ to go$/);
    expect((await call<{ says: string }>('grace', at, { act: 'sign', gate: 'year-locked', version: s.version }))).toMatchObject({ status: 409 });
  });
  it('sends work back in one step, and the ratings behind it reopen with it', async () => {
    const states = async () => (await owner.query("select state, count(*)::int as n from rating where year = 2026 and round = 'final' group by 1 order by 1")).rows;
    expect((await states()).map((x) => x.state)).toEqual(['closed']);
    const s = (await call<SeasonView>('grace', at)).body;
    const back = await call<SeasonView>('grace', at, { act: 'send back', to: 'final-ratings', version: s.version });
    expect(back.body.phases.map((p) => p.status)).toEqual(['done', 'done', 'open', 'waiting', 'waiting', 'waiting']);
    // Germany and France run their own season, so their ratings stay closed.
    expect((await states()).map((x) => x.state)).toEqual(['closed', 'open']);
    expect((await call('grace', at, { act: 'send back', to: 'upward', version: s.version })).status).toBe(409); // an old copy
    // Both of these are facts nobody has recorded yet, so the gate holds.
    const again = await call<{ says: string }>('grace', at, { act: 'sign', gate: 'ratings-closed', version: back.body.version });
    expect(again.body.says).toBe('Every leader has signed off');
    const log = (await owner.query("select actor_id, action from audit_event where action = 'season.update' order by id desc limit 1")).rows[0];
    expect(log).toEqual({ actor_id: id.grace, action: 'season.update' });
  });
  it('lets an administrator change dates, and nothing that would strand a running season', async () => {
    const c = (await call<SeasonAdmin>('admin', '/api/season-config/year-end')).body;
    const config = structuredClone(c.config);
    config.phases[4]!.due = '01-20';
    expect((await call('grace', '/api/season-config/year-end', { config, version: c.version }, 'PUT')).status).toBe(404);
    expect((await call('admin', '/api/season-config/year-end', { config, version: c.version }, 'PUT')).status).toBe(200);
    expect((await call('admin', '/api/season-config/year-end', { config, version: c.version }, 'PUT')).status).toBe(409);
    const fewer = { ...config, phases: config.phases.slice(1) };
    expect((await call('admin', '/api/season-config/year-end', { config: fewer, version: c.version + 1 }, 'PUT')).status).toBe(409);
    expect((await owner.query("select count(*)::int as n from season_config where id = 'year-end'")).rows[0].n).toBe(2); // the earlier one is kept
  });
});
