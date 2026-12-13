import { ConfigError } from '../config/env.js';

import { createDevAuthAdapter } from './dev-auth-adapter.js';

/**
 * An auth adapter turns a request into an actor, or `null` when the request
 * is not authenticated. The real adapter (DG-5, S8) replaces the dev one
 * without changing routes or services.
 *
 * @typedef {object} AuthAdapter
 * @property {string} name
 * @property {(request: import('fastify').FastifyRequest) =>
 *   Promise<import('./actor.js').Actor | null>} authenticate
 */

/**
 * Picks the adapter for the configuration. Throws `ConfigError`, so the
 * process refuses to start, when no adapter is allowed:
 * - production: the dev adapter is disabled there and no real one exists yet;
 * - development/test without `DEV_AUTH_ACTOR_ID`.
 *
 * @returns {AuthAdapter}
 */
export function createAuthAdapter(config) {
  if (config.isProduction) {
    throw new ConfigError([
      'NODE_ENV: no authentication adapter is available in production yet (DG-5); the development auth adapter runs only in development and test',
    ]);
  }
  if (!config.auth.devActorId) {
    throw new ConfigError([
      'DEV_AUTH_ACTOR_ID: required by the development auth adapter (a UUID)',
    ]);
  }
  return createDevAuthAdapter({ actorId: config.auth.devActorId });
}
