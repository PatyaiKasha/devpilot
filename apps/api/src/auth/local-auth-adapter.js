import { createActor } from './actor.js';

/**
 * The one actor of a local installation: the `owner_id` of all its records.
 * It is a constant, not a setting: another value would hide every record.
 * It differs from the usual development actor, so data of the two never mixes.
 */
export const LOCAL_ACTOR_ID = '00000000-0000-4000-8000-00000000000a';

/**
 * Local auth adapter (ADR-003): no sign-in, every request is `LOCAL_ACTOR_ID`.
 * Access control is the computer's own user account, so `createAuthAdapter`
 * builds it only for an API that listens on a loopback address, and the app
 * then also registers `local-access-plugin.js`, which keeps other websites out.
 *
 * @returns {import('./auth-adapter.js').AuthAdapter}
 */
export function createLocalAuthAdapter() {
  const actor = createActor(LOCAL_ACTOR_ID);
  return Object.freeze({
    name: 'local',
    authenticate: async () => actor,
  });
}
