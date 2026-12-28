import { startDevDatabase } from './dev-db.ts';
import { migrate } from './migrate.ts';
import { seed } from './synth/seed.ts';

const [command = 'seed', ...rest] = process.argv.slice(2);
const opt = (name: string, or: number) => Number(rest.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? or);
const db = await startDevDatabase(rest.find((a) => a.startsWith('--db='))?.slice(5) ?? 'talent');
try {
  const t = Date.now();
  await migrate(db.owner, { reset: command === 'reset' || command === 'seed' });
  if (command === 'seed' || command === 'reset') {
    const counts = await seed(db.owner, { people: opt('people', 5000), seed: opt('seed', 7) });
    console.table(counts);
  }
  console.log(`Done in ${((Date.now() - t) / 1000).toFixed(1)} s`);
} finally {
  await db.stop();
}
