// `pnpm --filter @devpilot/database seed` (also `prisma db seed`).
import { createDbClient, runSeeds, seeds } from '../src/index.js';

const db = createDbClient();
try {
  const ran = await runSeeds(db, seeds);
  console.log(ran.length === 0 ? 'seed: nothing to seed yet' : `seed: done (${ran.length})`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
