import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { decide, type Facts, type Layer, type Purpose } from '@talent/core';
import { as, createPool, Policy, STORY } from '../src/index.ts';
import { ownDatabase } from '../../../test/own.ts';

const url = await ownDatabase('access');
const app = createPool(url.app);
const owner = new pg.Client({ connectionString: url.owner });
const policy = new Policy(app);
let id: Record<keyof typeof STORY, number>;
const one = async <T = Record<string, unknown>>(sql: string, v: unknown[] = []) => (await owner.query(sql, v)).rows[0] as T;
const see = (actor: number, sql: string, v: unknown[] = [], purpose: Purpose = 'browse') => as(app, { actor, purpose }, (q) => q(sql, v));

beforeAll(async () => {
  await owner.connect();
  await policy.load();
  const rows = (await owner.query('select id, employee_no from person where employee_no = any($1)', [Object.values(STORY)])).rows;
  id = Object.fromEntries(Object.entries(STORY).map(([k, no]) => [k, rows.find((r) => r.employee_no === no).id])) as typeof id;
});
afterAll(async () => { await app.end(); await owner.end(); });

describe('who may see what', () => {
  // person asking, action, about, purpose, layer, facts, answer
  type Row = [keyof typeof STORY, string, keyof typeof STORY, Purpose, Layer, Facts, 'allow' | 'mask' | 'deny'];
  const table: Row[] = [
    ['david', 'note.read', 'amanda', 'browse', 'data', { author: false, authorRole: 'hr' }, 'deny'],
    ['david', 'note.read', 'amanda', 'review_draft', 'ai', { author: false, authorRole: 'hr' }, 'deny'],
    ['grace', 'note.read', 'amanda', 'browse', 'data', {}, 'allow'],
    ['amanda', 'note.read', 'amanda', 'browse', 'data', {}, 'deny'],
    ['amanda', 'note.read', 'amanda', 'browse', 'ai', {}, 'deny'],
    ['david', 'note_version.read', 'amanda', 'browse', 'data', {}, 'deny'],
    ['david', 'eligibility.read', 'kofi', 'promote', 'data', {}, 'allow'],
    ['david', 'eligibility_reason.read', 'kofi', 'promote', 'data', {}, 'deny'],
    ['grace', 'eligibility_reason.read', 'kofi', 'promote', 'data', {}, 'allow'],
    ['kofi', 'successor.read', 'kofi', 'browse', 'data', { disclosed: false }, 'deny'],
    ['kofi', 'successor.read', 'kofi', 'browse', 'ai', { disclosed: false }, 'deny'],
    ['amanda', 'rating.read', 'amanda', 'browse', 'data', { released: false }, 'deny'],
    ['amanda', 'rating.read', 'amanda', 'browse', 'data', { released: true }, 'allow'],
    ['amanda', 'rating.read', 'amanda', 'self_evaluation', 'data', { released: true }, 'deny'],
    ['priya', 'rating.set', 'amanda', 'calibrate', 'feature', { ratingState: 'open' }, 'allow'],
    ['priya', 'rating.set', 'amanda', 'review', 'feature', { ratingState: 'closed' }, 'deny'],
    ['david', 'rating.set', 'amanda', 'review', 'feature', { ratingState: 'closed' }, 'allow'],
    ['david', 'rating.set', 'amanda', 'calibrate', 'feature', { ratingState: 'closed' }, 'deny'],
    ['david', 'rating.set', 'amanda', 'review', 'feature', { ratingState: 'locked' }, 'deny'],
    ['grace', 'rating.set', 'amanda', 'calibrate', 'feature', { ratingState: 'open' }, 'deny'],
    ['david', 'rating.set', 'amanda', 'calibrate', 'ai', { ratingState: 'open' }, 'deny'],
    ['david', 'case.decide', 'kofi', 'promote', 'ai', {}, 'deny'],
    ['david', 'pay.read', 'amanda', 'e360', 'data', {}, 'allow'],
    ['david', 'pay.read', 'amanda', 'review', 'data', {}, 'deny'],
    ['david', 'leave.read', 'amanda', 'e360', 'data', {}, 'allow'],
    ['david', 'leave.read', 'claire', 'e360', 'data', {}, 'deny'], // Frankfurt
    ['david', 'leave.read', 'amanda', 'compare', 'data', {}, 'deny'],
    ['david', 'network.suggest', 'claire', 'browse', 'feature', {}, 'deny'],
    ['david', 'network.suggest', 'amanda', 'browse', 'feature', {}, 'allow'],
    ['david', 'feedback.read', 'stephen', 'browse', 'data', { visibility: 'employee' }, 'deny'],
    ['david', 'feedback.read', 'stephen', 'browse', 'data', { visibility: 'manager' }, 'allow'],
    ['david', 'feedback.read', 'stephen', 'review_draft', 'data', { visibility: 'manager' }, 'deny'],
    ['david', 'feedback.read', 'stephen', 'review_draft', 'ai', { visibility: 'manager' }, 'deny'],
    ['stephen', 'feedback.read', 'stephen', 'browse', 'data', { visibility: 'manager' }, 'deny'],
    ['helen', 'goal.read', 'amanda', 'browse', 'data', {}, 'deny'], // colleagues
    ['anika', 'goal.read', 'ravi', 'browse', 'data', {}, 'allow'], // Technology in India
    ['anika', 'goal.read', 'amanda', 'browse', 'data', {}, 'deny'], // Technology in New York
    ['auditor', 'audit.read', 'david', 'browse', 'data', {}, 'allow'],
    ['grace', 'audit.read', 'david', 'browse', 'data', {}, 'deny'],
    ['auditor', 'audit.change', 'david', 'browse', 'data', {}, 'deny'],
  ];
  it.each(table)('%s · %s · about %s · for %s · %s layer', async (who, action, about, purpose, layer, facts, want) => {
    expect((await policy.decide({ actor: id[who], action, subject: id[about], purpose, layer, facts })).effect).toBe(want);
  });
});

