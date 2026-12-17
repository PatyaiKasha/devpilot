import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { getAuthConfig } from '../config/auth-config.js';

import { getAuthClient } from './auth-client.js';

/**
 * Session states:
 * - `disabled`: sign-in is off (no Supabase settings); the API's development
 *   adapter authenticates instead, so the app is usable as is;
 * - `loading`: the stored session is being read (also the server render);
 * - `signed-out` / `signed-in`.
 */
export const AUTH_STATUS = Object.freeze({
  DISABLED: 'disabled',
  LOADING: 'loading',
  SIGNED_OUT: 'signed-out',
  SIGNED_IN: 'signed-in',
});

const AuthContext = createContext(null);

const statusOf = (session) => (session ? AUTH_STATUS.SIGNED_IN : AUTH_STATUS.SIGNED_OUT);

/**
 * Provides the session (ADR-002) to `useAuth`. `client` is the Supabase
 * client; by default the shared one, or none when sign-in is off. Tests pass
 * a fake with `auth.getSession`, `auth.onAuthStateChange`,
 * `auth.signInWithPassword` and `auth.signOut`.
 */
export function AuthProvider({ client: clientProp, children }) {
  // Settings are inlined at build time, so server and browser agree on this.
  const enabled = clientProp !== undefined ? clientProp !== null : getAuthConfig() !== null;
  const [state, setState] = useState(() => ({
    status: enabled ? AUTH_STATUS.LOADING : AUTH_STATUS.DISABLED,
    email: null,
  }));
  const resolveClient = useCallback(() => (enabled ? (clientProp ?? getAuthClient()) : null), [enabled, clientProp]);

  useEffect(() => {
    const authClient = resolveClient();
    if (!authClient) return undefined;

    let active = true;
    const apply = (session) => {
      if (active) setState({ status: statusOf(session), email: session?.user?.email ?? null });
    };
    authClient.auth.getSession().then(
      ({ data }) => apply(data?.session ?? null),
      () => apply(null),
    );
    const { data } = authClient.auth.onAuthStateChange((_event, session) => apply(session));
    return () => {
      active = false;
      data?.subscription?.unsubscribe();
    };
  }, [resolveClient]);

  const signIn = useCallback(
    async ({ email, password }) => {
      const client = resolveClient();
      if (!client) throw new Error('Sign-in is not available');
      const { error } = await client.auth.signInWithPassword({ email, password });
      if (error) throw error;
    },
    [resolveClient],
  );

  const signOut = useCallback(async () => {
    await resolveClient()?.auth.signOut({ scope: 'local' });
  }, [resolveClient]);

  const value = useMemo(() => ({ ...state, signIn, signOut }), [state, signIn, signOut]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/** `{ status, email, signIn({ email, password }), signOut() }` of the AuthProvider. */
export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}
