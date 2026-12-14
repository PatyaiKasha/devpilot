import { getTestDatabaseUrl } from '@devpilot/database/testing';

import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';

export const TEST_ACTOR_ID = '00000000-0000-4000-8000-000000000001';

/**
 * The `_test` database (TEST_DATABASE_URL, else DATABASE_URL), or undefined:
 * database-backed tests are skipped without one (CI always has one).
 */
export const TEST_DATABASE_URL = getTestDatabaseUrl();

// The client connects lazily, so tests that never query work without a database.
const UNUSED_DATABASE_URL = 'postgresql://no-database.invalid/devpilot_test';

export function testConfig(overrides = {}) {
  return loadConfig({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    DEV_AUTH_ACTOR_ID: TEST_ACTOR_ID,
    DATABASE_URL: TEST_DATABASE_URL ?? UNUSED_DATABASE_URL,
    ...overrides,
  });
}

/** Builds the app with logging off; `extend(app)` may add test-only routes. */
export async function createTestApp({ env, extend, ...options } = {}) {
  const app = await buildApp({ config: testConfig(env), logger: false, ...options });
  if (extend) await app.register(extend);
  await app.ready();
  return app;
}
