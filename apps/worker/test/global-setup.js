// As in apps/api: applies the migrations to the `_test` database once per run.
import { existsSync } from 'node:fs';

import { assertTestDatabaseUrl, getTestDatabaseUrl, runPrisma } from '@devpilot/database/testing';

export default function setup() {
  const rootEnv = new URL('../../../.env', import.meta.url);
  if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

  const url = getTestDatabaseUrl();
  if (!url) {
    if (process.env.CI) throw new Error('CI must provide DATABASE_URL for the worker tests');
    console.warn('[worker] no TEST_DATABASE_URL/DATABASE_URL: database-backed tests are skipped');
    return;
  }
  assertTestDatabaseUrl(url);
  runPrisma(['migrate', 'deploy'], url);
}
