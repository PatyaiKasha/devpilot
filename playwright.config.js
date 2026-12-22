// End-to-end tests (Playwright, ROADMAP DG-3). Tests live in e2e/.
//
// Playwright starts the real API and a production build of the web app (see
// e2e/servers.js for their addresses). Variables set here win over the root
// .env: Node's --env-file and the web app's loadRootEnv never override
// process.env.
import { defineConfig, devices } from '@playwright/test';

import { API_BASE_URL, API_ORIGIN, API_PORT, SERVER_SECRET_CANARIES, WEB_ORIGIN, WEB_PORT } from './e2e/servers.js';

const CI = Boolean(process.env.CI);

const E2E_DATABASE_URL =
  process.env.TEST_DATABASE_URL ||
  process.env.DATABASE_URL ||
  'postgresql://devpilot:devpilot@localhost:5432/devpilot_test';
if (!new URL(E2E_DATABASE_URL).pathname.endsWith('_test')) {
  throw new Error('E2E tests need a database whose name ends in _test (TEST_DATABASE_URL)');
}

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: CI,
  retries: 0, // a flaky smoke test is a bug: let it fail
  reporter: CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: WEB_ORIGIN,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] }, testIgnore: /overview\.spec\.js$/ },
    // The Overview counts every record of the E2E actor: its journey compares
    // counts before and after, so it runs once the other specs are done writing.
    {
      name: 'overview',
      use: { ...devices['Desktop Chrome'] },
      testMatch: /overview\.spec\.js$/,
      dependencies: ['chromium'],
    },
  ],
  webServer: [
    {
      name: 'api',
      command: 'pnpm --filter @devpilot/api start',
      url: `${API_ORIGIN}/health/ready`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        NODE_ENV: 'test',
        API_HOST: '127.0.0.1',
        API_PORT: String(API_PORT),
        LOG_LEVEL: 'warn',
        WEB_ORIGIN,
        // Every test shares one IP, so the default limits do not fit the suite.
        RATE_LIMIT_MAX: '100000',
        RATE_LIMIT_SEARCH_MAX: '100000',
        DEV_AUTH_ACTOR_ID: '00000000-0000-4000-8000-000000000001',
        // A `_test` database (run `pnpm db:reset:test` first); never the development one.
        DATABASE_URL: E2E_DATABASE_URL,
      },
    },
    {
      name: 'web',
      // A production build: the smoke test checks what users get, and
      // NEXT_PUBLIC_API_BASE_URL is inlined at build time.
      command: `pnpm --filter @devpilot/web build && pnpm --filter @devpilot/web exec next start --hostname 127.0.0.1 --port ${WEB_PORT}`,
      url: WEB_ORIGIN,
      reuseExistingServer: false,
      timeout: 300_000,
      env: {
        // Server-only variables with recognizable values: client-bundle.spec.js looks for them.
        ...SERVER_SECRET_CANARIES,
        NEXT_PUBLIC_API_BASE_URL: API_BASE_URL,
        NEXT_TELEMETRY_DISABLED: '1',
      },
    },
  ],
});
