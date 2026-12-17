// The Supabase Auth client of the browser (ADR-002), created on first use.
// Only `client.auth` is used: the app never reads data through Supabase, the
// DevPilot API does that.
import { createClient } from '@supabase/supabase-js';

import { getAuthConfig } from '../config/auth-config.js';

let cached;

/**
 * The shared Supabase client, or null when sign-in is off (no Supabase
 * settings). The session lives in localStorage and the client refreshes the
 * access token before it expires.
 */
export function getAuthClient() {
  if (cached === undefined) {
    const config = getAuthConfig();
    cached = config
      ? createClient(config.url, config.anonKey, {
          auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
        })
      : null;
  }
  return cached;
}

/** The current access token, or null when signed out or sign-in is off. */
export async function getAccessToken(client = getAuthClient()) {
  if (!client) return null;
  const { data } = await client.auth.getSession();
  return data?.session?.access_token ?? null;
}

/**
 * Called when the API answers 401: the token is no longer accepted, so the
 * local session is dropped and the app returns to sign-in. Other devices
 * keep their sessions (`scope: 'local'`).
 */
export async function endSession(client = getAuthClient()) {
  if (!client) return;
  await client.auth.signOut({ scope: 'local' });
}
