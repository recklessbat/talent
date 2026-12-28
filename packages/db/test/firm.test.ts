import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildFirm, random } from '../src/synth/firm.ts';
import { STORY } from '../src/index.ts';
import { ownDatabase } from '../../../test/own.ts';

const url = await ownDatabase('firm');
const c = new pg.Client({ connectionString: url.owner });
beforeAll(() => c.connect());
afterAll(() => c.end());
const n = async (sql: string, v: unknown[] = []) => Number((await c.query(sql, v)).rows[0].n);
const who = (no: string) => c.query('select id from person where employee_no = $1', [no]).then((r) => r.rows[0].id as number);

describe('the made-up firm', () => {
  it('comes out the same every time, and differently with another seed', () => {
    const names = (seed: number) => buildFirm(5000, random(seed)).people.map((p) => p.name + p.level + p.place.city).join();
    expect(names(7)).toBe(names(7));
    expect(names(7)).not.toBe(names(8));
  });
  it('has the size and shape the spec asks for', async () => {
    expect(await n('select count(*) as n from person')).toBe(5000);
    expect(await n('select max(depth) + 1 as n from hierarchy')).toBe(10);
    expect(await n('select count(distinct country) as n from assignment where upper_inf(during)')).toBeGreaterThanOrEqual(8);
    expect(await n("select count(*) as n from (select 1 from unit_leader group by unit_id having count(*) = 2) x")).toBe(2);
    expect(await n('select count(*) as n from assignment a join assignment b on b.person_id = a.manager_id and upper_inf(b.during) where upper_inf(a.during) and a.country <> b.country')).toBeGreaterThan(100);
  });
  it('matches the prototype: David leads 8 people and 240 in all', async () => {
    const span = async (no: string) => { const id = await who(no); return [await n('select count(*) as n from hierarchy where leader_id = $1 and depth = 1', [id]), await n('select count(*) as n from hierarchy where leader_id = $1', [id])]; };
    expect(await span(STORY.david)).toEqual([8, 240]);
    expect(await span(STORY.helen)).toEqual([11, 84]);
    expect(await span(STORY.kofi)).toEqual([5, 14]);
  });
  it('can be rebuilt as it was on any past date, with one job each and nobody reporting to themselves', async () => {
    for (const d of ['2023-06-30', '2025-01-01', '2026-12-28']) {
      expect(await n('select count(*) as n from (select person_id from assignment where during @> $1::date group by 1 having count(*) > 1) x', [d])).toBe(0);
      expect(await n('select count(*) as n from person p where p.hired_on <= $1 and not exists (select 1 from assignment a where a.person_id = p.id and a.during @> $1::date)', [d])).toBe(0);
    }
    expect(await n('select count(*) as n from assignment a join person m on m.id = a.manager_id where upper_inf(a.during) and m.hired_on > lower(a.during)')).toBe(0);
  });
  it('spreads ratings close to 15 / 80 / 5', async () => {
    const { rows: [r] } = await c.query("select avg((what = 'Standout')::int) * 100 as s, avg((what = 'Needs Improvement')::int) * 100 as n from rating where round = 'final'");
    expect(Number(r.s)).toBeGreaterThan(12); expect(Number(r.s)).toBeLessThan(18);
    expect(Number(r.n)).toBeGreaterThan(3); expect(Number(r.n)).toBeLessThan(7);
  });
  it('holds the cases we want to demo', async () => {
    const threads = async (no: string) => (await c.query('select l.label, t.status from thread t join list_term l on l.id = t.term_id where t.person_id = $1 order by 1', [await who(no)])).rows;
    expect(await threads(STORY.amanda)).toEqual([{ label: 'Influence', status: 'closed' }, { label: 'Speaking up', status: 'closed' }]);
    expect(await threads(STORY.stephen)).toEqual([{ label: 'Delegation', status: 'open' }]);
    expect(await threads(STORY.ines)).toEqual([{ label: 'Coaching', status: 'reopened' }]);
    const year = async (no: string) => (await c.query("select r.what, r.how, (select count(*)::int from feedback f join feedback_term t on t.feedback_id = f.id where f.subject_id = r.person_id and f.given_on >= '2026-01-01' and t.kind = 'strength') as praise from rating r where person_id = $1 and year = 2026 and round = 'final'", [await who(no)])).rows[0];
    expect(await year(STORY.lena)).toMatchObject({ what: 'Achiever', how: 'Achiever', praise: 6 });
    expect(await year(STORY.arjun)).toMatchObject({ what: 'Standout', how: 'Standout', praise: 0 });
  });
  it('loads the strengths and development list as configuration', async () => {
    expect(await n("select count(*) as n from list_term where scope->>'business' is null")).toBe(30);
    expect(await n("select count(*) as n from list_term where scope->>'business' is not null")).toBe(24);
  });
});
