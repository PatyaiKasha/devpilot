import { ERROR_CODES } from '@devpilot/contracts';
import fp from 'fastify-plugin';

import { ApiError } from '../common/errors/api-error.js';
import { isLoopbackHostHeader } from '../common/loopback.js';

/**
 * Keeps other websites away from an API without sign-in (ADR-003, condition 2).
 * Any page open in the browser can send requests to a loopback address, so
 * every request, health checks and CORS preflights included, gets
 * `403 FORBIDDEN` when:
 * - its `Host` is not a loopback name: a site whose DNS name was pointed at
 *   this computer (DNS rebinding) would otherwise count as same-origin;
 * - it has an `Origin` outside `WEB_ORIGIN` (`null` included): CORS hides the
 *   response from such a page, but does not stop a write.
 *
 * The raw `Host` header is read, never `request.host`, which a trusted proxy
 * can override. Register it before the CORS plugin, which answers preflights.
 *
 * @param {import('fastify').FastifyInstance} app
 * @param {{ origins: ReadonlyArray<string> }} options
 */
function localAccessPlugin(app, { origins }, done) {
  const allowed = new Set(origins);
  app.addHook('onRequest', async (request) => {
    const { host, origin } = request.headers;
    if (!isLoopbackHostHeader(host) || (origin !== undefined && !allowed.has(origin))) {
      throw new ApiError(ERROR_CODES.FORBIDDEN, 'The operation is not permitted.');
    }
  });
  done();
}

export default fp(localAccessPlugin, { name: 'local-access', fastify: '5.x' });
