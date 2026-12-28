import { spawn, type ChildProcess } from 'node:child_process';
import pg from 'pg';
import { madeFrom, migrate, seed, startDevDatabase } from '@talent/db';

/** One command: database, server and screens. Stops all three together. */
const name = process.env.TALENT_DB ?? 'talent';
const db = await startDevDatabase(name);
// Until there is a real release, the made-up firm is rebuilt whenever anything it is made from changes.
const c = new pg.Client({ connectionString: db.owner });
await c.connect();
const made = madeFrom();
const had: string | null = (await c.query("select obj_description('public'::regnamespace, 'pg_namespace') as made")).rows[0].made;
if (had !== made || process.env.TALENT_FRESH === '1') { // Browser tests start from a clean firm every time.
  console.log('Building the made-up firm. This takes a few seconds.');
  await migrate(db.owner, { reset: true });
  await seed(db.owner);
  await c.query(`comment on schema public is '${made}'`);
}
await c.end();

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