describe('the database holds the line on its own', () => {
  it('shows nothing at all to nobody', async () => {
    for (const t of ['rating', 'note', 'feedback', 'goal', 'pay', 'review', 'successor', 'promotion_case', 'eligibility_reason', 'audit_event', 'upward_response', 'upward_answer'])
      if (t.startsWith('upward')) await expect(app.query(`select count(*)::int as n from ${t}`)).resolves.toMatchObject({ rows: [{ n: 0 }] });
      else expect((await app.query(`select count(*)::int as n from ${t}`)).rows[0].n, t).toBe(0);
  });
  it('keeps an HR partner to Technology in India', async () => {
    const rows = await see(id.anika, 'select distinct a.country, u.name from goal g join assignment a on a.person_id = g.person_id and upper_inf(a.during) join unit_closure c on c.unit_id = a.unit_id join org_unit u on u.id = c.ancestor_id and u.kind = $1', ['business']);
    const other = rows.filter((r) => r.country !== 'IN' || r.name !== 'Technology');
    expect(rows.length).toBeGreaterThan(0);
    // The only goals from anywhere else are her own.
    const own = await see(id.anika, 'select count(distinct person_id)::int as n from goal g join assignment a using (person_id) where upper_inf(a.during) and not (a.country = $1 and a.unit_id in (select c.unit_id from unit_closure c join org_unit u on u.id = c.ancestor_id where u.name = $2))', ['IN', 'Technology']);
    expect(own[0]!.n).toBe(1);
    expect(other).toHaveLength(1);
  });
  it('hides an HR note from the manager, in every list and count', async () => {
    const hr = await one<{ n: number }>("select count(*)::int as n from note where subject_id = $1 and author_role = 'hr'", [id.amanda]);
    expect(hr.n).toBeGreaterThan(0);
    const mine = await see(id.david, 'select author_role from note where subject_id = $1', [id.amanda]);
    expect(mine.length).toBeGreaterThan(1); // his own, and Priya's shared one
    expect(mine.some((x) => x.author_role === 'hr')).toBe(false);
  });
  it('never shows anyone a note about themselves, whatever role they hold', async () => {
    const { rows } = await owner.query('select distinct subject_id from note order by 1 limit 150');
    for (const { subject_id } of [...rows, { subject_id: id.grace }, { subject_id: id.anika }]) expect(await see(subject_id, 'select 1 from note where subject_id = $1', [subject_id])).toHaveLength(0);
  });
  it('gives a nominee no sign of the nomination', async () => {
    for (const t of ['promotion_case where person_id = $1', 'sponsorship s join promotion_case c on c.id = s.case_id where c.person_id = $1', 'eligibility e join promotion_case c on c.id = e.case_id where c.person_id = $1'])
      expect(await see(id.kofi, `select 1 from ${t}`, [id.kofi])).toHaveLength(0);
  });
  it('gives an undisclosed successor no sign of it, and their manager none either', async () => {
    const s = await one<{ person_id: number; named_by: number }>('select person_id, named_by from successor where not disclosed and person_id is not null limit 1');
    expect(await see(s.person_id, 'select 1 from successor where person_id = $1', [s.person_id])).toHaveLength(0);
    expect(await see(s.named_by, 'select 1 from successor where person_id = $1', [s.person_id])).not.toHaveLength(0);
  });
  it('shows pay and leave on the E360 and nowhere else', async () => {
    expect(await see(id.david, 'select 1 from pay where person_id = $1', [id.amanda], 'e360')).not.toHaveLength(0);
    for (const p of ['browse', 'compare', 'review', 'review_draft', 'calibrate', 'promote'] as const) {
      expect(await see(id.david, 'select 1 from pay', [], p)).toHaveLength(0);
      expect(await see(id.ceo, 'select 1 from leave_period', [], p)).toHaveLength(0);
    }
    const away = await see(id.ceo, 'select distinct a.country from leave_period l join assignment a using (person_id) where upper_inf(a.during)', [], 'e360');
    expect(away.length).toBeGreaterThan(2);
    expect(away.map((x) => x.country)).not.toContain('DE');
    expect(away.map((x) => x.country)).not.toContain('FR');
  });
  it('lets two people who lead one unit each see the unit, and not each other', async () => {
    const { rows } = await owner.query('select l.unit_id, array_agg(l.person_id order by l.person_id) as who from unit_leader l group by 1 having count(*) = 2 limit 1');
    const [a, b] = rows[0].who as [number, number];
    const their = await one<{ id: number }>('select person_id as id from hierarchy where leader_id = $1 and depth = 1 limit 1', [b]);
    expect(await see(a, 'select 1 from goal where person_id = $1', [their.id])).not.toHaveLength(0);
    expect(await see(a, 'select 1 from rating where person_id = $1', [b])).toHaveLength(0);
    expect(await see(b, 'select 1 from rating where person_id = $1', [a])).toHaveLength(0);
  });
});

