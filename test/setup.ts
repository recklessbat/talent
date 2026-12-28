import type { TestProject } from 'vitest/node';
import { migrate, seed, startDevDatabase } from '@talent/db';

declare module 'vitest' {
  export interface ProvidedContext { owner: string; app: string }
}

/** One freshly built firm for the whole run. It has its own database, so it never touches the one you are working in. */
export default async function setup(project: TestProject) {
  const db = await startDevDatabase('talent_test');
  await migrate(db.owner, { reset: true });
  await seed(db.owner, { people: 5000, seed: 7 });
  project.provide('owner', db.owner);
  project.provide('app', db.app);
  return () => db.stop();
}
