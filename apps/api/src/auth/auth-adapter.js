import { isLoopbackAddress } from '../common/loopback.js';
import { ConfigError } from '../config/env.js';

import { createDevAuthAdapter } from './dev-auth-adapter.js';
import { createLocalAuthAdapter } from './local-auth-adapter.js';
import { createSupabaseAuthAdapter } from './supabase-auth-adapter.js';

/**
 * An auth adapter turns a request into an actor, or `null` when the request
 * is not authenticated. Routes and services never depend on which one runs.
 *
 * @typedef {object} AuthAdapter
 * @property {string} name
 * @property {(request: import('fastify').FastifyRequest) =>
 *   Promise<import('./actor.js').Actor | null>} authenticate
 */

/**
 * Picks the adapter for the configuration (ADR-002, ADR-003). Throws `ConfigError`, so
 * the process refuses to start, when the configuration allows none:
 * - `supabase` (the production default) needs `AUTH_ISSUER_URL` and
 *   `AUTH_AUDIENCE`; in production the issuer must use https;
 * - `local` (no sign-in) needs a loopback `API_HOST` and no `TRUST_PROXY`,
 *   which would mean that others reach the API through a proxy;
 * - `dev` runs only in development and test and needs `DEV_AUTH_ACTOR_ID`.
 *
 * @param {ReturnType<import('../config/env.js').loadConfig>} config
 * @param {{ keySet?: Parameters<typeof createSupabaseAuthAdapter>[0]['keySet'] }} [options]
 * @returns {AuthAdapter}
 */
export function createAuthAdapter(config, { keySet } = {}) {
  const { adapter, devActorId, issuer, audience } = config.auth;

  if (adapter === 'supabase') {
    const issues = [];
    if (!issuer) issues.push('AUTH_ISSUER_URL: required by the Supabase auth adapter');
    else if (config.isProduction && !issuer.startsWith('https:')) {
      issues.push('AUTH_ISSUER_URL: must use https in production');
    }
    if (!audience) issues.push('AUTH_AUDIENCE: required by the Supabase auth adapter (authenticated)');
    if (issues.length > 0) throw new ConfigError(issues);
    return createSupabaseAuthAdapter({ issuer, audience, keySet });
  }

  if (adapter === 'local') {
    const issues = [];
    if (!isLoopbackAddress(config.host)) {
      issues.push('API_HOST: must be a loopback address (127.0.0.1) with the local auth adapter, which has no sign-in');
    }
    if (config.trustedProxies.length > 0) {
      issues.push('TRUST_PROXY: must be empty with the local auth adapter, which has no sign-in');
    }
    if (issues.length > 0) throw new ConfigError(issues);
    return createLocalAuthAdapter();
  }

  if (config.isProduction) {
    throw new ConfigError([
      'AUTH_ADAPTER: the development auth adapter runs only in development and test; production uses supabase or local',
    ]);
  }
  if (!devActorId) {
    throw new ConfigError(['DEV_AUTH_ACTOR_ID: required by the development auth adapter (a UUID)']);
  }
  return createDevAuthAdapter({ actorId: devActorId });
}