describe('coverage', () => {
  it('ends the moment it is taken away, and starts the moment it is given', async () => {
    const count = async () => (await see(id.anika, 'select count(*)::int as n from rating where person_id <> $1', [id.anika]))[0]!.n as number;
    expect(await count()).toBeGreaterThan(0);
    await owner.query("delete from role_grant where person_id = $1 and role = 'hr'", [id.anika]);
    expect(await count()).toBe(0);
    await owner.query("insert into role_grant values ($1, 'hr')", [id.anika]);
    expect(await count()).toBeGreaterThan(0);
    await owner.query("update hr_coverage set country = 'PL' where hr_id = $1", [id.anika]);
    expect((await see(id.anika, 'select distinct d.country from rating r join directory d using (person_id) where person_id <> $1', [id.anika])).map((r) => r.country)).toEqual(['PL']);
    await owner.query("update hr_coverage set country = 'IN' where hr_id = $1", [id.anika]);
  });
  it('is the viewer’s own business: nobody can list what someone else covers', async () => {
    expect((await see(id.david, 'select count(*)::int as n from coverage where viewer_id <> $1', [id.david]))[0]!.n).toBe(0);
    await expect(see(id.david, 'insert into coverage values ($1, $2, true, true, true)', [id.david, id.priya])).rejects.toThrow('permission denied');
    await expect(see(id.david, 'select app.rebuild()')).rejects.toThrow('permission denied');
  });
  it('never includes the person themselves or anyone above them', async () => {
    expect((await one<{ n: number }>('select count(*)::int as n from coverage v join hierarchy h on h.person_id = v.viewer_id and h.leader_id = v.person_id')).n).toBe(0);
  });
});

