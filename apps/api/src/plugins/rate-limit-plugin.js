import { errorResponseSchema } from '@devpilot/contracts';
import rateLimit from '@fastify/rate-limit';
import fp from 'fastify-plugin';

export const RATE_LIMIT_WINDOW_MS = 60_000;

/** Route `config` of an expensive endpoint: it gets its own, lower limit. */
export const SEARCH_RATE_LIMIT = Object.freeze({ rateLimitGroup: 'search' });

/**
 * Limits requests per client IP and minute in the scope it is registered in
 * (`/api/v1`, unknown paths included). Register it before the auth plugin, so
 * requests with bad tokens are counted too and a refused one costs no token
 * check. Above the limit: `429 RATE_LIMITED` with `Retry-After` (seconds).
 *
 * Routes with `SEARCH_RATE_LIMIT` count separately from all others. Counters
 * live in this process: they restart with it and are not shared by instances.
 *
 * @param {import('fastify').FastifyInstance} app
 * @param {{ max: number, searchMax: number }} options
 */
async function rateLimitPlugin(app, { max, searchMax }) {
  // Every route can answer 429, so every documented route says so.
  app.addHook('onRoute', (route) => {
    if (!route.schema?.response) return;
    route.schema = { ...route.schema, response: { ...route.schema.response, 429: errorResponseSchema } };
  });

  const noCounters = { 'x-ratelimit-limit': false, 'x-ratelimit-remaining': false, 'x-ratelimit-reset': false };
  await app.register(rateLimit, {
    global: false, // one hook below instead of one per route, which would run after auth
    timeWindow: RATE_LIMIT_WINDOW_MS,
    addHeaders: noCounters,
    addHeadersOnExceeding: noCounters,
  });

  const limitAll = app.rateLimit({ max });
  const limitSearch = app.rateLimit({ max: searchMax });
  app.addHook('onRequest', (request, reply) => {
    const isSearch = request.routeOptions.config?.rateLimitGroup === SEARCH_RATE_LIMIT.rateLimitGroup;
    return (isSearch ? limitSearch : limitAll)(request, reply);
  });
}

export default fp(rateLimitPlugin, { name: 'rate-limit', fastify: '5.x' });
