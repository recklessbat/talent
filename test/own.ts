import pg from 'pg';
import { inject } from 'vitest';

/** A private copy of the made-up firm, so one test file can change anything without another noticing. */
export async function ownDatabase(name: string): Promise<{ owner: string; app: string }> {
  const from = new URL(inject('owner')), template = from.pathname.slice(1), copy = `${template}_${name}`;
  const admin = new URL(from);
  admin.pathname = '/postgres';
  const c = new pg.Client({ connectionString: admin.href });
  await c.connect();
  try {
    await c.query(`drop database if exists ${copy} with (force)`);
    // Copies wait their turn: two at once would each lock the original.
    await c.query('select pg_advisory_lock(7)');
    await c.query(`create database ${copy} template ${template}`);
  } finally {
    await c.end();
  }
  const swap = (url: string) => { const u = new URL(url); u.pathname = `/${copy}`; return u.href; };
  return { owner: swap(inject('owner')), app: swap(inject('app')) };
}