describe('the service and the database agree', () => {
  /** For each record type: what the service needs to know about a row. */
  const kinds: { table: string; action: string; subject: string; key: string; facts?: string; purpose?: Purpose }[] = [
    { table: 'goal', action: 'goal.read', subject: 'person_id', key: 'id' },
    { table: 'feedback', action: 'feedback.read', subject: 'subject_id', key: 'id', facts: "json_build_object('visibility', visibility, 'author', giver_id = $1)" },
    { table: 'note', action: 'note.read', subject: 'subject_id', key: 'id', facts: "json_build_object('author', author_id = $1, 'sharedWithActor', $1 = any(shared_with))" },
    { table: 'rating', action: 'rating.read', subject: 'person_id', key: "person_id || '/' || year || round", facts: "json_build_object('released', released_on is not null)" },
    { table: 'rating', action: 'rating.read', subject: 'person_id', key: "person_id || '/' || year || round", facts: "json_build_object('released', released_on is not null)", purpose: 'self_evaluation' },
    { table: "(select * from review where kind = 'manager') review", action: 'review.read', subject: 'person_id', key: 'id', facts: "json_build_object('submitted', submitted_on is not null, 'released', released_on is not null, 'author', author_id = $1)" },
    { table: "(select * from review where kind = 'self') review", action: 'self_review.read', subject: 'person_id', key: 'id', facts: "json_build_object('submitted', submitted_on is not null)" },
    { table: 'ai_draft', action: 'draft.read', subject: 'person_id', key: 'id', facts: "json_build_object('author', for_id = $1)" },
    { table: 'rating_change', action: 'rating.read', subject: 'person_id', key: 'id', facts: "json_build_object('released', false)" },
    { table: 'pay', action: 'pay.read', subject: 'person_id', key: "person_id || '/' || year", purpose: 'e360' },
    { table: 'leave_period', action: 'leave.read', subject: 'person_id', key: 'person_id || during::text', purpose: 'e360' },
    { table: 'successor', action: 'successor.read', subject: 'person_id', key: 'id', facts: "json_build_object('disclosed', disclosed, 'author', named_by = $1)" },
    { table: 'sponsorship s join promotion_case c on c.id = s.case_id', action: 'sponsorship.read', subject: 'c.person_id', key: "s.case_id || '/' || s.sponsor_id", facts: "json_build_object('sponsor', s.sponsor_id = $1)" },
    { table: 'eligibility_reason e join promotion_case c on c.id = e.case_id', action: 'eligibility_reason.read', subject: 'c.person_id', key: 'e.case_id' },
  ];
  // The made-up firm has no stored drafts, because no model has written any.
  beforeAll(() => owner.query("insert into ai_draft (person_id, for_id, year, section, print, text, sources, model, made_on) select person_id, manager_id, 2026, 'what', 'test', 'Test', '{Test}', 'test', '2026-12-14' from directory where manager_id is not null"));
  it.each(kinds)('on $table ($action)', async (k) => {
    const purpose = k.purpose ?? 'browse';
    const actors = [id.david, id.priya, id.grace, id.anika, id.amanda, id.ravi, id.kofi, id.helen, id.ceo, id.admin];
    const more = (await owner.query('select id from person order by md5(id::text) limit 14')).rows.map((r) => r.id as number);
    let allowed = 0, checked = 0;
    const partners = (await owner.query("select person_id from role_grant where role = 'hr' order by 1")).rows.map((r) => r.person_id as number);
    for (const actor of [...new Set([...actors, ...partners, ...more])]) {
      const near = new Map<number, Awaited<ReturnType<typeof policy.standing>>>();
      // Rows about people near the person asking, their own rows, and rows at random.
      const rows = (await owner.query(`select ${k.key} as key, ${k.subject} as subject, ${k.facts ?? "'{}'::json"} as facts from ${k.table}
        order by (${k.subject} = $1) desc, ${k.subject} in (select person_id from hierarchy where leader_id = $1 union select leader_id from hierarchy where person_id = $1) desc, md5(${k.subject}::text || $1::text) limit 60`, [actor])).rows
        .concat((await owner.query(`select ${k.key} as key, ${k.subject} as subject, ${k.facts ?? "'{}'::json"} as facts from ${k.table} where $1::int is not null order by md5(${k.subject}::text || $1::text) limit 60`, [actor])).rows);
      const visible = new Set((await see(actor, `select ${k.key} as key from ${k.table}`, [], purpose)).map((r) => String(r.key)));
      await as(app, { actor, purpose }, async (sql) => {
        for (const r of rows) {
          if (!near.has(r.subject)) near.set(r.subject, await policy.standing(sql, r.subject));
          const said = decide(policy.rules, { actor, action: k.action, subject: r.subject, purpose, layer: 'data', facts: r.facts }, near.get(r.subject)!).effect === 'allow';
          checked++; if (said) allowed++;
          if (said !== visible.has(String(r.key))) throw new Error(`Person ${actor}, ${k.table} ${r.key}: the service says ${said ? 'yes' : 'no'} and the database says ${said ? 'no' : 'yes'}`);
        }
      });
    }
    expect(checked).toBeGreaterThan(200);
    if (purpose !== 'self_evaluation') expect(allowed).toBeGreaterThan(0);
  });
});

