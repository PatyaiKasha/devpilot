// Applies the committed migrations to the `_test` database once per run
// (without wiping it: the database package's tests own the reset), so the
// API integration tests run against the current schema. Each test file
// scopes its records to its own actor, so files never see each other's rows.
import { existsSync } from 'node:fs';

import { assertTestDatabaseUrl, getTestDatabaseUrl, runPrisma } from '@devpilot/database/testing';

export default function setup() {
  const rootEnv = new URL('../../../.env', import.meta.url);
  if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

  const url = getTestDatabaseUrl();
  if (!url) {
    if (process.env.CI) throw new Error('CI must provide DATABASE_URL for API integration tests');
    console.warn('[api] no TEST_DATABASE_URL/DATABASE_URL: database-backed tests are skipped');
    return;
  }
  assertTestDatabaseUrl(url);
  runPrisma(['migrate', 'deploy'], url);
}
