import { existsSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('../../../', import.meta.url).pathname;
const PORT = Number(process.env.TALENT_DB_PORT ?? 54329);

export interface Urls { owner: string; app: string; stop: () => Promise<void> }

/**
 * Uses DATABASE_URL when it is set. Otherwise it starts a private PostgreSQL inside the project folder,
 * so a new machine needs nothing but Node.
 */
export async function startDevDatabase(name = 'talent'): Promise<Urls> {
  const given = process.env.DATABASE_URL;
  if (given) {
    const owner = new URL(given);
    await ensure(owner, name);
    return { ...urls(owner, name), stop: async () => {} };
  }
  const local = new URL(`postgres://postgres:postgres@localhost:${PORT}/postgres`);
  if (await answers(local)) {
    // Another command already has it running, such as the application itself.
    await ensure(local, name);
    return { ...urls(local, name), stop: async () => {} };
  }
  const { default: Embedded } = await import('embedded-postgres');
  const dir = join(root, '.data', 'pg');
  const db = new Embedded({ databaseDir: dir, user: 'postgres', password: 'postgres', port: PORT, persistent: true, createPostgresUser: process.getuid?.() === 0, onLog: () => {}, onError: () => {} });
  if (!existsSync(join(dir, 'PG_VERSION'))) await db.initialise();
  await db.start();
  await ensure(local, name);
  return { ...urls(local, name), stop: () => db.stop() };
}

const urls = (owner: URL, name: string) => {
  const o = new URL(owner); o.pathname = `/${name}`;
  const a = new URL(o); a.username = 'talent_app'; a.password = process.env.TALENT_APP_PASSWORD ?? 'talent_app';
  return { owner: o.href, app: a.href };
};

async function ensure(owner: URL, name: string) {
  const { default: pg } = await import('pg');
  const c = new pg.Client({ connectionString: owner.href });
  await c.connect();
  try {
    if (!/^[a-z_0-9]+$/.test(name)) throw new Error('Database names use lowercase letters, digits and underscores');
    const pass = (process.env.TALENT_APP_PASSWORD ?? 'talent_app').replaceAll("'", "''");
    await c.query(`do $$ begin if not exists (select 1 from pg_roles where rolname = 'talent_app') then create role talent_app login nosuperuser nobypassrls nocreatedb nocreaterole password '${pass}'; end if; end $$`);
    if (!(await c.query('select 1 from pg_database where datname = $1', [name])).rowCount) await c.query(`create database ${name}`);
  } finally {
    await c.end();
  }
}

async function answers(url: URL): Promise<boolean> {
  const { default: pg } = await import('pg');
  const c = new pg.Client({ connectionString: url.href, connectionTimeoutMillis: 1000 });
  try { await c.connect(); return true; } catch { return false; } finally { await c.end().catch(() => {}); }
}
