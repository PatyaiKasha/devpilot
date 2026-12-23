// End-to-end tests (Playwright, ROADMAP DG-3). Tests live in e2e/.
//
// Playwright starts the real API and a production build of the web app (see
// e2e/servers.js for their addresses). Variables set here win over the root
// .env: Node's --env-file and the web app's loadRootEnv never override
// process.env.
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';

import { defineConfig, devices } from '@playwright/test';

import {
  API_BASE_URL,
  API_ORIGIN,
  API_PORT,
  E2E_DATABASE_URL,
  EMPTY_API_ORIGIN,
  EMPTY_API_PORT,
  LOCAL_API_ORIGIN,
  LOCAL_API_PORT,
  SERVER_SECRET_CANARIES,
  WEB_ORIGIN,
  WEB_PORT,
} from './e2e/servers.js';

const CI = Boolean(process.env.CI);

const devActor = (actorId) => ({ AUTH_ADAPTER: 'dev', DEV_AUTH_ACTOR_ID: actorId });

/** An API server for one actor, on the shared `_test` database. */
function apiServer({ name, origin, port, auth }) {
  return {
    name,
    command: 'pnpm --filter @devpilot/api start',
    url: `${origin}/health/ready`,
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      NODE_ENV: 'test',
      API_HOST: '127.0.0.1',
      API_PORT: String(port),
      LOG_LEVEL: 'warn',
      WEB_ORIGIN,
      // Every test shares one IP, so the default limits do not fit the suite.
      RATE_LIMIT_MAX: '100000',
      RATE_LIMIT_SEARCH_MAX: '100000',
      // The specs create their Git projects in the temporary folder.
      PROJECT_ROOTS: tmpdir(),
      ...auth,
      DATABASE_URL: E2E_DATABASE_URL,
    },
  };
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
    apiServer({ name: 'api', origin: API_ORIGIN, port: API_PORT, auth: devActor('00000000-0000-4000-8000-000000000001') }),
    // A new actor on every run: its workspace is empty (first-use.spec.js).
    apiServer({ name: 'api-empty', origin: EMPTY_API_ORIGIN, port: EMPTY_API_PORT, auth: devActor(randomUUID()) }),
    // The API of a local installation, for the runs of the real worker (runs.spec.js).
    apiServer({ name: 'api-local', origin: LOCAL_API_ORIGIN, port: LOCAL_API_PORT, auth: { AUTH_ADAPTER: 'local' } }),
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
