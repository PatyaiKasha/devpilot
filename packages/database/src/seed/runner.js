/**
 * A seed module: `{ name, run(db, context) }`. `context.ownerId` is the
 * `owner_id` (a UUID) every seeded business record belongs to.
 *
 * Rules (docs/03-BACKEND_ARCHITECTURE.md §8.4):
 * - `run` must be repeatable: upsert by fixed UUIDs, never blind inserts.
 * - Seed only clearly identified starter/reference records.
 * - Never put real API secrets in seed data.
 */
export function assertSeed(seed) {
  if (!seed || typeof seed.name !== 'string' || seed.name === '' || typeof seed.run !== 'function') {
    throw new TypeError('A seed must be { name: non-empty string, run: function }');
  }
  return seed;
}

const UUID_PATTERN = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;

/**
 * The owner of seeded records, from the environment (ADR-002): `SEED_OWNER_ID`,
 * else `DEV_AUTH_ACTOR_ID`, the actor of the development auth adapter. In
 * production only `SEED_OWNER_ID` counts (the owner's Supabase user ID): the
 * development actor never owns production data. Returns undefined when unset,
 * which `runSeeds` rejects.
 */
export function seedOwnerId(env = process.env) {
  if (env.NODE_ENV === 'production') return env.SEED_OWNER_ID || undefined;
  return env.SEED_OWNER_ID || env.DEV_AUTH_ACTOR_ID || undefined;
}

/** Runs seeds in order, one at a time. Returns the names that ran. */
export async function runSeeds(db, seeds, { log = console.log, ownerId } = {}) {
  const names = new Set();
  for (const seed of seeds) {
    assertSeed(seed);
    if (names.has(seed.name)) throw new Error(`Duplicate seed name: ${seed.name}`);
    names.add(seed.name);
  }
  if (seeds.length > 0 && !UUID_PATTERN.test(ownerId ?? '')) {
    throw new TypeError('runSeeds: ownerId must be a UUID (the owner of the seeded records)');
  }
  for (const seed of seeds) {
    log(`seed: ${seed.name}`);
    await seed.run(db, { ownerId });
  }
  return [...names];
}
