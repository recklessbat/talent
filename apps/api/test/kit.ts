import pg from 'pg';
import { createPool, STORY, TODAY } from '@talent/db';
import { ownDatabase } from '../../../test/own.ts';
import { buildApp } from '../src/app.ts';
import type { DraftWriter } from '../src/drafts.ts';

type Who = keyof typeof STORY;
/** A private firm with the server in front of it, for one test file. */
export async function kit(name: string, today = TODAY, writer?: DraftWriter) {
  const url = await ownDatabase(name);
  const pool = createPool(url.app);
  const owner = new pg.Client({ connectionString: url.owner });
  await owner.connect();
  const clock = { today };
  const app = await buildApp({ ...(writer ? { writer } : {}), pool, today: () => clock.today, identify: (req) => (req.headers['x-person'] as string) ?? null });
  const rows = (await owner.query('select id, employee_no from person where employee_no = any($1)', [Object.values(STORY)])).rows;
  const id = Object.fromEntries(Object.entries(STORY).map(([k, no]) => [k, rows.find((r) => r.employee_no === no).id])) as Record<Who, number>;
  const numbers = new Map<number, string>();
  /** Someone from the cast by name, or anyone by id. */
  const call = async <T = Record<string, unknown>>(who: Who | number, url_: string, body?: object, method?: 'POST' | 'PUT' | 'PATCH' | 'DELETE') => {
    let no: string;
    if (typeof who === 'string') no = STORY[who];
    else { if (!numbers.has(who)) numbers.set(who, (await owner.query('select employee_no as no from person where id = $1', [who])).rows[0].no); no = numbers.get(who)!; }
    const r = await app.inject({ method: method ?? (body ? 'POST' : 'GET'), url: url_, headers: { 'x-person': no }, ...(body ? { payload: body } : {}) });
    return { status: r.statusCode, body: r.json() as T };
  };
  const one = async <T = Record<string, unknown>>(sql: string, v: unknown[] = []) => (await owner.query(sql, v)).rows[0] as T;
  return { call, one, id, owner, clock, stop: async () => { await app.close(); await pool.end(); await owner.end(); } };
}
