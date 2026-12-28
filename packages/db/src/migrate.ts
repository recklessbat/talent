import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import pg from 'pg';
import { checkRules, checkSeason, type Rule, type SeasonConfig } from '@talent/core';

const here = new URL('../migrations/', import.meta.url);
const read = (name: string) => JSON.parse(readFileSync(new URL(`../../../config/${name}.json`, import.meta.url), 'utf8'));

const files = () => readdirSync(here).filter((f) => f.endsWith('.sql')).sort().map((name) => { const sql = readFileSync(new URL(name, here), 'utf8'); return { name, sql, sum: createHash('sha256').update(sql).digest('hex') }; });

/** Whether the tables were made by an earlier version of these files. Before the first real release, the answer is to rebuild. */
export async function outOfDate(ownerUrl: string): Promise<boolean> {
  const c = new pg.Client({ connectionString: ownerUrl });
  await c.connect();
  try {
    if (!(await c.query("select to_regclass('public.migration') as t")).rows[0].t) return false;
    const had = await c.query('select * from migration');
    return had.rows.some((m) => files().find((f) => f.name === m.name)?.sum !== m.sum);
  } finally {
    await c.end();
  }
}

export async function migrate(ownerUrl: string, { reset = false } = {}): Promise<string[]> {
  const c = new pg.Client({ connectionString: ownerUrl });
  await c.connect();
  try {
    if (reset) await c.query('drop schema if exists app cascade; drop schema if exists public cascade; create schema public;');
    await c.query('create table if not exists migration (name text primary key, sum text not null, at timestamptz not null default now())');
    const done = new Set((await c.query('select name from migration')).rows.map((r) => r.name));
    const todo = files().filter((f) => !done.has(f.name));
    for (const f of todo) {
      await c.query('begin');
      try {
        await c.query(f.sql);
        await c.query('insert into migration (name, sum) values ($1, $2)', [f.name, f.sum]);
        await c.query('commit');
      } catch (e) {
        await c.query('rollback');
        throw new Error(`${f.name}: ${(e as Error).message}`);
      }
    }
    return todo.map((f) => f.name);
  } finally {
    await c.end();
  }
}

/** Loads config/*.json into the database. Refuses the whole set if anything in it is wrong. */
export async function loadConfig(c: pg.Client): Promise<void> {
  const rules = read('policy') as Rule[];
  const seasons = (read('seasons') as { seasons: SeasonConfig[] }).seasons;
  const wrong = [...checkRules(rules), ...seasons.flatMap(checkSeason)];
  if (wrong.length) throw new Error(`Configuration was not loaded: ${wrong.join('; ')}`);
  for (const r of rules) await c.query('insert into policy_rule values ($1, $2, $3, $4, $5)', [r.id, r, r.owner, r.from, r.to ?? null]);
  for (const s of seasons) await c.query('insert into season_config (id, config, owner, version) values ($1, $2, $3, 1)', [s.id, s, s.owner]);
  for (const [key, v] of Object.entries(read('settings') as Record<string, { value: unknown; says: string; owner: string }>))
    await c.query("insert into setting values ($1, $2, $3, $4, '2026-01-01')", [key, JSON.stringify(v.value), v.says, v.owner]);
  const tax = read('taxonomy') as { owner: string; from: string; terms: { list: string; label: string; meaning: string | null; section: string; scope: object; category: string }[] };
  for (const t of tax.terms)
    await c.query('insert into list_term (list, label, meaning, section, scope, category, owner, valid_from) values ($1,$2,$3,$4,$5,$6,$7,$8)', [t.list, t.label, t.meaning, t.section, t.scope, t.category, tax.owner, tax.from]);
}
