import { spawn, type ChildProcess } from 'node:child_process';
import pg from 'pg';
import { migrate, outOfDate, seed, startDevDatabase } from '@talent/db';

/** One command: database, server and screens. Stops all three together. */
const name = process.env.TALENT_DB ?? 'talent';
const db = await startDevDatabase(name);
// Browser tests start from a clean firm every time.
const old = await outOfDate(db.owner);
if (old) console.log('The tables have changed since last time, so the made-up firm starts over.');
await migrate(db.owner, { reset: old || process.env.TALENT_FRESH === '1' });
const c = new pg.Client({ connectionString: db.owner });
await c.connect();
const { rows } = await c.query('select exists (select 1 from person) as there');
await c.end();
if (!rows[0].there) { console.log('Building the made-up firm. This takes a few seconds.'); await seed(db.owner); }

const root = new URL('..', import.meta.url).pathname;
const kids: ChildProcess[] = [
  spawn(process.execPath, ['apps/api/src/main.ts'], { cwd: root, stdio: 'inherit' }),
  spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'apps/web'], { cwd: root, stdio: 'inherit' }),
];
let stopping = false;
const stop = async (code = 0) => { if (stopping) return; stopping = true; for (const k of kids) k.kill('SIGTERM'); await db.stop(); process.exit(code); };
for (const k of kids) k.on('exit', (code) => void stop(code ?? 0));
process.on('SIGINT', () => void stop());
process.on('SIGTERM', () => void stop());
