import { createActor } from './actor.js';

/**
 * Development auth adapter (ROADMAP §3, until DG-5): every request is the
 * fixed actor from `DEV_AUTH_ACTOR_ID`. It ignores request headers.
 * `createAuthAdapter` never builds it in production.
 *
 * @param {{ actorId: string }} options
 * @returns {import('./auth-adapter.js').AuthAdapter}
 */
export function createDevAuthAdapter({ actorId }) {
  const actor = createActor(actorId);
  return Object.freeze({
    name: 'dev',
    authenticate: async () => actor,
  });
}