describe('ratings', () => {
  const set = (actor: number, purpose: Purpose, year = 2026) => as(app, { actor, purpose }, (sql) => sql("update rating set what = 'Achiever', rater_id = $1 where person_id = $2 and year = $3 and round = 'final' returning person_id", [actor, id.amanda, year]));
  beforeAll(() => owner.query("update rating set state = 'closed' where year = 2026 and round = 'final'"));
  it('after HR closes them, change only inside the review, by the direct manager, and tell the leader above and HR', async () => {
    expect(await set(id.david, 'calibrate')).toHaveLength(0);
    expect(await set(id.priya, 'review')).toHaveLength(0);
    expect(await set(id.david, 'review')).toHaveLength(1);
    const told = (await owner.query("select person_id from notice where about_id = $1 and says like 'A rating changed%'", [id.amanda])).rows.map((r) => r.person_id);
    expect(told).toContain(id.priya);
    expect(told).toContain(id.grace);
    const [event] = (await owner.query("select * from audit_event where action = 'rating.update' and subject_id = $1 and actor_id is not null", [id.amanda])).rows;
    expect(event).toMatchObject({ actor_id: id.david, purpose: 'review', before: { what: 'Standout' }, after: { what: 'Achiever' } });
  });
  it('never change once the year is locked', async () => expect(await set(id.david, 'review', 2025)).toHaveLength(0));
  it('cannot be reopened, released or signed in another name by the application', async () => {
    for (const sql of ["update rating set state = 'open'", 'update rating set released_on = current_date', 'delete from rating']) await expect(see(id.david, sql)).rejects.toThrow('permission denied');
    await expect(as(app, { actor: id.david, purpose: 'review' }, (q) => q("update rating set how = 'Achiever', rater_id = $1 where person_id = $2 and year = 2026 and round = 'final'", [id.priya, id.amanda]))).rejects.toThrow('row-level security');
  });
});

