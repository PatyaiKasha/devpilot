import cors from '@fastify/cors';
import fp from 'fastify-plugin';

import { REQUEST_ID_HEADER } from './request-context-plugin.js';

/**
 * CORS with an explicit allowlist (`WEB_ORIGIN`). Requests from other origins
 * get no CORS headers, so browsers block them; same-origin and non-browser
 * requests are unaffected. An empty allowlist allows no cross-origin access.
 */
async function corsPlugin(app, { origins }) {
  const allowed = new Set(origins);
  await app.register(cors, {
    origin: (origin, callback) => callback(null, origin !== undefined && allowed.has(origin)),
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Accept', 'Authorization', 'Content-Type', REQUEST_ID_HEADER],
    exposedHeaders: [REQUEST_ID_HEADER],
    maxAge: 600,
  });
}

export default fp(corsPlugin, { name: 'cors', fastify: '5.x' });
