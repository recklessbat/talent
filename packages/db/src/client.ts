import pg from 'pg';
import type { Purpose } from '@talent/core';

pg.types.setTypeParser(1082, (v) => v); // dates stay as text: a birthday has no time zone
pg.types.setTypeParser(1700, Number);
pg.types.setTypeParser(20, Number);

export type Sql = <T extends pg.QueryResultRow = pg.QueryResultRow>(text: string, values?: unknown[]) => Promise<T[]>;
export interface Who { actor: number; purpose?: Purpose; shown?: unknown; /** The day it is. Left out in production, where the database's own clock is right. */ today?: string }

/** Room to sort and join in memory, and no just-in-time compiling, which costs more than it saves on pages that must feel instant. */
export const createPool = (connectionString: string, max = 10) => new pg.Pool({ connectionString, max, options: '-c jit=off -c work_mem=64MB' });

/**
 * The only way the application reads or writes. Everything inside runs in one transaction as one person,
 * for one purpose, and the database applies the access rules to every row.
 */
export async function as<T>(pool: pg.Pool, who: Who, work: (sql: Sql) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query("select set_config('app.actor', $1, true), set_config('app.purpose', $2, true), set_config('app.shown', $3, true), set_config('app.today', $4, true)", [String(who.actor), who.purpose ?? 'browse', who.shown === undefined ? '' : JSON.stringify(who.shown), who.today ?? '']);
    const out = await work(async (text, values) => (await client.query(text, values)).rows as never);
    await client.query('commit');
    return out;
  } catch (e) {
    await client.query('rollback').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}