describe('notes', () => {
  it('keep every version, flag the edit and tell the author', async () => {
    const n = await one<{ id: number; text: string }>("select id, text from note where subject_id = $1 and author_id = $2 and workflow = 'Goals' order by id desc limit 1", [id.stephen, id.david]);
    expect(await as(app, { actor: id.priya }, (q) => q('update note set text = $2 where id = $1 returning id', [n.id, 'x']))).toHaveLength(0);
    await as(app, { actor: id.grace }, (q) => q('update note set text = $2 where id = $1', [n.id, 'Hands over the second service by February.']));
    const [seen] = await see(id.david, 'select text, edited_by, edited_on is not null as edited from note where id = $1', [n.id]);
    expect(seen).toMatchObject({ text: 'Hands over the second service by February.', edited_by: id.grace, edited: true });
    expect(await see(id.david, 'select 1 from note_version where note_id = $1', [n.id])).toHaveLength(0);
    expect(await see(id.grace, 'select text from note_version where note_id = $1', [n.id])).toEqual([{ text: n.text }]);
    expect(await see(id.david, "select 1 from notice where says = 'HR edited a note you wrote'")).not.toHaveLength(0);
    await as(app, { actor: id.grace }, (q) => q('update note set text = null where id = $1', [n.id]));
    expect(await see(id.david, 'select text, removed_by from note where id = $1', [n.id])).toEqual([{ text: null, removed_by: id.grace }]);
  });
  it('are written only about people you lead or cover, and in your own name', async () => {
    const write = (actor: number, author: number, subject: number, role = 'manager') => as(app, { actor }, (q) => q("insert into note (subject_id, author_id, author_role, written_on, workflow, text) values ($1, $2, $3, current_date, 'E360', 'Test')", [subject, author, role]));
    await write(id.david, id.david, id.mei);
    await expect(write(id.helen, id.helen, id.mei)).rejects.toThrow('row-level security');
    await expect(write(id.david, id.priya, id.mei)).rejects.toThrow('row-level security');
    await expect(write(id.david, id.david, id.mei, 'hr')).rejects.toThrow('row-level security');
  });
});

describe('upward feedback', () => {
  it('hides a year with fewer than three responses and says only that', async () => {
    const m = await one<{ manager_id: number; year: number }>('select manager_id, year from upward_response group by 1, 2 having count(*) = 2 limit 1');
    const rows = (await see(m.manager_id, 'select * from app.upward($1) where year = $2', [m.manager_id, m.year]));
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) expect(r).toMatchObject({ shown: false, average: null, answered: null, asked: null });
    expect(await see(m.manager_id, 'select * from app.upward_themes($1) where year = $2', [m.manager_id, m.year])).toHaveLength(0);
  });
  it('hides one question when too few people answered it, even if the survey had enough', async () => {
    const m = await one<{ manager_id: number; year: number; question_id: number }>('select r.manager_id, r.year, a.question_id from upward_response r join upward_answer a on a.response_id = r.id group by 1, 2, 3 having count(*) >= 3 and count(a.score) < 3 limit 1');
    const [row] = await see(m.manager_id, 'select * from app.upward($1) where year = $2 and question_id = $3', [m.manager_id, m.year, m.question_id]);
    expect(row).toMatchObject({ shown: true, average: null });
  });
  it('has no other way in, so two views can never be subtracted', async () => {
    for (const t of ['upward_response', 'upward_answer', 'upward_term']) expect(await see(id.ceo, `select 1 from ${t}`)).toHaveLength(0);
    expect(await see(id.david, 'select 1 from upward_receipt where manager_id = $1', [id.david])).toHaveLength(0);
    const args = (await owner.query("select pg_get_function_arguments('app.upward(int)'::regprocedure) as a")).rows[0].a;
    expect(args).toBe('manager integer'); // one manager, no filters
  });
  it('reaches the manager, the leaders above and HR, and nobody else', async () => {
    for (const who of [id.helen, id.david, id.priya, id.grace]) expect(await see(who, 'select 1 from app.upward($1)', [id.helen])).not.toHaveLength(0);
    for (const who of [id.ines, id.ravi, id.admin]) expect(await see(who, 'select 1 from app.upward($1)', [id.helen])).toHaveLength(0);
  });
  it('cannot be set below three', async () => {
    await owner.query('begin');
    await owner.query("update setting set value = '1' where key = 'upwardMinimumResponses'");
    const m = await one<{ manager_id: number }>('select manager_id from upward_response where year = 2026 group by 1 having count(*) = 2 limit 1');
    await owner.query("select set_config('app.actor', $1, true)", [String(m.manager_id)]);
    expect((await owner.query('select bool_or(shown) as s from app.upward($1) where year = 2026', [m.manager_id])).rows[0].s).toBe(false);
    await owner.query('rollback');
  });
});

