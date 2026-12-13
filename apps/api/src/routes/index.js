import { ERROR_CODES } from '@devpilot/contracts';

import { ApiError } from '../common/errors/api-error.js';
import authPlugin from '../plugins/auth-plugin.js';

export const API_PREFIX = '/api/v1';

/**
 * Registers the versioned business API under `/api/v1` (contract §3).
 * Every route here, and every unknown path under the prefix, is
 * authenticated first: no actor → `401 UNAUTHORIZED` (contract §11).
 * Module routes (projects, tasks, …) are registered here as their slices land.
 *
 * @param {import('fastify').FastifyInstance} app
 * @param {{ authAdapter: import('../auth/auth-adapter.js').AuthAdapter }} options
 */
export default async function apiV1Routes(app, { authAdapter }) {
  await app.register(authPlugin, { adapter: authAdapter });

  app.setNotFoundHandler(() => {
    throw new ApiError(ERROR_CODES.RESOURCE_NOT_FOUND, 'The requested resource does not exist.');
  });
}
