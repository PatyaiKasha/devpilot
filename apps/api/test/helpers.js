import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';

export const TEST_ACTOR_ID = '00000000-0000-4000-8000-000000000001';

export function testConfig(overrides = {}) {
  return loadConfig({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    DEV_AUTH_ACTOR_ID: TEST_ACTOR_ID,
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