describe('sponsors and the audit trail', () => {
  it('refuses a sponsor who is junior, or works for the nominee', async () => {
    const k = await one<{ id: number }>('select id from promotion_case where person_id = $1 and radar_year = 2027', [id.kofi]);
    const junior = await one<{ id: number }>("select person_id as id from assignment where level = 'Analyst' and upper_inf(during) and person_id not in (select person_id from hierarchy where leader_id = $1) limit 1", [id.kofi]);
    const under = await one<{ id: number }>('select person_id as id from hierarchy where leader_id = $1 limit 1', [id.kofi]);
    const add = (s: number) => owner.query("insert into sponsorship (case_id, sponsor_id, relationship) values ($1, $2, 'colleague')", [k.id, s]);
    await expect(add(junior.id)).rejects.toThrow('more junior');
    await expect(add(under.id)).rejects.toThrow('work for the nominee');
    await expect(add(id.kofi)).rejects.toThrow('sponsor themselves');
    await expect(add(id.ines)).rejects.toThrow('nominates someone cannot also sponsor'); // she nominated him
    const other = await one<{ id: number }>('select id from promotion_case where person_id = $1 and radar_year = 2027', [id.amanda]);
    await owner.query('update promotion_case set nominated_by = $2 where id = $1', [other.id, id.priya]);
    await expect(owner.query("insert into sponsorship (case_id, sponsor_id, relationship) values ($1, $2, 'colleague')", [other.id, id.david])).rejects.toThrow('own manager cannot sponsor'); // a leader above nominated her
    expect(await one("select count(*)::int as n from sponsorship s join promotion_case c on c.id = s.case_id join directory d on d.person_id = c.person_id where s.sponsor_id in (c.nominated_by, d.manager_id)")).toEqual({ n: 0 });
  });
  it('cannot be changed, even by the owner of the database', async () => {
    await expect(owner.query("update audit_event set action = 'x'")).rejects.toThrow('cannot be changed');
    await expect(owner.query('delete from audit_event')).rejects.toThrow('cannot be changed');
    await expect(owner.query('truncate audit_event')).rejects.toThrow('cannot be changed');
  });
  it('cannot be switched off by the application', async () => {
    const before = (await one<{ n: number }>('select count(*)::int as n from audit_event')).n;
    await as(app, { actor: id.david }, async (q) => { await q("select set_config('app.loading', 'yes', true)"); await q("insert into note (subject_id, author_id, author_role, written_on, workflow, text) values ($1, $2, 'manager', current_date, 'E360', 'Test')", [id.mei, id.david]); });
    expect((await one<{ n: number }>('select count(*)::int as n from audit_event')).n).toBe(before + 1);
  });
  it('is read by auditors only', async () => {
    expect(await see(id.auditor, 'select 1 from audit_event limit 1')).toHaveLength(1);
    for (const who of [id.ceo, id.grace, id.admin]) expect(await see(who, 'select 1 from audit_event limit 1')).toHaveLength(0);
  });
});
