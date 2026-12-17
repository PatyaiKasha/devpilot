// `pnpm --filter @devpilot/database seed` (also `prisma db seed`).
// Seeded records belong to SEED_OWNER_ID, else (outside production)
// DEV_AUTH_ACTOR_ID: the actor the development auth adapter signs in as, so
// the API shows them. See seedOwnerId.
import { createDbClient, runSeeds, seedOwnerId, seeds } from '../src/index.js';

const ownerId = seedOwnerId();
const db = createDbClient();
try {
  const ran = await runSeeds(db, seeds, { ownerId });
  console.log(ran.length === 0 ? 'seed: nothing to seed yet' : `seed: done (${ran.length})`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
