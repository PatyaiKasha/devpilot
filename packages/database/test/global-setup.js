// Resets the `_test` database once per run (when one is configured), so the
// integration tests see exactly the committed migrations.
import { existsSync } from 'node:fs';
import { getTestDatabaseUrl, resetTestDatabase } from '../src/testing.js';

export default async function setup() {
  const rootEnv = new URL('../../../.env', import.meta.url);
  if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

  const url = getTestDatabaseUrl();
  if (!url) {
    if (process.env.CI) throw new Error('CI must provide DATABASE_URL for database tests');
    console.warn('[database] no TEST_DATABASE_URL/DATABASE_URL: integration tests are skipped');
    return;
  }
  await resetTestDatabase(url);
}
