import { randomUUID } from 'node:crypto';

import fp from 'fastify-plugin';

export const REQUEST_ID_HEADER = 'x-request-id';

/** Caller-supplied IDs are accepted only in this safe shape (no spaces, control chars or markup). */
const SAFE_REQUEST_ID = /^[\w.:-]{1,128}$/;

/**
 * Fastify `genReqId`: reuse a well-formed caller `X-Request-Id` (contract §3),
 * otherwise generate one. Malformed values are ignored, never logged or echoed.
 */
export function genReqId(request) {
  const incoming = request.headers[REQUEST_ID_HEADER];
  if (typeof incoming === 'string' && SAFE_REQUEST_ID.test(incoming)) return incoming;
  return `req_${randomUUID()}`;
}

/**
 * Request context: echoes the effective request ID in the `X-Request-Id`
 * response header on every response, errors included.
 * The actor is attached by `auth-plugin.js` in the `/api/v1` scope.
 */
function requestContextPlugin(app, _options, done) {
  app.addHook('onRequest', (request, reply, next) => {
    reply.header(REQUEST_ID_HEADER, request.id);
    next();
  });
  done();
}

export default fp(requestContextPlugin, { name: 'request-context', fastify: '5.x' });
