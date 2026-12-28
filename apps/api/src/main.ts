import { createPool, startDevDatabase, TODAY } from '@talent/db';
import { buildApp } from './app.ts';

// Real sign-in is not built yet, and the stand-in below trusts whoever asks. It must never face real people.
if (process.env.NODE_ENV === 'production') throw new Error('Connect single sign-on before running in production');

/** The made-up firm lives on this day. */
const today = () => process.env.TALENT_TODAY ?? TODAY;
const db = await startDevDatabase(process.env.TALENT_DB ?? 'talent');
const pool = createPool(db.app);
const app = await buildApp({ pool, today, personas: true, identify: (req) => /(?:^|; )person=(E\d+)/.exec(req.headers.cookie ?? '')?.[1] ?? 'E060418' });
await app.listen({ port: Number(process.env.PORT ?? 3001), host: '127.0.0.1' });
console.log('Server ready');
const stop = async () => { await app.close(); await pool.end(); await db.stop(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
