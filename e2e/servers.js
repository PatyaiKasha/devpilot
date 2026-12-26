// Addresses of the servers that playwright.config.js starts for the E2E run.
// Their own ports, so a running `pnpm dev` (3000 and 4000) is never reused,
// and IPv4 literals, so `localhost` resolving to ::1 cannot split the origins.
export const API_PORT = 4100;
/** A second API on the same database whose actor owns nothing: a new user's workspace. */
export const EMPTY_API_PORT = 4101;
/** A third API, of the local installation's actor: the worker runs only that actor's executions (ADR-004). */
export const LOCAL_API_PORT = 4102;
export const WEB_PORT = 3100;
export const API_ORIGIN = `http://127.0.0.1:${API_PORT}`;
export const EMPTY_API_ORIGIN = `http://127.0.0.1:${EMPTY_API_PORT}`;
export const LOCAL_API_ORIGIN = `http://127.0.0.1:${LOCAL_API_PORT}`;
export const WEB_ORIGIN = `http://127.0.0.1:${WEB_PORT}`;
export const API_BASE_URL = `${API_ORIGIN}/api/v1`;

/** The `_test` database of the run (`pnpm db:reset:test` first); never the development one. */
export const E2E_DATABASE_URL =
  process.env.TEST_DATABASE_URL ||
  process.env.DATABASE_URL ||
  'postgresql://devpilot:devpilot@localhost:5432/devpilot_test';
if (!new URL(E2E_DATABASE_URL).pathname.endsWith('_test')) {
  throw new Error('E2E tests need a database whose name ends in _test (TEST_DATABASE_URL)');
}

/**
 * Values the web build must never pass on to the browser. The build gets them
 * as environment variables; client-bundle.spec.js searches its output.
 */
export const SERVER_SECRET_CANARIES = {
  DATABASE_URL: 'postgresql://canary-database-url.invalid/devpilot',
  DIRECT_URL: 'postgresql://canary-direct-url.invalid/devpilot',
  TEST_DATABASE_URL: 'postgresql://canary-test-database-url.invalid/devpilot_test',
  SUPABASE_SERVICE_ROLE_KEY: 'canary-service-role-key',
  DEV_AUTH_ACTOR_ID: 'canary-dev-auth-actor-id',
  SEED_OWNER_ID: 'canary-seed-owner-id',
  DEVPILOT_GITHUB_TOKEN: 'canary-github-token',
  DEVPILOT_JIRA_SITE: 'https://canary-jira-site.atlassian.net',
  DEVPILOT_JIRA_CLOUD_ID: 'canary-jira-cloud-id',
  DEVPILOT_JIRA_EMAIL: 'canary-jira-email@example.org',
  DEVPILOT_JIRA_TOKEN: 'canary-jira-token',
};
