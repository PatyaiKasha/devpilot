import { ERROR_CODES } from '@devpilot/contracts';
import fp from 'fastify-plugin';

import { ApiError } from '../common/errors/api-error.js';

const UNAUTHORIZED_MESSAGE = 'Authentication is required.';

/**
 * Authenticates every request of the scope it is registered in (`/api/v1`).
 * On success `request.actor` holds the actor; without one the request ends
 * with `401 UNAUTHORIZED` before any handler runs.
 *
 * @param {import('fastify').FastifyInstance} app
 * @param {{ adapter: import('../auth/auth-adapter.js').AuthAdapter }} options
 */
async function authPlugin(app, { adapter }) {
  app.decorateRequest('actor', null);

  app.addHook('onRequest', async (request) => {
    const actor = await adapter.authenticate(request);
    if (!actor) throw new ApiError(ERROR_CODES.UNAUTHORIZED, UNAUTHORIZED_MESSAGE);
    request.actor = actor;
  });
}

export default fp(authPlugin, { name: 'auth', fastify: '5.x' });

/**
 * The actor of an authenticated request. Handlers pass it to services.
 * Throws (500) if called on a route outside the authenticated scope, which is
 * a programming error, never a client one.
 *
 * @returns {import('../auth/actor.js').Actor}
 */
export function getActor(request) {
  if (!request.actor) throw new Error('getActor called on an unauthenticated route');
  return request.actor;
}
