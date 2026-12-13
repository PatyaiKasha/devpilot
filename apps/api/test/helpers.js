import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';

export function testConfig(overrides = {}) {
  return loadConfig({ NODE_ENV: 'test', LOG_LEVEL: 'silent', ...overrides });
}

/** Builds the app with logging off; `extend(app)` may add test-only routes. */
export async function createTestApp({ env, extend, ...options } = {}) {
  const app = await buildApp({ config: testConfig(env), logger: false, ...options });
  if (extend) await app.register(extend);
  await app.ready();
  return app;
}
