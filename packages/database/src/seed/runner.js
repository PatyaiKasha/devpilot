/**
 * A seed module: `{ name, run(db) }`.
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

/** Runs seeds in order, one at a time. Returns the names that ran. */
export async function runSeeds(db, seeds, { log = console.log } = {}) {
  const names = new Set();
  for (const seed of seeds) {
    assertSeed(seed);
    if (names.has(seed.name)) throw new Error(`Duplicate seed name: ${seed.name}`);
    names.add(seed.name);
  }
  for (const seed of seeds) {
    log(`seed: ${seed.name}`);
    await seed.run(db);
  }
  return [...names];
}
