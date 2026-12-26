import { createDbClient } from '@devpilot/database';
import Fastify, { LogController } from 'fastify';

import { createAuthAdapter } from './auth/auth-adapter.js';
import { createGitHubClient } from './modules/github/github.client.js';
import { createJiraClient } from './modules/jira/jira.client.js';
import corsPlugin from './plugins/cors-plugin.js';
import databasePlugin, { databaseReadinessCheck } from './plugins/database-plugin.js';
import errorHandlerPlugin from './plugins/error-handler-plugin.js';
import localAccessPlugin from './plugins/local-access-plugin.js';
import openapiPlugin from './plugins/openapi-plugin.js';
import requestContextPlugin, { genReqId } from './plugins/request-context-plugin.js';
import zodPlugin from './plugins/zod-plugin.js';
import apiV1Routes, { API_PREFIX } from './routes/index.js';
import healthRoutes from './routes/health.routes.js';

/** Log paths that must never be written (architecture §15.1). */
const REDACTED_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'headers.authorization',
  'headers.cookie',
  'res.headers["set-cookie"]',
];

export function loggerOptions(config) {
  return {
    level: config.logLevel,
    base: { service: 'devpilot-api' },
    redact: { paths: REDACTED_PATHS, censor: '[redacted]' },
  };
}

/**
 * Builds the Fastify app without listening (tests use `app.inject`).
 *
 * @param {object} options
 * @param {ReturnType<import('./config/env.js').loadConfig>} options.config
 * @param {object|boolean} [options.logger] Overrides the logger built from config.
 * @param {ReturnType<typeof createDbClient>} [options.db] The database client;
 *   by default one for `config.databaseUrl`. The app disconnects it on close.
 * @param {Array<() => Promise<unknown>>} [options.readinessChecks] Default: the
 *   database check.
 * @param {import('./auth/auth-adapter.js').AuthAdapter} [options.authAdapter]
 *   Overrides the adapter chosen from config (tests). Without it,
 *   `createAuthAdapter` throws `ConfigError` when no adapter is allowed.
 * @param {ReturnType<typeof createGitHubClient>} [options.gitHubClient] Reads
 *   from GitHub; tests pass a fake, so that they never call it.
 * @param {ReturnType<typeof createJiraClient>} [options.jiraClient] Reads
 *   from Jira; tests pass one with a fake `fetch`, so that they never call it.
 * @param {Array<import('fastify').FastifyPluginAsync>} [options.apiModules]
 *   Overrides the route modules registered under `/api/v1` (tests).
 */
export async function buildApp({
  config,
  logger,
  db = createDbClient({ connectionString: config.databaseUrl }),
  readinessChecks = [databaseReadinessCheck(db)],
  authAdapter = createAuthAdapter(config),
  gitHubClient = createGitHubClient({ token: config.gitHubToken }),
  jiraClient = createJiraClient(config.jira),
  apiModules,
}) {
  const app = Fastify({
    logger: logger ?? loggerOptions(config),
    genReqId,
    requestIdHeader: false,
    logController: new LogController({ requestIdLogLabel: 'requestId' }),
    return503OnClosing: true,
    // Proxies whose X-Forwarded-For sets `request.ip` (rate limiting); none ignores the header.
    trustProxy: config.trustedProxies.length > 0 && [...config.trustedProxies],
  });

  await app.register(errorHandlerPlugin);
  await app.register(requestContextPlugin);
  if (authAdapter.name === 'local') await app.register(localAccessPlugin, { origins: config.corsOrigins });
  await app.register(corsPlugin, { origins: config.corsOrigins });
  await app.register(zodPlugin);
  await app.register(databasePlugin, { db });
  await app.register(openapiPlugin, { prefix: API_PREFIX, expose: !config.isProduction });

  await app.register(healthRoutes, { readinessChecks });
  await app.register(apiV1Routes, {
    prefix: API_PREFIX,
    authAdapter,
    rateLimit: config.rateLimit,
    projectRoots: config.projectRoots,
    gitHubClient,
    jiraClient,
    modules: apiModules,
  });

  return app;
}
