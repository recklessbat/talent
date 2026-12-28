import { createPool, startDevDatabase, TODAY } from '@talent/db';
import { buildApp } from './app.ts';
import { claudeWriter } from './claude.ts';

// Real sign-in is not built yet, and the stand-in below trusts whoever asks. It must never face real people.
if (process.env.NODE_ENV === 'production') throw new Error('Connect single sign-on before running in production');

/** The made-up firm lives on this day. */
const today = () => process.env.TALENT_TODAY ?? TODAY;
const db = await startDevDatabase(process.env.TALENT_DB ?? 'talent');
const pool = createPool(db.app);
// Keys live in a file that git ignores, or in the environment. Never in the project.
try { process.loadEnvFile(new URL('../../../.env', import.meta.url).pathname); } catch { /* there is none */ }
const claude = Boolean(process.env.ANTHROPIC_API_KEY);
const app = await buildApp({ ...(claude ? { writer: claudeWriter() } : {}), pool, today, personas: true, identify: (req) => /(?:^|; )person=(E\d+)/.exec(req.headers.cookie ?? '')?.[1] ?? 'E060418' });
await app.listen({ port: Number(process.env.PORT ?? 3001), host: '127.0.0.1' });
console.log(claude ? 'Claude writes the drafts' : 'Drafts are samples. Add ANTHROPIC_API_KEY to .env for Claude to write them');
console.log('Server ready');
const stop = async () => { await app.close(); await pool.end(); await db.stop(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
